(function installV04(){
  'use strict';
  (function publicHelper(){
  const url='https://chqplodvbifszssnufgn.supabase.co',key='sb_publishable_lZkNY3MAAWmCa-GpS165Xw_H1LymnLH';
  window.lottoPublicConfig05={url,key};
  window.readLottoFeed05=async function(kind,signal){
    let all=[],last=0;
    for(let i=0;i<25;i++){
      const u=new URL(url+'/rest/v1/lotto_public_feed');
      u.search=new URLSearchParams({select:'round,payload',kind:'eq.'+kind,round:'gt.'+last,order:'round.asc',limit:'500'}).toString();
      const res=await fetch(u,{headers:{apikey:key,Accept:'application/json'},signal,cache:'no-store'});
      if(!res.ok)throw Error('DB HTTP '+res.status);
      const a=await res.json();if(!Array.isArray(a)||a.some(x=>!Number.isInteger(x.round)||x.round<=last||x.payload?.round!==x.round))throw Error('DB 데이터 형식 오류');
      all.push(...a.map(x=>x.payload));if(a.length<500)return all;last=a.at(-1).round;
    }throw Error('DB 조회 한도');
  };
})();
  const oldRender04=render, oldSync04=syncNow, oldMerge04=mergeBackup;
  const oldRestore04=restore;
  let publicFeed={lotto:[],pension:[]}, drawStatus='공개 당첨 결과 연결 대기', drawBusy=false;
  const digit6=x=>typeof x==='string'&&/^\d{6}$/.test(x);
  const validRound=x=>Number.isSafeInteger(x)&&x>0&&x<10000;
  const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x));
  const validPensionDraw=x=>x&&validRound(x.round)&&validDate(x.date)&&Number.isInteger(x.group)&&x.group>=1&&x.group<=5&&digit6(x.number)&&digit6(x.bonus)&&x.number!==x.bonus;
  const validLottoDraw=x=>x&&validRound(x.round)&&validDate(x.date)&&validGame(x.winning)&&Number.isInteger(x.bonus)&&x.bonus>=1&&x.bonus<=45&&!x.winning.includes(x.bonus)&&x.prizes&&Object.entries(x.prizes).every(([k,v])=>['1','2','3','4','5'].includes(k)&&Number.isSafeInteger(v)&&v>0);
  const pKey=x=>[x.round,x.group,x.number,x.channel].join(':');
  const validPension=x=>x&&validRound(x.round)&&Number.isInteger(x.group)&&x.group>=1&&x.group<=5&&digit6(x.number)&&['online','offline'].includes(x.channel)&&Number.isSafeInteger(x.count)&&x.count>=1&&x.count<=100;
  const pRecords=()=>Array.isArray(db.pension)?db.pension:[];
  function store04(next){
    localStorage.setItem(KEY,JSON.stringify(next));db=next;storageOK=true;
  }
  function scorePension(ticket,draw){
    if(!draw)return {rank:'대기',cash:0,monthly:0,months:0,pending:true};
    if(ticket.number===draw.number)return ticket.group===draw.group?{rank:'1등',cash:0,monthly:7000000,months:240}:{rank:'2등',cash:0,monthly:1000000,months:120};
    if(ticket.number===draw.bonus)return {rank:'보너스',cash:0,monthly:1000000,months:120};
    let n=0;while(n<6&&ticket.number[5-n]===draw.number[5-n])n++;
    const cash=[0,1000,5000,50000,100000,1000000][n];
    return {rank:n?(8-n)+'등':'낙첨',cash,monthly:0,months:0};
  }
  const testDraw={round:1,date:'2026-01-01',group:2,number:'658144',bonus:'733563'};
  if(scorePension({group:2,number:'658144'},testDraw).rank!=='1등'||scorePension({group:1,number:'658144'},testDraw).rank!=='2등'||scorePension({group:1,number:'733563'},testDraw).rank!=='보너스'||scorePension({group:1,number:'123454'},testDraw).cash!==1000||scorePension({group:1,number:'123444'},testDraw).cash!==5000||scorePension({group:1,number:'123442'},testDraw).cash!==0)throw Error('Pension scoring self-test failed');
  function pensionTotals(es){
    let cost=0,settled=0,cash=0,annuity=0,waiting=0,ranks={},drawn=0;
    for(let e of es){let s=scorePension(e,publicFeed.pension.find(x=>x.round===e.round));cost+=1000*e.count;if(s.pending){waiting+=1000*e.count;continue}settled+=1000*e.count;drawn+=e.count;cash+=s.cash*e.count;annuity+=s.monthly*s.months*e.count;ranks[s.rank]=(ranks[s.rank]||0)+e.count}
    return {cost,settled,cash,annuity,waiting,ranks,drawn,net:cash+annuity-settled,roi:settled?(cash+annuity-settled)/settled*100:null};
  }
  function mergeDraws(current,feed){
    const next=clone(current);let changed=0,conflicts=[];
    for(const d of feed.lotto){
      let r=next.rounds.find(x=>x.round===d.round);
      if(!r){next.rounds.push({round:d.round,date:d.date,model:'V1.0',games:[],winning:clone(d.winning),bonus:d.bonus,status:'unknown',channel:'unknown',prizes:clone(d.prizes)});changed++;continue}
      if(r.date!==d.date||(r.winning.length&&(sig(r.winning)!==sig(d.winning)||r.bonus!==d.bonus))){conflicts.push(d.round);continue}
      if(!r.winning.length){r.winning=clone(d.winning);r.bonus=d.bonus;changed++}
      r.prizes=r.prizes||{};
      for(const [rank,amount] of Object.entries(d.prizes)){
        if(r.prizes[rank]===undefined||r.prizes[rank]===null){r.prizes[rank]=amount;changed++}
        else if(r.prizes[rank]!==amount)conflicts.push(d.round);
      }
    }
    return {next,changed,conflicts:[...new Set(conflicts)]};
  }
  const sample={schema:1,rounds:[{round:1255,date:'2026-12-19',model:'V1.0',games:[[4,16,18,27,34,43]],winning:[],bonus:null,status:'yes',purchasedGames:[[4,16,18,27,34,43]],prizes:{}}],extra:[{id:'x',games:[]}],pension:[{round:346,group:1,number:'123456',channel:'online',count:1}]};
  const st=mergeDraws(sample,{lotto:[{round:1255,date:'2026-12-19',winning:[4,14,16,23,31,45],bonus:27,prizes:{4:50000,5:5000}}]});
  if(st.next.rounds[0].status!=='yes'||JSON.stringify(st.next.extra)!==JSON.stringify(sample.extra)||JSON.stringify(st.next.pension)!==JSON.stringify(sample.pension)||st.next.rounds[0].winning.length!==6||sample.rounds[0].winning.length!==0)throw Error('Data preservation self-test failed');
  function paintDrawStatus(){document.querySelectorAll('[data-draw-status]').forEach(e=>e.textContent=drawStatus)}
  async function syncDraws(manual=false){
    if(drawBusy)return;drawBusy=true;
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),15000);
    try{
      let feed;
      try{const [lotto,pension]=await Promise.all([window.readLottoFeed05('lotto_draw',ctl.signal),window.readLottoFeed05('pension_draw',ctl.signal)]);if(!lotto.length||!pension.length)throw Error('DB 초기 데이터 누락');feed={schema:1,lotto,pension};}
      catch(e){const res=await fetch(new URL('draw-results.json',location.href),{cache:'no-store',signal:ctl.signal});if(!res.ok)throw Error('HTTP '+res.status);feed=await res.json();}
      if(feed.schema!==1||!Array.isArray(feed.lotto)||!Array.isArray(feed.pension)||!feed.lotto.every(validLottoDraw)||!feed.pension.every(validPensionDraw)||new Set(feed.lotto.map(x=>x.round)).size!==feed.lotto.length||new Set(feed.pension.map(x=>x.round)).size!==feed.pension.length)throw Error('결과 파일 형식 확인 필요');
      const m=mergeDraws(db,feed);
      if(m.changed)store04(m.next);
      const feedChanged=JSON.stringify(publicFeed)!==JSON.stringify(feed);
      publicFeed=feed;
      try{localStorage.setItem('lotto-lab-public-results-v04',JSON.stringify(feed))}catch(e){}
      drawStatus='공개 결과 '+feed.lotto.length+'회 / 연금 '+feed.pension.length+'회 · '+new Date().toLocaleString('ko-KR')+(m.conflicts.length?' · 기존 유지 충돌 '+m.conflicts.join(', ')+'회':'');
      if((m.changed||feedChanged)&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)&&tab!=='scan')render();
      if(manual&&m.conflicts.length)toast('일부 결과 불일치 · 기존 기록 보존');
    }catch(e){drawStatus='공개 결과 조회 실패 · 기존 기록 유지 ('+e.message+')'}
    finally{clearTimeout(timer);drawBusy=false;paintDrawStatus()}
  }
  try{const cached=JSON.parse(localStorage.getItem('lotto-lab-public-results-v04'));if(cached?.schema===1&&Array.isArray(cached.lotto)&&Array.isArray(cached.pension)&&cached.lotto.every(validLottoDraw)&&cached.pension.every(validPensionDraw))publicFeed=cached}catch(e){}
  // No public or remote write of private purchases. Preserve existing localStorage key and schema.
  mergeBackup=function(current,incoming){
    const m=oldMerge04(current,incoming);let pensionAdded=0;
    const old=Array.isArray(m.next.pension)?m.next.pension:[];
    if(incoming.pension!==undefined&&(!Array.isArray(incoming.pension)||!incoming.pension.every(validPension)||new Set(incoming.pension.map(pKey)).size!==incoming.pension.length))throw Error('연금복권 백업 형식 오류');
    if(incoming.pension){
      for(const p of incoming.pension){const found=old.find(x=>pKey(x)===pKey(p));if(!found){old.push(clone(p));pensionAdded++}else if(found.count!==p.count)m.conflicts++}
      m.next.pension=old;
    }
    return {...m,pensionAdded};
  };
  mergeBackupFile=async function(el){
    try{const file=el.files?.[0];if(!file)return;const d=JSON.parse(await file.text()),m=mergeBackup(db,d);if(!confirm('기존 기록 유지 · 신규 로또 '+m.added+'회 / 구매 확인 '+m.confirmed+' / 추가 구매 '+m.extras+' / 연금 '+m.pensionAdded+'건 / 충돌 '+m.conflicts+'건(기존 유지). 병합할까요?'))return;store04(m.next);render();toast('안전 병합 완료')}
    catch(e){alert(e.message)}
  };
  // v0.4 disables destructive restore; both import controls merge instead.
  restore=mergeBackupFile;
  function addPension(ev){
    ev.preventDefault();
    try{
      const round=Number($('pRound').value),number=$('pNumber').value.trim(),group=$('pGroup').value,channel=$('pChannel').value,count=Number($('pCount').value);
      const groups=group==='all'?[1,2,3,4,5]:[Number(group)],channels=channel==='both'?['online','offline']:[channel],next=clone(db);
      next.pension=Array.isArray(next.pension)?next.pension:[];
      const records=groups.flatMap(g=>channels.map(c=>({round,group:g,number,channel:c,count})));
      if(!records.every(validPension))throw Error('회차, 6자리 번호, 조, 채널, 수량을 확인하세요.');
      const add=records.filter(x=>!next.pension.some(y=>pKey(x)===pKey(y)));
      if(!add.length){toast('이미 등록된 구매 · 중복 등록하지 않았습니다');return}
      if(!confirm(add.reduce((n,x)=>n+x.count,0)+'매 실제 구매를 추가할까요? 동일 조·번호·채널은 제외합니다.'))return;
      next.pension.push(...add);store04(next);render();toast('연금복권 구매 저장 완료');
    }catch(e){alert(e.message)}
  }
  function changePension(i){
    const next=clone(db),e=next.pension?.[i];if(!e)return;
    const raw=prompt('이 구매의 총 수량 (1~100)',String(e.count));if(raw===null)return;
    const n=Number(raw);if(!Number.isSafeInteger(n)||n<1||n>100){alert('1~100 사이의 정수를 입력하세요');return}
    if(!confirm('실제 구매 수량을 '+n+'매로 정정할까요?'))return;
    e.count=n;try{store04(next);render();toast('수량 정정 완료')}catch(err){alert(err.message)}
  }
  window.addPension04=addPension;window.changePension04=changePension;window.syncDraws04=()=>syncDraws(true);
  function pensionView(){
    const es=pRecords(),s=pensionTotals(es),last=[...publicFeed.pension].sort((a,b)=>a.round-b.round).at(-1);
    const groups=['online','offline'].map(c=>[channelName(c),pensionTotals(es.filter(e=>e.channel===c))]);
    const metrics04=(title,value)=>'<div class="metric"><small>'+title+'</small><strong class="gold">'+value+'</strong></div>';
    const next=last?last.round+1:347;
    return '<h1>연금복권 <span class="gold">720+</span></h1><div class="notice" data-draw-status></div><div class="card"><div class="top"><h2>최신 당첨번호</h2><span class="pill">'+(last?last.round+'회':'미확인')+'</span></div>'+(last?'<small>'+esc(last.date)+' 추첨</small><h2>'+last.group+'조 '+esc(last.number)+'</h2><p>보너스 각 조 '+esc(last.bonus)+'</p>':'<p class="muted">결과 동기화 대기</p>')+'<button onclick="syncDraws04()">당첨 결과 동기화</button></div>'+
    '<div class="card"><h2>실제 구매 등록</h2><form onsubmit="addPension04(event)"><label>회차</label><input id="pRound" type="number" min="1" max="9999" required value="'+next+'"><label>번호 (앞자리 0 포함 6자리)</label><input id="pNumber" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required placeholder="000000"><label>구매 조</label><select id="pGroup"><option value="all">1~5조 세트 (5매)</option>'+[1,2,3,4,5].map(x=>'<option value="'+x+'">'+x+'조</option>').join('')+'</select><label>구매 채널</label><select id="pChannel"><option value="online">온라인</option><option value="offline">오프라인</option><option value="both">온라인 + 오프라인 (각각 등록)</option></select><label>조·채널별 실제 수량</label><input id="pCount" type="number" min="1" max="100" value="1" required><p class="muted">이미 등록된 동일 구매는 건너뜁니다. 사진 및 구매 기록은 이 브라우저에만 저장합니다.</p><button class="primary">실제 구매 기록 추가</button></form></div>'+
    '<div class="card"><h2>연금복권 실제 성과</h2><div class="grid">'+metrics04('총 구매',money(s.cost))+metrics04('일시금 당첨',money(s.cash))+metrics04('연금 약정 총액 (세전)',money(s.annuity))+metrics04('확정 손익 (약정 총액 기준)',money(s.net))+metrics04('확정 ROI',s.roi===null?'—':s.roi.toFixed(1)+'%')+metrics04('추첨 대기',money(s.waiting))+'</div><small>당첨금은 수령 확인이 아닌 세전 당첨액. 연금 당첨액은 지급기간 전체의 약정액이며 현재 수령액과 다릅니다.</small>'+groups.map(([n,v])=>'<div class="top"><small>'+n+'</small><b>'+money(v.cost)+' / 일시금 '+money(v.cash)+'</b></div>').join('')+'<hr>'+['1등','2등','3등','4등','5등','6등','7등','보너스','낙첨'].map(k=>'<div class="top"><small>'+k+'</small><b>'+(s.ranks[k]||0)+'매</b></div>').join('')+'</div>'+
    '<div class="card"><h2>구매 내역</h2>'+(!es.length?'<p class="empty">등록된 연금복권 구매 없음</p>':es.map((e,i)=>({e,i})).sort((a,b)=>b.e.round-a.e.round).map(({e,i})=>{const z=scorePension(e,publicFeed.pension.find(x=>x.round===e.round));return '<div class="game"><div style="flex:1"><small>'+e.round+'회 · '+channelName(e.channel)+' · '+e.count+'매</small><div><b>'+e.group+'조 '+esc(e.number)+'</b> · '+z.rank+'</div><small>'+(z.pending?'추첨 대기':z.monthly?'월 '+money(z.monthly*e.count)+' × '+z.months+'개월':money(z.cash*e.count))+'</small></div><button onclick="changePension04('+i+')">수량 정정</button></div>'}).join(''))+'<p class="muted">LAB → JSON 백업에 로또와 연금복권 모두 포함됩니다.</p></div>';
  }
  tabs[0][2]='로또';tabs.push(['pension','⑦','연금복권']);
  render=function(){
    if(tab==='pension'){
      $('nav').innerHTML=tabs.map(([id,icon,t])=>'<button class="'+(tab===id?'active':'')+'" onclick="go(\''+id+'\')"><span>'+icon+'</span>'+t+'</button>').join('');
      $('main').innerHTML=(!storageOK?'<div class="notice">브라우저 저장 제한 · 백업을 보관하세요.</div>':'')+pensionView();$('main').insertAdjacentHTML('afterbegin','<div class="row"><button onclick="go(\'home\')">로또 6/45</button><button onclick="go(\'pension\')" class="primary">연금복권 720+</button></div>');paintSync();
    }else{
      oldRender04();
      if(tab==='home'){
        $('main').insertAdjacentHTML('afterbegin','<div class="row"><button onclick="go(\'home\')" class="primary">로또 6/45</button><button onclick="go(\'pension\')">연금복권 720+</button></div><p class="muted" data-draw-status></p>');
      }
      if(tab==='stats'){
        const a=totals(true),b=pensionTotals(pRecords()),settled=a.settled+b.settled,prize=a.prize+b.cash+b.annuity;
        $('main').insertAdjacentHTML('afterbegin','<div class="card"><h2>로또 + 연금복권 통합 실제 성과</h2><div class="grid"><div class="metric"><small>전체 실제 구매</small><strong>'+money(a.cost+b.cost)+'</strong></div><div class="metric"><small>확정 당첨액 (세전 약정 포함)</small><strong>'+money(prize)+'</strong></div><div class="metric"><small>확정 손익</small><strong>'+money(prize-settled)+'</strong></div><div class="metric"><small>확정 ROI</small><strong>'+(settled?((prize-settled)/settled*100).toFixed(1)+'%':'—')+'</strong></div></div><small>로또 미확인 구매 제외 · 연금 약정 총액 '+money(b.annuity)+' 포함 · 추첨 대기 및 당첨금 미확정 게임은 ROI 제외</small><div class="row"><button onclick="go(\'pension\')">연금복권 상세</button></div></div>');
      }
      if(tab==='lab'){
        const label=[...$('main').querySelectorAll('label')].find(x=>x.textContent.includes('전체 복원'));if(label)label.textContent='JSON 백업 안전 복원 (기존 기록 유지)';
        $('main').insertAdjacentHTML('afterbegin','<div class="notice">v0.4 · 공개 결과 자동 조회 / 연금복권 로컬 저장<br><span data-draw-status></span></div>');
      }
    }
    paintDrawStatus();
  };
  syncNow=async function(manual=false){await oldSync04(manual);await syncDraws(manual)};
  document.querySelector('.version').textContent='v0.5';
  // Preserve raw old local data as a one-time recovery snapshot; never clear storage.
  try{const old=localStorage.getItem(KEY);if(old&&!localStorage.getItem('lotto-lab-pre-v04-backup'))localStorage.setItem('lotto-lab-pre-v04-backup',old)}catch(e){}
  (function extension(seed){
  const recKey='lotto-lab-public-pension-recommendations-v1';
  let recs=[],recBusy=false,recStatus='배포 시점 추천 · 최신 조회 대기';
  const validRec=x=>x&&validRound(x.round)&&validDate(x.date)&&digit6(x.number)&&Array.isArray(x.groups)&&x.groups.join(',')==='1,2,3,4,5'&&x.budget===5000&&x.model==='PENSION-LAB';
  function parseRec(x){if(x?.schema!==1||!Array.isArray(x.predictions)||!x.predictions.every(validRec)||new Set(x.predictions.map(y=>y.round)).size!==x.predictions.length)throw Error('추천 파일 형식 오류');return [...x.predictions].sort((a,b)=>b.round-a.round)}
  recs=parseRec(seed);
  try{const c=parseRec(JSON.parse(localStorage.getItem(recKey)));for(const r of c)if(!recs.some(x=>x.round===r.round))recs.push(r);recs.sort((a,b)=>b.round-a.round)}catch(e){}
  const key=(r,g)=>r.round+':'+r.number+':'+g;
  const state=(r,g)=>pRecords().some(x=>x.round===r.round&&x.number===r.number&&x.group===g&&x.channel==='online'&&x.count>0)?'yes':db.pensionRecStatus?.[key(r,g)]==='no'?'no':'unknown';
  const names={yes:'구매 완료',no:'미구매',unknown:'미확인'};
  function setPurchase(round,group,status){
    const r=recs.find(x=>x.round===round);if(!r||!['yes','no','unknown'].includes(status)||![0,1,2,3,4,5].includes(group))return;
    const gs=group?[group]:[1,2,3,4,5],next=clone(db);
    const eligible=gs.filter(g=>state(r,g)!=='yes');
    if(!eligible.length){toast('이미 구매 기록이 있습니다 · 기존 기록 유지');return}
    if(status==='yes'&&!confirm(r.round+'회 '+r.number+' / '+eligible.join(', ')+'조를 실제 온라인 구매했나요? '+money(eligible.length*1000)+'을 기록합니다.'))return;
    next.pension=Array.isArray(next.pension)?next.pension:[];
    next.pensionRecStatus=next.pensionRecStatus&&typeof next.pensionRecStatus==='object'?next.pensionRecStatus:{};
    for(const g of eligible){
      if(status==='yes'){const t={round:r.round,group:g,number:r.number,channel:'online',count:1};if(!next.pension.some(x=>pKey(x)===pKey(t)))next.pension.push(t);delete next.pensionRecStatus[key(r,g)]}
      else if(status==='no')next.pensionRecStatus[key(r,g)]='no';
      else delete next.pensionRecStatus[key(r,g)];
    }
    try{store04(next);render();toast('구매 상태 저장 · 기존 구매 보존')}catch(e){alert(e.message)}
  }
  window.setPensionRecPurchase=setPurchase;
  const oldMerge=mergeBackup;mergeBackup=function(current,incoming){const m=oldMerge(current,incoming);if(incoming.pensionRecStatus&&typeof incoming.pensionRecStatus==='object'){m.next.pensionRecStatus={...(m.next.pensionRecStatus||{})};for(const [k,v] of Object.entries(incoming.pensionRecStatus))if(/^\d{1,4}:\d{6}:[1-5]$/.test(k)&&v==='no'&&!(k in m.next.pensionRecStatus))m.next.pensionRecStatus[k]=v}return m};
  function rowButtons(r,g){const v=state(r,g);return '<div class="game" style="flex-wrap:wrap"><b style="min-width:85px">'+g+'조 '+esc(r.number)+'</b><div style="display:flex;gap:4px;flex:1;justify-content:flex-end">'+['yes','no','unknown'].map(x=>'<button style="font-size:11px;padding:6px;'+(x===v?'border-color:var(--gold);color:var(--gold)':'')+'" '+(v==='yes'?'disabled':'')+' onclick="setPensionRecPurchase('+r.round+','+g+',\''+x+'\')">'+names[x]+'</button>').join('')+'</div></div>'}
  function drawRec(){
    if(tab!=='pension')return;
    let el=document.getElementById('pension-rec-card');
    if(!el){el=document.createElement('div');el.id='pension-rec-card';el.className='card';const form=document.getElementById('pRound')?.closest('.card');if(form)form.before(el);else $('main').prepend(el)}
    const r=recs[0],confirmed=r?[1,2,3,4,5].filter(g=>state(r,g)==='yes'):[];
    el.innerHTML='<div class="top"><h2>연금복권 주간 추천</h2><span class="pill">PENSION LAB</span></div><p class="muted">'+esc(recStatus)+'</p>'+
      (!r?'<p class="empty">등록된 추천 없음</p>':'<div class="top"><small>'+r.round+'회 · '+esc(r.date)+' 추첨</small><span class="pill">'+confirmed.length+'/5조 구매</span></div><div style="font-size:29px;font-weight:900;letter-spacing:3px;color:var(--gold);margin:12px 0">전 조 '+esc(r.number)+'</div><div class="top"><small>온라인 예정 5,000원</small><b>실제 등록 '+money(confirmed.length*1000)+'</b></div><div class="row" style="margin:8px 0"><button onclick="setPensionRecPurchase('+r.round+',0,\'yes\')">전 조 구매 완료</button><button onclick="setPensionRecPurchase('+r.round+',0,\'no\')">미확인 조 미구매</button></div>'+[1,2,3,4,5].map(g=>rowButtons(r,g)).join('')+'<p class="muted">실제 구매 후 선택하세요. 기존 구매 완료 기록은 자동 삭제하지 않습니다. 판매 재고는 별도 확인해야 합니다.</p><div class="row"><button onclick="copyPensionRec()">번호 복사</button><button onclick="syncPensionRec()">추천 새로고침</button>' + '</div>')+
      (recs.length>1?'<details><summary>지난 추천 기록</summary>'+recs.slice(1).map(x=>'<div class="top"><small>'+x.round+'회 · '+esc(x.date)+'</small><b>전 조 '+esc(x.number)+'</b></div>'+[1,2,3,4,5].map(g=>rowButtons(x,g)).join('')).join('')+'</details>':'');
  }
  window.copyPensionRec=async()=>{if(!recs.length)return;try{await navigator.clipboard.writeText(recs[0].number);toast('추천번호 복사 완료')}catch(e){alert(recs[0].number)}};
  async function syncRec(){
    if(recBusy)return;recBusy=true;
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),15000);
    try{let f;try{const predictions=await window.readLottoFeed05('pension_prediction',ctl.signal);if(!predictions.length)throw Error('DB 초기 데이터 누락');f={schema:1,predictions};}catch(e){const res=await fetch(new URL('pension-predictions.json',location.href),{cache:'no-store',signal:ctl.signal});if(!res.ok)throw Error('HTTP '+res.status);f=await res.json();}const incoming=parseRec(f);for(const r of incoming){const old=recs.find(x=>x.round===r.round);if(old&&old.number!==r.number)throw Error('기존 추천 불일치');}for(const r of incoming)if(!recs.some(x=>x.round===r.round))recs.push(r);recs.sort((a,b)=>b.round-a.round);recStatus='추천 동기화 · '+new Date().toLocaleString('ko-KR');try{localStorage.setItem(recKey,JSON.stringify({schema:1,predictions:recs}))}catch(e){}}
    catch(e){recStatus='추천 조회 실패 · 기존 표시 유지 ('+e.message+')'}
    finally{clearTimeout(timer);recBusy=false;drawRec()}
  }
  window.syncPensionRec=syncRec;
  const previousRender=render;render=function(){previousRender();drawRec()};
  const previousSync=syncNow;syncNow=async function(manual=false){await Promise.allSettled([previousSync(manual),syncRec()])};
  setInterval(()=>{if(!document.hidden)syncRec()},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncRec()});window.addEventListener('online',syncRec);
})({"schema":1,"predictions":[{"round":347,"date":"2026-12-24","number":"614912","groups":[1,2,3,4,5],"budget":5000,"model":"PENSION-LAB"}]});
  render();syncNow(false);
  setInterval(()=>{if(!document.hidden)syncDraws(false)},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncDraws(false)});
  window.addEventListener('online',()=>syncDraws(false));
})();

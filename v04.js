(function installV04(){
  'use strict';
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
      const res=await fetch(new URL('draw-results.json',location.href),{cache:'no-store',signal:ctl.signal});
      if(!res.ok)throw Error('HTTP '+res.status);
      const feed=await res.json();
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
  tabs.push(['pension','⑦','연금']);
  render=function(){
    if(tab==='pension'){
      $('nav').innerHTML=tabs.map(([id,icon,t])=>'<button class="'+(tab===id?'active':'')+'" onclick="go(\''+id+'\')"><span>'+icon+'</span>'+t+'</button>').join('');
      $('main').innerHTML=(!storageOK?'<div class="notice">브라우저 저장 제한 · 백업을 보관하세요.</div>':'')+pensionView();paintSync();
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
  document.querySelector('.version').textContent='v0.4';
  // Preserve raw old local data as a one-time recovery snapshot; never clear storage.
  try{const old=localStorage.getItem(KEY);if(old&&!localStorage.getItem('lotto-lab-pre-v04-backup'))localStorage.setItem('lotto-lab-pre-v04-backup',old)}catch(e){}
  (function recommendationExtension(){
  const recKey='lotto-lab-public-pension-recommendations-v1';
  let recs=[],recBusy=false,recStatus='추천번호 조회 대기';
  const validRec=x=>x&&validRound(x.round)&&validDate(x.date)&&digit6(x.number)&&Array.isArray(x.groups)&&x.groups.join(',')==='1,2,3,4,5'&&x.budget===5000&&x.model==='PENSION-LAB';
  function parseRec(x){if(x?.schema!==1||!Array.isArray(x.predictions)||!x.predictions.every(validRec)||new Set(x.predictions.map(y=>y.round)).size!==x.predictions.length)throw Error('추천 파일 형식 오류');return [...x.predictions].sort((a,b)=>b.round-a.round)}
  try{recs=parseRec(JSON.parse(localStorage.getItem(recKey)))}catch(e){}
  function drawRec(){
    if(tab!=='pension'&&tab!=='home')return;
    let el=document.getElementById('pension-rec-card');
    if(!el){el=document.createElement('div');el.id='pension-rec-card';el.className='card';const form=document.getElementById('pRound')?.closest('.card');if(form)form.before(el);else if(tab==='home')$('main').append(el);else $('main').prepend(el)}
    const r=recs[0],records=pRecords();
    const confirmed=r?[1,2,3,4,5].filter(g=>records.some(x=>x.round===r.round&&x.number===r.number&&x.group===g&&x.channel==='online'&&x.count>0)):[];
    const open=r&&Date.now()<Date.parse(r.date+'T17:00:00+09:00');
    el.innerHTML='<div class="top"><h2>연금복권 주간 추천</h2><span class="pill">PENSION LAB</span></div><p class="muted">'+esc(recStatus)+'</p>'+
      (!r?'<p class="empty">등록된 추천 없음</p>':'<div class="top"><small>'+r.round+'회 · '+esc(r.date)+' 추첨</small><span class="pill">'+(open?'판매 여부 별도 확인':'지난 추천')+'</span></div><div style="font-size:29px;font-weight:900;letter-spacing:3px;color:var(--gold);margin:12px 0">전 조 '+esc(r.number)+'</div><p>1~5조 각 1매 · 온라인 예정 예산 '+money(r.budget)+'</p><small>이 기기에서 구매 등록된 추천 조: '+confirmed.length+'/5'+(confirmed.length?' ('+confirmed.join(', ')+'조)':'')+' · 미등록은 구매 미확인</small><div class="notice">실제 판매 재고는 확인되지 않았습니다. 추천만으로 구매 완료 처리하지 않습니다. 일부 조만 구매한 경우 실제 구매한 조만 기록하세요.</div><div class="row"><button onclick="copyPensionRec()">번호 복사</button>'+(tab==='home'?'<button onclick="go(\'pension\')">연금복권 상세</button>':'<button onclick="fillPensionRec()" '+(!open?'disabled':'')+'>구매 입력란 채우기</button>')+'</div>')+
      '<button onclick="syncPensionRec()">추천 동기화</button>'+
      (recs.length>1?'<details><summary>지난 추천 기록</summary>'+recs.slice(1).map(x=>'<div class="top"><small>'+x.round+'회 · '+esc(x.date)+'</small><b>전 조 '+esc(x.number)+'</b></div>').join('')+'</details>':'');
  }
  window.copyPensionRec=async()=>{if(!recs.length)return;try{await navigator.clipboard.writeText(recs[0].number);toast('추천번호 복사 완료')}catch(e){alert(recs[0].number)}};
  window.fillPensionRec=()=>{const r=recs[0];if(!r||Date.now()>=Date.parse(r.date+'T17:00:00+09:00')||tab!=='pension')return;const n=$('pNumber');if(n.value&&!confirm('현재 입력값을 추천번호로 바꿀까요?'))return;$('pRound').value=r.round;n.value=r.number;$('pGroup').value='all';$('pChannel').value='online';$('pCount').value=1;toast('입력만 완료 · 실제 구매 후 조를 확인해 저장하세요')};
  async function syncRec(){
    if(recBusy)return;recBusy=true;
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),15000);
    try{const res=await fetch(new URL('pension-predictions.json',location.href),{cache:'no-store',signal:ctl.signal});if(!res.ok)throw Error('HTTP '+res.status);const f=await res.json();recs=parseRec(f);recStatus='추천 동기화 · '+new Date().toLocaleString('ko-KR');try{localStorage.setItem(recKey,JSON.stringify(f))}catch(e){}}
    catch(e){recStatus='추천 조회 실패 · 기존 표시 유지 ('+e.message+')'}
    finally{clearTimeout(timer);recBusy=false;drawRec()}
  }
  window.syncPensionRec=syncRec;
  const previousRender=render;render=function(){previousRender();drawRec()};
  const previousSync=syncNow;syncNow=async function(manual=false){await previousSync(manual);await syncRec()};
  setInterval(()=>{if(!document.hidden)syncRec()},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncRec()});
  window.addEventListener('online',syncRec);
})();
  render();syncNow(false);
  setInterval(()=>{if(!document.hidden)syncDraws(false)},300000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncDraws(false)});
  window.addEventListener('online',()=>syncDraws(false));
})();

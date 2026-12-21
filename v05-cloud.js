(function installCloud05(){
  'use strict';
  const config=window.lottoPublicConfig05;
  if(!config)return;
  const {url,key}=config,ownerKey='lotto-lab-cloud-owner-v05',baseKey='lotto-lab-cloud-base-v05',sessKey='lotto-lab-cloud-session-v05',backupKey='lotto-lab-pre-v05-backup';
  let session=null,owner=null,base=null,active=false,busy=false,authBusy=false,info='클라우드 연결 전 · 기존 기록은 이 기기에 보존',timer=null;
  try{owner=localStorage.getItem(ownerKey);base=JSON.parse(localStorage.getItem(baseKey));session=JSON.parse(sessionStorage.getItem(sessKey));if(!session?.user?.id||session.user.id!==owner)session=null;active=!!session;const raw=localStorage.getItem(KEY);if(raw&&!localStorage.getItem(backupKey))localStorage.setItem(backupKey,raw)}catch(e){}
  const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
  function stable(x){if(x===undefined)return 'undefined';if(Array.isArray(x))return '['+x.map(stable).join(',')+']';if(object(x))return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';return JSON.stringify(x)}
  const eq=(a,b)=>stable(a)===stable(b);
  const safeKeys=x=>Object.keys(object(x)?x:{}).filter(k=>!['__proto__','prototype','constructor'].includes(k));
  function combine(b,a,c,path,first){
    if(eq(a,c))return a;
    if(!first){if(eq(a,b))return c;if(eq(c,b))return a}
    if(first){
      if(a===undefined)return c;if(c===undefined)return a;
      if(/\.(status|channel)$/.test(path)){if(a==='unknown')return c;if(c==='unknown')return a}
      if(/\.(games|winning)$/.test(path)){if(Array.isArray(a)&&!a.length)return c;if(Array.isArray(c)&&!c.length)return a}
      if(path.endsWith('.bonus')){if(a===null)return c;if(c===null)return a}
    }
    if(object(a)&&object(c)&&(first||b===undefined||object(b))){
      const out={};for(const k of new Set([...safeKeys(b),...safeKeys(a),...safeKeys(c)])){const v=combine(b?.[k],a[k],c[k],path+'.'+k,first);if(v!==undefined)out[k]=v}return out;
    }
    throw Error('기기 간 기록 충돌: '+path+' · 기존 기록 유지');
  }
  const pensionId=x=>[x.round,x.group,x.number,x.channel].join(':');
  const rules={rounds:x=>String(x.round),extra:x=>String(x.id),pension:pensionId};
  function mergeData(b,a,c,first){
    if(!validate(a)||!validate(c)||(!first&&!validate(b)))throw Error('원장 형식 확인 필요');
    const out={};
    for(const k of new Set([...safeKeys(b),...safeKeys(a),...safeKeys(c)])){
      if(rules[k]){
        const map=x=>new Map((Array.isArray(x)?x:[]).map(v=>[rules[k](v),v]));
        const bm=map(b?.[k]),am=map(a[k]),cm=map(c[k]);out[k]=[];
        for(const id of new Set([...bm.keys(),...am.keys(),...cm.keys()])){const v=combine(bm.get(id),am.get(id),cm.get(id),k+'.'+id,first);if(v!==undefined)out[k].push(v)}
      }else{
        const v=combine(b?.[k],a[k],c[k],k,first);if(v!==undefined)out[k]=v;
      }
    }
    if(!validate(out))throw Error('병합 결과 검증 실패 · 기존 유지');
    if(out.pension&&(!Array.isArray(out.pension)||out.pension.some(x=>!Number.isSafeInteger(x.round)||x.round<1||!Number.isInteger(x.group)||x.group<1||x.group>5||typeof x.number!=='string'||!/^\d{6}$/.test(x.number)||!['online','offline'].includes(x.channel)||!Number.isInteger(x.count)||x.count<1||x.count>100)||new Set(out.pension.map(pensionId)).size!==out.pension.length))throw Error('연금 원장 검증 실패');
    return out;
  }
  // A missing row on first import is not a deletion. Later edits merge against the last shared snapshot.
  const empty={schema:1,rounds:[],extra:[],budget:5000};
  const a={...empty,pension:[{round:347,group:1,number:'000001',channel:'online',count:1}]};
  const c={...empty,pension:[{round:347,group:2,number:'000001',channel:'online',count:1}]};
  if(mergeData(undefined,a,c,true).pension.length!==2||mergeData(empty,a,c,false).pension.length!==2)throw Error('cloud merge self-test');
  function paint(){document.querySelectorAll('[data-cloud-state]').forEach(x=>x.textContent=info)}
  function setInfo(s){info=s;paint()}
  async function request(path,opts={}){
    const ctrl=new AbortController(),t=setTimeout(()=>ctrl.abort(),20000);
    try{const r=await fetch(url+path,{...opts,signal:ctrl.signal,cache:'no-store',headers:{apikey:key,Accept:'application/json','Content-Type':'application/json',...(opts.headers||{})}});let raw=await r.text(),data=null;try{data=raw?JSON.parse(raw):null}catch(e){}if(!r.ok){const code=data?.error_code||data?.code||'';const messages={invalid_credentials:'이메일 또는 비밀번호가 일치하지 않습니다.',email_not_confirmed:'이메일 인증이 완료되지 않았습니다.',over_request_rate_limit:'로그인 요청이 너무 많습니다. 잠시 후 다시 시도하세요.',user_banned:'사용이 제한된 계정입니다.'};let err=Error(messages[code]||(r.status===400&&/invalid login credentials/i.test(String(data?.msg||data?.message||data?.error_description||''))?'이메일 또는 비밀번호가 일치하지 않습니다.':'서버 응답 '+r.status+' · '+(code||'요청 실패')));err.status=r.status;throw err}return data}finally{clearTimeout(t)}
  }
  function storeSession(s){
    if(!s?.access_token||!s?.refresh_token||!s?.user?.id)throw Error('로그인 응답 확인 필요');
    session={...s,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)};
    sessionStorage.setItem(sessKey,JSON.stringify(session));
  }
  async function ensure(){
    if(!session?.user?.id||session.user.id!==owner||!active)throw Error('로그인 및 최초 이전 필요');
    if(session.expires_at<Date.now()/1000+90){const prev=session.user.id;const s=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:JSON.stringify({refresh_token:session.refresh_token})});if(s?.user?.id!==prev)throw Error('계정 불일치');storeSession(s)}
    return {Authorization:'Bearer '+session.access_token};
  }
  async function getLatest(h){
    const rows=await request('/rest/v1/lotto_private_snapshots?select=revision,data,created_at&order=revision.desc&limit=1',{headers:h});
    if(!Array.isArray(rows))throw Error('원격 원장 형식 오류');return rows[0]||null;
  }
  function keepLocal(data,rev){
    if(!eq(db,data)){localStorage.setItem(KEY,JSON.stringify(data));db=clone(data)}
    base={owner,revision:rev,data:clone(data)};localStorage.setItem(baseKey,JSON.stringify(base));storageOK=true;
  }
  async function sync(manual=false){
    if(!active||busy||authBusy)return;busy=true;
    try{
      const h=await ensure(),remote=await getLatest(h);
      if(!active||!session||session.user.id!==owner)return;
      let start=clone(db),merged=start,rev=remote?.revision||0;
      if(remote){
        if(base?.owner===owner&&base.revision>rev)throw Error('클라우드 버전 불일치 · 기존 기록 유지');
        merged=mergeData(base?.owner===owner?base.data:undefined,start,remote.data,base?.owner!==owner);
      }else if(base?.owner===owner&&base.revision>0)throw Error('클라우드 원장 누락 · 기존 기록 유지');
      if(!remote||!eq(merged,remote.data)){
        try{await request('/rest/v1/lotto_private_snapshots',{method:'POST',headers:{...h,Prefer:'return=minimal'},body:JSON.stringify({user_id:owner,revision:rev+1,data:merged})});rev++}
        catch(e){if(e.status===409){setInfo('다른 기기에서 저장됨 · 다음 조회에 안전 재병합');return}throw e}
        const verified=await getLatest(h);if(!verified||verified.revision!==rev||!eq(verified.data,merged))throw Error('저장 후 검증 불일치 · 다음 조회에서 병합');
      }
      if(!active||session?.user?.id!==owner)return;
      const current=clone(db);
      if(!eq(current,start)){
        // Keep original baseline if edits raced with the network: merge again next time, never overwrite them.
        setInfo('새 로컬 변경 감지 · 다음 조회에서 병합');return;
      }
      const changed=!eq(db,merged);keepLocal(merged,rev);
      setInfo('클라우드 동기화 완료 · 백업 #'+rev+' · '+new Date().toLocaleString('ko-KR'));
      if(changed&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)&&tab!=='scan')render();
      if(manual)toast('클라우드 동기화 확인 완료');
    }catch(e){setInfo('동기화 보류 · '+e.message+' · 로컬 원장 보존');if(e.status===401){active=false;session=null;sessionStorage.removeItem(sessKey);render()}}
    finally{busy=false;paint()}
  }
  window.cloudLogin05=async function(ev){
    ev.preventDefault();if(authBusy||busy)return;authBusy=true;
    const button=$('cloudSubmit05'),email=$('cloudEmail05').value.trim(),password=$('cloudPass05').value;
    if(button){button.disabled=true;button.textContent='로그인 확인 중…'}
    setInfo('로그인 확인 중…');
    let authenticated=false;
    try{
      const s=await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email,password})});
      const uid=s?.user?.id;if(!uid)throw Error('계정 확인 필요');
      if(owner&&owner!==uid)throw Error('이 기기는 다른 계정에 연결되어 있습니다. 기존 기록은 전송하지 않습니다.');
      if(!owner&&!confirm('로그인 성공! 현재 기기의 기존 기록을 이 계정에 안전 병합할까요?')){setInfo('로그인 확인 성공 · 데이터 이전 취소');return}
      if(!owner){const raw=localStorage.getItem(KEY);if(raw&&!localStorage.getItem(backupKey))localStorage.setItem(backupKey,raw);localStorage.setItem(ownerKey,uid);owner=uid}
      storeSession(s);active=true;authenticated=true;setInfo('로그인 성공 · 클라우드 데이터 이전 시작');
    }catch(e){const msg='로그인 실패: '+(e.name==='AbortError'?'서버 응답 시간 초과':e.message);setInfo(msg);alert(msg)}
    finally{authBusy=false;if(button){button.disabled=false;button.textContent='로그인 및 안전 이전'}if(authenticated){render();sync(true)}}
  };
  window.cloudTogglePass05=function(){const p=$('cloudPass05');if(p)p.type=p.type==='password'?'text':'password'};
  window.cloudLogout05=async function(){if(busy||authBusy){toast('동기화 중에는 로그아웃할 수 없습니다');return}active=false;const s=session;session=null;sessionStorage.removeItem(sessKey);try{if(s?.access_token)await request('/auth/v1/logout',{method:'POST',headers:{Authorization:'Bearer '+s.access_token}})}catch(e){}setInfo('로그아웃 · 기존 기기 기록은 유지');render()};
  window.cloudSync05=()=>sync(true);
  window.cloudBackup05=function(){download('lotto-lab-local-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(db,null,2),'application/json')};
  window.cloudOldBackup05=function(){const raw=localStorage.getItem(backupKey);if(!raw){toast('최초 로컬 스냅샷 없음');return}download('lotto-lab-before-v05.json',raw,'application/json')};
  window.cloudHistory05=async function(){
    try{const h=await ensure();const a=await request('/rest/v1/lotto_private_snapshots?select=revision,created_at&order=revision.desc&limit=30',{headers:h});const el=$('cloudHistoryList05');if(el)el.innerHTML=a.map(r=>'<div class="top"><small>#'+Number(r.revision)+' · '+esc(new Date(r.created_at).toLocaleString('ko-KR'))+'</small><button onclick="cloudDownload05('+Number(r.revision)+')">JSON</button></div>').join('')||'<p>백업 없음</p>'}
    catch(e){setInfo('백업 조회 실패 · '+e.message)}
  };
  window.cloudDownload05=async function(rev){try{if(!Number.isSafeInteger(rev)||rev<1)return;const h=await ensure(),a=await request('/rest/v1/lotto_private_snapshots?select=data&revision=eq.'+rev+'&limit=1',{headers:h});if(!a?.[0]?.data)throw Error('백업 없음');download('lotto-lab-cloud-r'+rev+'.json',JSON.stringify(a[0].data,null,2),'application/json')}catch(e){setInfo('백업 다운로드 실패 · '+e.message)}};
  function panel(){
    return '<div class="card"><div class="top"><h2>개인 클라우드 / 백업</h2><span class="pill">v0.5.1</span></div><p data-cloud-state role="status" aria-live="polite" style="font-weight:700;color:var(--gold);overflow-wrap:anywhere"></p>'+
      (active&&session?'<p>계정 연결됨 · '+esc(session.user?.email||'개인 계정')+'</p><div class="row"><button onclick="cloudSync05()">지금 동기화</button><button onclick="cloudLogout05()">로그아웃</button></div><button onclick="cloudHistory05()">클라우드 백업 목록</button><div id="cloudHistoryList05"></div>':'<p>최초 한 번 Supabase 프로젝트에 개인 이메일 계정을 생성한 뒤 로그인하세요. 로그인 시 이 기기의 기존 기록을 확인 후 안전 병합합니다.</p><a href="https://supabase.com/dashboard/project/chqplodvbifszssnufgn/auth/users" target="_blank" rel="noopener">개인 계정 생성 (Supabase Authentication)</a><form onsubmit="cloudLogin05(event)"><label>이메일</label><input id="cloudEmail05" type="email" autocomplete="username" autocapitalize="none" spellcheck="false" required><label>비밀번호</label><input id="cloudPass05" type="password" autocomplete="current-password" required><button type="button" onclick="cloudTogglePass05()">비밀번호 보기 / 숨기기</button><button id="cloudSubmit05" type="submit" class="primary">로그인 및 안전 이전</button></form>')+
      '<div class="row"><button onclick="cloudBackup05()">현재 JSON 백업</button><button onclick="cloudOldBackup05()">최초 이전 전 백업</button></div><small>백업은 변경 시 새 버전으로 보관하며 이전 버전을 수정/삭제하지 않습니다. 다른 기기에서는 같은 계정으로 로그인하세요. 로그아웃 후에도 이 기기에 기존 기록은 남습니다. 공유 기기 사용 주의. 충돌은 자동 덮어쓰기하지 않습니다.</small></div>';
  }
  const originalRender05=render;render=function(){if(tab==='lab'&&!active&&(authBusy||['cloudEmail05','cloudPass05'].includes(document.activeElement?.id))&&$('cloudEmail05')){paint();return}originalRender05();if(tab==='lab')$('main').insertAdjacentHTML('afterbegin',panel());else if(tab==='home'||tab==='pension')$('main').insertAdjacentHTML('beforeend','<div class="card"><div class="top"><small data-cloud-state></small><button onclick="go(\'lab\')">클라우드 / 백업</button></div></div>');paint()};
  const originalSave05=save;save=function(){const result=originalSave05();if(result&&active){clearTimeout(timer);timer=setTimeout(()=>sync(false),800)}return result};
  render();if(active)sync(false);
  setInterval(()=>{if(active&&!document.hidden)sync(false)},15000);
  document.addEventListener('visibilitychange',()=>{if(active&&!document.hidden)sync(false)});
  window.addEventListener('online',()=>{if(active)sync(false)});
})();

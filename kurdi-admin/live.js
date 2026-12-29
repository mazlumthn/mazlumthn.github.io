'use strict';
// A single private SSE stream, not a database read every two seconds.
const LIVE_DB='https://radyoyekurdi-10d14070-default-rtdb.europe-west1.firebasedatabase.app/kurdi_live.json';
let liveSource=null,liveTimer=0,liveRetry=0,liveGeneration=0,liveConnected=false,liveReady=false,liveLastEvent=0,liveRows=Object.create(null),liveFailures=0,liveHistoryRows=[],liveConnecting=false;
function liveApply(tree,kind,event){
 const parts=String(event.path||'/').split('/').filter(Boolean);
 if(parts.some(p=>['__proto__','constructor','prototype'].includes(p)))return tree;
 const data=event.data;
 if(kind==='put'&&!parts.length)return data&&typeof data==='object'?Object.assign(Object.create(null),data):Object.create(null);
 let parent=tree;
 for(const key of parts.slice(0,-1)){if(!parent[key]||typeof parent[key]!=='object')parent[key]=Object.create(null);parent=parent[key]}
 if(kind==='put'){
  const key=parts.at(-1);if(data===null)delete parent[key];else parent[key]=data;
 }else if(kind==='patch'){
  const key=parts.at(-1);let dest=parts.length?(parent[key]||=Object.create(null)):parent;
  for(const [k,v] of Object.entries(data||{})){if(k.includes('/')){tree=liveApply(tree,'put',{path:'/'+[...parts,k].join('/'),data:v});continue}if(['__proto__','constructor','prototype'].includes(k))continue;if(v===null)delete dest[k];else dest[k]=v;}
 }
 return tree;
}
function liveSummary(rows,now=Date.now()){
 let active=0,listening=0,rank=Object.create(null),today=new Set(),recent=0;
 const day=new Date(now).toISOString().slice(0,10);
 for(const [uid,v] of Object.entries(rows)){
  if(!v||!Number.isFinite(v.lastSeen)||v.lastSeen>now+30000)continue;
  if(new Date(v.lastSeen).toISOString().slice(0,10)===day)today.add(uid);
  if(v.lastSeen<now-75000)continue;
  recent++;if(v.screen===true)active++;
  if(v.listening===true&&/^[A-Za-z0-9_-]{1,100}$/.test(v.station||'')){listening++;rank[v.station]=(rank[v.station]||0)+1}
 }
 return {active,listening,rank,today,recent};
}
function liveRender(){
 if(!session||!$('dashboard')||document.hidden||$('dashboard').hidden)return;
 if(!liveReady||!liveConnected){setText('dActive','—');setText('dListening','—');setText('liveStatus',liveConnecting?'Canlı bağlantı kuruluyor…':'Bağlantı kesildi · yeniden bağlanıyor');return}
 const s=liveSummary(liveRows);
 setText('dActive',num(s.active));setText('dListening',num(s.listening));
 const historyToday=new Set(liveHistoryRows.filter(r=>Date.parse(r.document?.fields?.lastSeen?.timestampValue)>=Date.parse(new Date().toISOString().slice(0,10)+'T00:00:00Z')).map(r=>r.document.name.split('/').pop()));
 for(const u of s.today)historyToday.add(u);
 setText('dDevices',num(historyToday.size));
 setText('liveStatus','● CANLI · ekran yenilendi '+new Date().toLocaleTimeString('tr-TR')+(liveLastEvent?' · son veri '+new Date(liveLastEvent).toLocaleTimeString('tr-TR'):'')+(Object.keys(liveRows).length>=1500?' · 1.500 son kayıt sınırı':''));
 const ranks=$('liveRadios');if(!ranks)return;
 ranks.replaceChildren();const entries=Object.entries(s.rank).sort((a,b)=>b[1]-a[1]).slice(0,10);
 if(!entries.length){ranks.append(el('div','empty','Şu anda yayın dinlediği bildirilen cihaz yok.'));return}
 for(const [id,n] of entries){const st=stations.find(x=>x.id===id),row=el('div','rank');if(st)row.append(logo(st));row.append(el('strong','',st?.name||'Katalog dışı radyo'),el('span','small',num(n)+' dinleyici'));ranks.append(row)}
}
function liveHistory(rows){liveHistoryRows=rows||[];liveRender()}
function liveClose(){liveGeneration++;if(liveSource)liveSource.close();liveSource=null;liveConnected=false;liveReady=false;liveConnecting=false;clearTimeout(liveRetry);liveRetry=0}
function liveSchedule(gen){if(gen!==liveGeneration||!session)return;if(liveSource)liveSource.close();liveSource=null;liveConnected=false;liveReady=false;liveConnecting=false;liveRender();clearTimeout(liveRetry);liveRetry=setTimeout(()=>{liveRetry=0;liveConnect()},Math.min(60000,2000*Math.pow(2,Math.min(5,liveFailures++))))}
async function liveConnect(){
 if(!session||liveSource||liveConnecting||document.hidden||$('dashboard')?.hidden)return;
 const generation=++liveGeneration;liveConnecting=true;liveRender();
 try{
  const t=await token();if(generation!==liveGeneration||!session)return;
  const url=LIVE_DB+'?auth='+encodeURIComponent(t)+'&orderBy='+encodeURIComponent(JSON.stringify('lastSeen'))+'&startAt='+(Date.now()-86400000)+'&limitToLast=1500';
  const source=new EventSource(url);liveSource=source;liveConnecting=false;
  source.onopen=()=>{if(generation!==liveGeneration)return;liveConnected=true;liveFailures=0;liveRender()};
  for(const kind of ['put','patch'])source.addEventListener(kind,e=>{
   if(generation!==liveGeneration)return;
   try{liveRows=liveApply(liveRows,kind,JSON.parse(e.data));liveReady=true;liveLastEvent=Date.now();liveRender()}catch{liveSchedule(generation)}
  });
  source.addEventListener('auth_revoked',()=>{if(session)session.until=0;liveSchedule(generation)});
  source.addEventListener('cancel',()=>liveSchedule(generation));source.onerror=()=>liveSchedule(generation);
 }catch{liveSchedule(generation)}
}
function liveStart(){liveStop();liveFailures=0;liveRows=Object.create(null);liveHistoryRows=[];liveLastEvent=0;liveConnect();liveTimer=setInterval(()=>{
 if(document.hidden||$('dashboard')?.hidden){if(liveSource||liveConnecting)liveClose();return}
 if(!liveSource&&!liveConnecting&&!liveRetry)liveConnect();liveRender();
 },2000)}
function liveStop(){clearInterval(liveTimer);liveTimer=0;liveClose();liveRows=Object.create(null);liveHistoryRows=[]}
document.addEventListener('visibilitychange',()=>{if(!session||!liveTimer)return;if(document.hidden)liveClose();else liveConnect()});

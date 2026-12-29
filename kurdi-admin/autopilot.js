'use strict';
const AUTO_REPORT='https://raw.githubusercontent.com/mazlumthn/mazlumthn.github.io/main/kurdi-admin/autopilot.json';
const CARD_ARTS=[['mountains','Dağların sesi','mountains.jpg'],['studio','Stüdyo ışıkları','studio.jpg'],['culture','Kültür ve müzik','culture.jpg'],['community','Dinleyici dünyası','community.jpg']];
let autoReport=null,autoBusy=false;
const chosenArt={notice:'community',update:'mountains'};
function allStreamKeys(s){return new Set([s.url,...(s.alternates||[])].filter(safeUrl).map(streamKey))}
function findDuplicate(s,ignore=-1){return stations.find((x,i)=>i!==ignore&&(same(x,s)||[...allStreamKeys(s)].some(k=>allStreamKeys(x).has(k))))}
function autoBadge(txt){return el('span','pill',txt)}
function autoRender(){
 if(!$('autoSources'))return;const r=autoReport;
 const live=stations.filter(s=>s.enabled).length;
 setText('autoCatalog',num(stations.length));setText('autoLive',num(live));setText('autoMatched',r?num(r.matched):'—');setText('autoCandidates',r?num((r.candidates||[]).filter(s=>!findDuplicate(s)).length):'—');
 setText('autoLast',r?'Son dizin raporu: '+new Date(r.generatedAt).toLocaleString('tr-TR'):'Dizin raporu henüz gelmedi.');
 $('autoSources').replaceChildren();
 const src=r?.sources||[{source:'Radio Browser',status:'pending',total:0},{source:'IPRD',status:'pending',total:0}];
 for(const s of src){const row=el('div','source-item');const box=el('div');box.append(el('b','',s.source),el('small','small',s.status==='ok'?s.total+' eşleşen metaveri':s.status==='partial'?'Kısmi sonuç':s.status==='pending'?'İlk tarama bekleniyor':'Kaynak erişilemedi'));row.append(box,autoBadge(s.status==='ok'?'Alındı':s.status==='partial'?'Kısmi':s.status==='pending'?'Bekliyor':'Çevrimdışı'));$('autoSources').append(row)}
 const c=Object.entries(r?.curatedSources||stations.reduce((a,s)=>(a[s.source||'Diğer']=(a[s.source||'Diğer']||0)+1,a),{}));
 for(const [name,n] of c){const row=el('div','source-item');row.append(el('span','',name),el('b','',num(n)+' kayıt'));$('autoSources').append(row)}
 $('autoList').replaceChildren();
 for(const s of (r?.candidates||[]).filter(s=>!findDuplicate(s)).slice(0,100)){const row=el('div','auto-row'),n=el('div','name');n.append(el('b','',s.name),el('small','',[s.country,s.category,(s.sources||[s.source]).join(' · ')].join(' / ')));const b=el('button','outline','Taslağa al');b.onclick=()=>guarded(async()=>{if(addIncoming({...s,alternates:[]})){render();autoRender();toast('Taslağa eklendi; kaydet veya yayınla.')}});row.append(logo(s),n,b);$('autoList').append(row)}
 if(!$('autoList').children.length)$('autoList').append(el('p','small',r?'Katalog dışında yeni aday bulunmadı.':'İlk otomatik denetim sonucu bekleniyor.'));
 $('autoHealth').replaceChildren();
 for(const h of (r?.health||[]).filter(h=>h.alternateSuggestions?.length||h.observations?.some(o=>o.reported===0)).slice(0,100)){const s=stations.find(s=>s.id===h.id||s.name===h.name&&s.url===h.url);if(!s)continue;const row=el('div','auto-row'),n=el('div','name');n.append(el('b','',s.name),el('small','',h.alternateSuggestions?.length?'Yedek adres adayı · kimliği kontrol et':'Dizin olumsuz bildirdi · kesin kesinti değil'));const b=el('button','outline','İncele');b.onclick=()=>{jump('catalog');openEdit(stations.indexOf(s));if(h.alternateSuggestions?.length){$('altSuggestion').textContent='Dizin önerisi: '+h.alternateSuggestions.join(' · ');}};row.append(logo(s),n,b);$('autoHealth').append(row)}
 if(!$('autoHealth').children.length)$('autoHealth').append(el('p','small',r?'İncelenecek yeni aday yok.':'Veri bekleniyor.'));
}
async function loadAuto(){if(autoBusy||!session||!$('autoSources'))return;autoBusy=true;try{const r=await request(AUTO_REPORT+'?t='+Math.floor(Date.now()/600000));if(r?.schema===1&&Array.isArray(r.sources)&&Array.isArray(r.candidates)&&Array.isArray(r.health)){autoReport=r;autoRender()}else setText('autoLast','İlk planlı tarama henüz tamamlanmadı.')}catch{setText('autoLast','Rapor alınamadı. Son geçerli veri korunuyor.')}finally{autoBusy=false}}
function renderCardStudio(kind){
 const holder=$(kind+'ArtChoices');holder.replaceChildren();
 for(const [id,label,file] of CARD_ARTS){const b=el('button','art-choice');b.type='button';b.setAttribute('aria-pressed',String(chosenArt[kind]===id));const im=el('img');im.src='card_'+file;im.alt=label;b.append(im,el('span','',label));b.onclick=()=>{chosenArt[kind]=id;renderCardStudio(kind)};holder.append(b)}
 const preview=$(kind+'Preview');const art=CARD_ARTS.find(a=>a[0]===chosenArt[kind])||CARD_ARTS[0];preview.style.backgroundImage='url("card_'+art[2]+'")';
 preview.dataset.kind=kind==='update'?'update':$(kind+'Kind').value;
 setText(kind+'PreviewTitle',$(kind+'Title').value|| (kind==='update'?'Yeni sürüm hazır':'Radyon seni bekliyor'));
 setText(kind+'PreviewBody',$(kind+'Body').value||(kind==='update'?'Daha akıcı bir radyo deneyimi.':'Sevdiğin sesleri keşfet.'));
}
function applyNoticeTemplate(i){
 const t=[['Radyon seni bekliyor','Sevdiğin Kürtçe radyolara kaldığın yerden devam et.','home','community'],['Yeni sesleri keşfet','Kürtçe müziğin farklı renklerine keşfette ulaş.','explore','culture'],['Bu akşam sohbet edelim','Dinleyici topluluğuna katıl, sevdiğin radyoyu paylaş.','chat','studio'],['Yeni sürüm hazır','En yeni özellikler için Google Play’i ziyaret et.','update','mountains']][i];$('noticeTitle').value=t[0];$('noticeBody').value=t[1];$('noticeRoute').value=t[2];chosenArt.notice=t[3];renderCardStudio('notice')
}
function studioBind(){
 chosenArt.update=CARD_ARTS.some(a=>a[0]===feed.update?.art)?feed.update.art:'mountains';chosenArt.notice='community';
 for(const k of ['update','notice']){for(const x of [k+'Title',k+'Body',k+'Kind'])$(x)?.addEventListener('input',()=>renderCardStudio(k));renderCardStudio(k)}
 document.querySelectorAll('[data-template]').forEach(b=>b.onclick=()=>applyNoticeTemplate(+b.dataset.template));
 $('autoRefresh').onclick=loadAuto;$('autoImport').onclick=()=>guarded(async()=>{if(!autoReport)throw Error('Önce dizin raporu gelmeli.');let n=0;for(const s of autoReport.candidates||[])if(addIncoming({...s,alternates:[]}))n++;if(n){render();autoRender();}toast(n+' yeni taslak hazır. Radyo kimlikleri doğrulanmadan yayınlanmaz.')});
 $('autoCategorizeAll').onclick=()=>{stations=stations.map(categoryInfer);markDirty();render();autoRender();toast('Kategoriler güncellendi; yayınla düğmesini kullan.')};
 $('duplicateFind').onclick=()=>{const name=$('stName').value.trim(),url=$('stUrl').value.trim(),country=$('stCountry').value.toUpperCase();const found=findDuplicate({id:'',name,url,country,alternates:[]},editIndex);setText('altSuggestion',found?'Mevcut kayıt: '+found.name+' · '+found.url:'Aynı ad/adres bulunan kayıt yok.');};
 loadAuto();
}

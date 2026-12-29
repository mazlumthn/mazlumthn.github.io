"""Public metadata audit. Does not open stream URLs or use credentials."""
import json, re, unicodedata, urllib.request, urllib.parse, datetime, pathlib, hashlib
from collections import Counter
ROOT=pathlib.Path(__file__).resolve().parent
FIRE='https://firestore.googleapis.com/v1/projects/radyoyekurdi-10d14070/databases/(default)/documents/kurdi_public/catalog'
RB=['https://de1.api.radio-browser.info','https://de2.api.radio-browser.info','https://fi1.api.radio-browser.info']
IPRD='https://iprd-org.github.io/iprd/site_data/metadata/catalog.json'
LANGS=['kurdish','kurdi','kurmanji','sorani','zazaki','gorani','hewrami','kelhuri']
DIALECTS={'kurmanji':'Kurmancî','kurmanci':'Kurmancî','zazaki':'Zazakî','zazaca':'Zazakî','sorani':'Soranî','gorani':'Goranî / Hewramî','hewrami':'Goranî / Hewramî','kelhuri':'Kelhurî'}
COUNTRY={'turkey':'TR','turkiye':'TR','iraq':'IQ','iran':'IR','syria':'SY','germany':'DE','netherlands':'NL','france':'FR','switzerland':'CH','united kingdom':'GB','sweden':'SE','austria':'AT','belgium':'BE','denmark':'DK','norway':'NO','united states':'US','canada':'CA','armenia':'AM'}
def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
def norm(s): return ''.join(c for c in unicodedata.normalize('NFKD',str(s).lower().replace('ı','i')) if c.isascii() and c.isalnum())
def safe(u):
    try:
        x=urllib.parse.urlsplit(u)
        return x.scheme in ('https','http') and x.hostname and '.' in x.hostname and not x.username and not x.password and not re.match(r'^\d|.*\.(local|internal|localhost|test|invalid|example|lan)$',x.hostname)
    except Exception:return False
def key(u):
    if not safe(u):return ''
    x=urllib.parse.urlsplit(u)
    try: port=x.port
    except ValueError:return ''
    q=urllib.parse.parse_qsl(x.query,keep_blank_values=True)
    q=sorted((a,b) for a,b in q if a.lower() not in ('listenerid','listeningsessionid','downloadsessionid','awparams','zt','zs'))
    path=x.path.rstrip('/;')
    return x.hostname.lower()+(':'+str(port) if port and port not in (80,443) else '')+path+'?'+urllib.parse.urlencode(q)
def get(url,cap=20_000_000):
    rq=urllib.request.Request(url,headers={'User-Agent':'KurdishRadioCatalog/1.0 (metadata-only)','Accept':'application/json'})
    with urllib.request.urlopen(rq,timeout=15) as res:
        b=res.read(cap+1)
        if len(b)>cap:raise ValueError('response too large')
        return json.loads(b)
def strings(v):return ' '.join(map(str,v)) if isinstance(v,list) else str(v or '')
def language(s):return bool(re.search(r'kurd|kurman|soran|zaza|gorani|hewram|kelhur',strings(s),re.I))
def filtered(name,tags):
    return norm(name).startswith(('afro505','babylonfm','newliferadio','kurdistan24')) or bool(re.search(r'politic|politika|politique|siyasi|\bnews\b|\bhaber\b|\btalk\b|propaganda|kurdistan24|afro505|ahmet\s*kaya|\bquran\b|\bislamic\b|religious|dini',name+' '+tags,re.I))
def genre(tags):
    if re.search(r'folk|turku|türkü|govend|dengbej|dengbêj|traditional|folklor',tags,re.I):return 'Türkü'
    if re.search(r'arabesk',tags,re.I):return 'Arabesk'
    if re.search(r'rock',tags,re.I):return 'Rock'
    if re.search(r'pop',tags,re.I):return 'Yabancı Pop'
    return 'Kürtçe'
def country(v):
    x=str(v or '').strip()
    return x.upper() if re.fullmatch(r'[a-zA-Z]{2}',x) else COUNTRY.get(x.lower(),'')
def make(source,name,url,cc,lang,tags,logo='',website='',sid='',status=-1,codec='',bitrate=0,checked=''):
    name=str(name or '').strip()[:120]; cc=country(cc); tags=strings(tags)[:400]; lang=strings(lang)[:120]
    if not name or not safe(url) or not cc or not language(lang) or filtered(name,tags):return None
    d=[v for k,v in DIALECTS.items() if k in norm(lang)]
    return dict(id='auto-'+hashlib.sha256((key(url)+cc).encode()).hexdigest()[:24],name=name,url=url,country=cc,language=lang,tags=tags,category=genre(tags),dialects=list(dict.fromkeys(d)),source=source,logo=logo if safe(logo) else '',website=website if safe(website) else '',directoryId=sid if source=='Radio Browser' else '',checkOk=status,checkTime=checked,codec=codec,bitrate=bitrate,kurdish=True,webRadio=bool(re.search('internet|online|web',tags,re.I)),enabled=False,draft=True,alternates=[])
def rb():
    rows=[]; failures=0
    for lang in LANGS:
        result=None
        for host in RB:
            try:
                j=get(host+'/json/stations/search?'+urllib.parse.urlencode({'language':lang,'hidebroken':'false','limit':200}),4_000_000)
                if isinstance(j,list): result=j;break
            except Exception:pass
        if result is None:failures+=1;continue
        for r in result:
            try:
                x=make('Radio Browser',r.get('name'),r.get('url_resolved') or r.get('url'),r.get('countrycode'),r.get('language'),r.get('tags'),r.get('favicon'),r.get('homepage'),r.get('stationuuid',''),1 if str(r.get('lastcheckok'))=='1' else 0,r.get('codec',''),int(r.get('bitrate') or 0),r.get('lastchecktime_iso8601') or r.get('lastchecktime',''))
                if x:rows.append(x)
            except (ValueError,TypeError):continue
    return rows,dict(source='Radio Browser',status='ok' if not failures else ('partial' if failures<len(LANGS) else 'unavailable'),queries=len(LANGS)-failures,total=len(rows))
def iprd():
    try:
        data=get(IPRD); rows=[]
        for r in data.get('stations',[]):
            if not language(r.get('language')):continue
            for stream in r.get('streams',[])[:5]:
                x=make('IPRD',r.get('name'),stream.get('url'),r.get('country'),r.get('language'),strings(r.get('genres'))+' '+strings(r.get('tags')),r.get('logo'),r.get('website'),status=-1,codec=stream.get('format',''),checked=r.get('lastChecked',''))
                if x:rows.append(x)
        return rows,dict(source='IPRD',status='ok',total=len(rows))
    except Exception:return [],dict(source='IPRD',status='unavailable',total=0)
def curated_directory(source,url,catalog):
    try:
        rq=urllib.request.Request(url,headers={'User-Agent':'KurdishRadioCatalog/1.0 (metadata-only)','Accept':'text/html'})
        with urllib.request.urlopen(rq,timeout=20) as res:
            raw=res.read(2_000_001)
        if len(raw)>2_000_000:raise ValueError('response too large')
        raw=raw.decode('utf-8','replace')
        match=re.search(r'"stations"\s*:\s*(\[)',raw)
        if not match:raise ValueError('station list missing')
        data=json.JSONDecoder().raw_decode(raw[match.start(1):])[0]
        rows=[]
        for r in data[:300]:
            name=str(r.get('name','')); u=r.get('url') or r.get('stream_raw') or r.get('stream')
            if not name or not safe(u):continue
            hits=[s for s in catalog if key(u) and key(u) in {key(v) for v in [s.get('url','')]+s.get('alternates',[])}]
            if not hits:
                hits=[s for s in catalog if norm(s.get('name'))==norm(name) and str(s.get('website','')).rstrip('/') in (str(r.get('page','')).rstrip('/'),str(r.get('permalink','')).rstrip('/')) and s.get('website')]
            if len(hits)!=1:continue
            old=hits[0]; lang=old.get('language') or 'Kürtçe'
            x=make(source,name,u,old.get('country'),lang,strings(r.get('category'))+' '+strings(r.get('genre')),r.get('logo'),r.get('page') or r.get('permalink'),status=-1)
            if x:rows.append(x)
        return rows,dict(source=source,status='ok',total=len(data),matched=len(rows))
    except Exception:return [],dict(source=source,status='unavailable',total=0)
def audit(catalog,rows,source_status):
    # Exact stream identity (including an existing alternate) takes priority.
    owners={}; ids={}; names={}
    for s in catalog:
        for u in [s.get('url','')]+s.get('alternates',[]):
            if key(u):owners.setdefault(key(u),[]).append(s)
        if s.get('directoryId'):ids.setdefault(s['directoryId'],[]).append(s)
        names.setdefault((norm(s.get('name')),s.get('country')),[]).append(s)
    health={}; candidates={}; collisions=0
    for r in rows:
        k=key(r['url'])
        exact=owners.get(k,[])
        stable=ids.get(r.get('directoryId'),[]) if r.get('directoryId') else []
        byname=names.get((norm(r['name']),r['country']),[])
        hits={s['id']:s for s in exact+stable+byname}
        if len(hits)>1:collisions+=1;continue
        if hits:
            s=next(iter(hits.values())); h=health.setdefault(s['id'],{'id':s['id'],'name':s['name'],'url':s['url'],'observations':[],'alternateSuggestions':[],'safeAlternates':[]})
            obs={'source':r['source'],'reported':r['checkOk'],'checked':r['checkTime'],'sameStream':bool(exact)}
            if obs not in h['observations']:h['observations'].append(obs)
            # Same name is not enough to automatically repair an endpoint.
            if not exact and r['url'] not in h['alternateSuggestions'] and (stable or byname):
                h['alternateSuggestions'].append(r['url'])
            # Auto use only independently strong identity: same stable directory UUID,
            # exact name+country, identical official website host, recent positive directory status.
            if not exact and stable and byname and r['checkOk']==1 and r.get('website') and s.get('website'):
                try:
                    a=urllib.parse.urlsplit(r['website']).hostname; b=urllib.parse.urlsplit(s['website']).hostname
                    timestamp=datetime.datetime.fromisoformat(r['checkTime'].replace('Z','+00:00'))
                    recent=0<=(datetime.datetime.now(datetime.timezone.utc)-timestamp).total_seconds()<=7*86400
                    if a==b and recent and r['url'] not in h['safeAlternates'] and not urllib.parse.urlsplit(r['url']).query:
                        h['safeAlternates'].append(r['url'])
                except (ValueError,TypeError):pass
            continue
        if not re.search(r'folk|music|müzik|turku|türkü|govend|dengbej|dengbêj|pop|rock|song|arabesk|kilam|stran',r['tags']+' '+r['name'],re.I):continue
        c=candidates.setdefault(k,{**r,'sources':[]})
        if r['source'] not in c['sources']:c['sources'].append(r['source'])
        if r['checkOk']==1:c['checkOk']=1
        if r['logo'] and not c['logo']:c['logo']=r['logo']
    grouped={}; 
    for c in candidates.values():
        nk=(norm(c['name']),c['country'])
        if nk in grouped:
            p=grouped[nk]
            if c['url']!=p['url'] and c['url'] not in p['alternates']:p['alternates'].append(c['url'])
            p['sources']=list(dict.fromkeys(p['sources']+c['sources']))
        else:grouped[nk]=c
    return dict(schema=1,generatedAt=now(),catalogCount=len(catalog),sources=source_status,matched=len(health),collisions=collisions,health=list(health.values())[:1000],candidates=list(grouped.values())[:250],curatedSources=dict(Counter(s.get('source','Diğer') for s in catalog)))
def main():
    try:
        j=get(FIRE,2_000_000); catalog=json.loads(j['fields']['payload']['stringValue'])['stations']
        if not catalog:raise ValueError('empty catalog')
    except Exception as e:
        print('Catalog unavailable; keep previous report:',type(e).__name__);return
    a,sa=rb(); b,sb=iprd(); c,sc=curated_directory('DENG','https://radyodeng.com/en/',catalog); d,sd=curated_directory('Kurtceradyo.com','https://www.kurtceradyo.com/',catalog); report=audit(catalog,a+b+c+d,[sa,sb,sc,sd])
    if all(s['status']=='unavailable' for s in report['sources']):
        print('Both directories unavailable; keep previous meaningful report if present.')
        old=ROOT/'autopilot.json'
        if old.exists():
            try:
                prev=json.loads(old.read_text())
                if prev.get('matched') or prev.get('candidates'):return
            except Exception:pass
    (ROOT/'autopilot.json').write_text(json.dumps(report,ensure_ascii=False,separators=(',',':')))
    print('Catalog',len(catalog),'matched',report['matched'],'candidates',len(report['candidates']),'sources',report['sources'])
if __name__=='__main__':main()

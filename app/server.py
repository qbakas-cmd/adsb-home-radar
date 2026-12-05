"""Experimental read-only ADS-B collector; no changes to upstream receiver."""
import json, os, re, sqlite3, threading, time
from datetime import datetime
from zoneinfo import ZoneInfo
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import urlopen
from urllib.parse import urlsplit, parse_qs
from contextlib import closing
DB=os.environ.get("RADAR_DB","/data/history.sqlite")
FEED=os.environ.get("RADAR_FEED","http://tar1090/data/aircraft.json")
TZ=ZoneInfo(os.environ.get("TZ","Europe/Warsaw"))
status={"last_success":None,"error":"Waiting for feed"}
def connect():
    db=sqlite3.connect(DB,timeout=10)
    db.row_factory=sqlite3.Row
    return db
def init():
    with closing(connect()) as db, db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("""CREATE TABLE IF NOT EXISTS daily (
        day TEXT NOT NULL, hex TEXT NOT NULL, first REAL NOT NULL, last REAL NOT NULL,
        callsign TEXT, max_alt_ft REAL, min_alt_ft REAL, max_speed_kt REAL,
        PRIMARY KEY(day,hex))""")
        db.execute("""CREATE TABLE IF NOT EXISTS positions (bucket INTEGER, hex TEXT, lat REAL, lon REAL, alt_ft REAL, speed_kt REAL, PRIMARY KEY(bucket,hex)) WITHOUT ROWID""")
        db.execute("CREATE INDEX IF NOT EXISTS positions_hex ON positions(hex,bucket)")
def number(v):
    return v if type(v) in (int,float) else None
def collect():
    while True:
        try:
            with urlopen(FEED,timeout=8) as response:
                data=json.load(response)
            now=time.time()
            day=datetime.fromtimestamp(now,TZ).date().isoformat()
            rows=[]
            positions=[]
            for a in data["aircraft"]:
                h=str(a.get("hex","")).lower()
                if not re.fullmatch("[0-9a-f]{6}",h): continue
                if number(a.get("seen")) is None or a["seen"]>60: continue
                alt=number(a.get("alt_baro"))
                lat,lon=number(a.get("lat")),number(a.get("lon"))
                age=number(a.get("seen_pos"))
                if lat is not None and lon is not None and -90<=lat<=90 and -180<=lon<=180 and age is not None and 0<=age<=30:
                    positions.append((int(now//30)*30,h,lat,lon,alt,number(a.get("gs"))))
                rows.append((day,h,now,now,str(a.get("flight","")).strip(),alt,alt,number(a.get("gs"))))
            with closing(connect()) as db, db:
                db.executemany("""INSERT INTO daily VALUES(?,?,?,?,?,?,?,?)
                ON CONFLICT(day,hex) DO UPDATE SET last=excluded.last,
                callsign=COALESCE(NULLIF(excluded.callsign,''),daily.callsign),
                max_alt_ft=CASE WHEN excluded.max_alt_ft IS NULL THEN daily.max_alt_ft ELSE max(COALESCE(daily.max_alt_ft,excluded.max_alt_ft),excluded.max_alt_ft) END,
                min_alt_ft=CASE WHEN excluded.min_alt_ft IS NULL THEN daily.min_alt_ft ELSE min(COALESCE(daily.min_alt_ft,excluded.min_alt_ft),excluded.min_alt_ft) END,
                max_speed_kt=CASE WHEN excluded.max_speed_kt IS NULL THEN daily.max_speed_kt ELSE max(COALESCE(daily.max_speed_kt,excluded.max_speed_kt),excluded.max_speed_kt) END""",rows)
                db.executemany("INSERT OR IGNORE INTO positions VALUES(?,?,?,?,?,?)",positions)
                db.execute("DELETE FROM positions WHERE bucket < ?",(int(now)-30*86400,))
            status.update(last_success=now,error=None)
        except Exception as e:
            status.update(error=type(e).__name__)
        time.sleep(10)
HTML="<!doctype html><html lang=\"pl\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>ADS-B Home Radar</title><style>*{box-sizing:border-box}body{margin:0;background:#07141e;color:#d9eef4;font:15px system-ui}aside{position:fixed;width:210px;height:100vh;background:#0b202c;padding:22px;border-right:1px solid #284956}main{margin-left:210px;padding:24px}button,input{font:inherit;color:inherit;background:#153442;border:1px solid #315461;border-radius:8px;padding:12px}button{cursor:pointer}nav button{display:block;width:100%;text-align:left;margin:8px 0}button.active{background:#17616a}h1,h2,strong{color:#65dfdc}small{color:#9ab8c5}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px}section,.tile{background:#102632;border:1px solid #284956;border-radius:12px;padding:18px;margin:12px 0}.value{font-size:32px;color:#65dfdc}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:9px;border-bottom:1px solid #284956}.scroll{overflow:auto}.bar{height:12px;background:#48b9b9;border-radius:4px}svg{width:100%;max-height:65vh;background:#081923;border-radius:10px}#status{color:#65dfdc}@media(max-width:700px){aside{position:static;width:auto;height:auto;padding:12px}nav{display:flex;overflow:auto;gap:6px}nav button{width:auto;white-space:nowrap}main{margin:0;padding:12px}}</style><aside><strong>◉ ADS-B HOME RADAR</strong><p><small>QBAKAS · ALPHA 0.4</small></p><nav id=\"nav\"></nav><p id=\"status\">Łączenie…</p></aside><main><h1 id=\"heading\"></h1><div id=\"view\"></div></main><script>\nconst $=id=>document.getElementById(id),tabs=['Dashboard','Rekordy','PlaneSpotter','Heatmap','Flight Replay','Diagnostyka'];let tab=tabs[0],selected='',data={},busy=false,epoch=0;\nfunction node(tag,txt,parent){let e=document.createElement(tag);if(txt!=null)e.textContent=txt;if(parent)parent.append(e);return e}\nasync function get(path){let r=await fetch(path,{cache:'no-store'});if(!r.ok)throw Error(r.status);return r.json()}\nfunction section(title){let e=node('section',null,$('view'));node('h2',title,e);return e}\nfunction tile(parent,label,value,sub){let e=node('div',null,parent);e.className='tile';node('small',label,e);node('div',value,e).className='value';node('small',sub,e)}\nfunction metric(v,f,u){return v==null?'—':Math.round(v*f).toLocaleString('pl-PL')+' '+u}\nfunction table(parent,heads,rows,click){let wrap=node('div',null,parent);wrap.className='scroll';let t=node('table',null,wrap),tr=node('tr',null,node('thead',null,t));heads.forEach(h=>node('th',h,tr));let b=node('tbody',null,t);rows.forEach(r=>{let tr=node('tr',null,b);r.forEach((v,i)=>{let td=node('td',null,tr);if(i===0&&click){let btn=node('button',v,td);btn.onclick=()=>click(r)}else td.textContent=v})})}\nfunction openTrack(h){selected=h;switchTab('Flight Replay')}\nfunction chart(points,heat,parent){if(!points.length){node('p','Brak zapisanych pozycji w tym okresie.',parent);return}let ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 800 440');parent.append(svg);let xs=points.map(p=>p.lon),ys=points.map(p=>p.lat),lo=Math.min(...xs)-.05,hi=Math.max(...xs)+.05,bot=Math.min(...ys)-.05,top=Math.max(...ys)+.05;let x=p=>30+740*(p.lon-lo)/(hi-lo),y=p=>410-380*(p.lat-bot)/(top-bot);function shape(tag,attrs){let e=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,v));svg.append(e);return e}for(let i=0;i<=5;i++){shape('line',{x1:30+i*148,y1:30,x2:30+i*148,y2:410,stroke:'#24434e'});shape('line',{x1:30,y1:30+i*76,x2:770,y2:30+i*76,stroke:'#24434e'})}let max=Math.max(1,...points.map(p=>p.samples||1));if(!heat)for(let i=1;i<points.length;i++){if(points[i].bucket-points[i-1].bucket<=90)shape('line',{x1:x(points[i-1]),y1:y(points[i-1]),x2:x(points[i]),y2:y(points[i]),stroke:'#65dfdc','stroke-width':2})}points.forEach(p=>{let e=shape('circle',{cx:x(p),cy:y(p),r:heat?4+14*Math.sqrt(p.samples/max):3,fill:heat?'#f4b65b':'#65dfdc',opacity:heat?.55:.85});let title=document.createElementNS(ns,'title');title.textContent=p.lat+', '+p.lon+(heat?' · '+p.samples+' próbek':' · '+new Date(p.bucket*1000).toLocaleString('pl-PL'));e.append(title)});node('small','Wykres współrzędnych bez podkładu mapowego; zakres ostatnich 24 godzin.',parent)}\nfunction render(){let v=$('view');v.replaceChildren();$('heading').textContent=tab;let d=data.days||[],r=data.records||{},c=data.collection||[];if(tab==='Dashboard'){let g=node('div',null,v);g.className='grid';tile(g,'Ostatni dzień',d[0]?.aircraft??0,d[0]?.day||'—');tile(g,'Najwyższy przelot',metric(r.highest?.[0]?.max_alt_ft,.3048,'m'),r.highest?.[0]?.callsign||'');tile(g,'Najszybszy przelot',metric(r.fastest?.[0]?.max_speed_kt,1.852,'km/h'),r.fastest?.[0]?.callsign||'');let e=section('Aktywność dzienna'),max=Math.max(1,...d.map(x=>x.aircraft));d.slice(0,14).forEach(x=>{node('p',x.day+' · '+x.aircraft,e);let b=node('div',null,e);b.className='bar';b.style.width=100*x.aircraft/max+'%'})}else if(tab==='Rekordy'){for(let [k,label,field,f,u] of [['highest','Najwyższe','max_alt_ft',.3048,'m'],['lowest','Najniższe','min_alt_ft',.3048,'m'],['fastest','Najszybsze','max_speed_kt',1.852,'km/h']])table(section(label),['ICAO','Callsign','Data','Wynik'],(r[k]||[]).map(p=>[p.hex,p.callsign||'—',p.day,metric(p[field],f,u)]),a=>openTrack(a[0]))}else if(tab==='PlaneSpotter'){let e=section('Kolekcja · do 1000 ostatnich maszyn'),input=node('input',null,e);input.placeholder='Szukaj ICAO';let out=node('div',null,e);function draw(){out.replaceChildren();table(out,['ICAO','Dni','Ostatnio','Max wysokość'],c.filter(p=>p.hex.includes(input.value.toLowerCase())).map(p=>[p.hex,p.days,new Date(p.last*1000).toLocaleString('pl-PL'),metric(p.max_alt_ft,.3048,'m')]),a=>openTrack(a[0]))}input.oninput=draw;draw()}else if(tab==='Heatmap'){chart(data.heat||[],true,section('Natężenie próbek pozycji'))}else if(tab==='Flight Replay'){let e=section('Zapisana trajektoria'),input=node('input',null,e);input.placeholder='ICAO, np. 490d0b';input.value=selected;let b=node('button','Pokaż trasę',e),out=node('div',null,e);async function load(){selected=input.value.trim().toLowerCase();out.replaceChildren();if(!/^[0-9a-f]{6}$/.test(selected)){node('p','Wpisz sześć znaków ICAO.',out);return}try{chart(await get('/api/track?hex='+selected),false,out)}catch(err){node('p','Błąd odczytu trasy.',out)}}b.onclick=load;if(selected)load()}else{let e=section('Kolektor');node('p',data.health?.error||'Brak zgłoszonych błędów',e);node('p','Ostatni zapis: '+(data.health?.last_success?new Date(data.health.last_success*1000).toLocaleString('pl-PL'):'—'),e);node('p','Próbkowanie pozycji: 30 s · retencja: 30 dni',e)}}\nasync function refresh(){if(busy)return;busy=true;let token=epoch;try{let h=await get('/health');data.health=h;$('status').textContent=h.error?'Błąd kolektora':'● Kolektor online';let t=tab;if(t==='Dashboard'||t==='Rekordy'){[data.days,data.records]=await Promise.all([get('/api/days'),get('/api/records')])}else if(t==='PlaneSpotter')data.collection=await get('/api/collection');else if(t==='Heatmap')data.heat=await get('/api/heatmap');if(token===epoch&&(!['PlaneSpotter','Flight Replay'].includes(tab)||!$('view').children.length))render()}catch(e){$('status').textContent='Błąd API'}finally{busy=false;if(token!==epoch)refresh()}}\nfunction switchTab(t){tab=t;epoch++;$('view').replaceChildren();$('heading').textContent=t;Array.from($('nav').children).forEach(b=>b.classList.toggle('active',b.textContent===t));refresh()}tabs.forEach(t=>{let b=node('button',t,$('nav'));b.onclick=()=>switchTab(t)});switchTab(tab);setInterval(refresh,15000);\n</script></html>"
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url=urlsplit(self.path)
        path=url.path
        if path=="/":
            body=HTML.encode("utf-8")
            self.send_response(200);self.send_header("Content-Type","text/html; charset=utf-8");self.end_headers();self.wfile.write(body);return
        if path=="/health":
            result=dict(status)
        elif path=="/api/days":
            with closing(connect()) as db, db:
                result=[dict(r) for r in db.execute("SELECT day,count(*) AS aircraft FROM daily GROUP BY day ORDER BY day DESC LIMIT 90")]
        elif path=="/api/aircraft":
            with closing(connect()) as db, db:
                result=[dict(r) for r in db.execute("SELECT * FROM daily ORDER BY last DESC LIMIT 100")]
        elif path=="/api/records":
            with closing(connect()) as db:
                result={key:[dict(r) for r in db.execute("SELECT * FROM daily WHERE "+col+" IS NOT NULL ORDER BY "+col+" "+order+" LIMIT 10")] for key,col,order in [("highest","max_alt_ft","DESC"),("lowest","min_alt_ft","ASC"),("fastest","max_speed_kt","DESC")]}
        elif path=="/api/collection":
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("SELECT hex,min(first) AS first,max(last) AS last,count(*) AS days,max(max_alt_ft) AS max_alt_ft,max(max_speed_kt) AS max_speed_kt FROM daily GROUP BY hex ORDER BY last DESC LIMIT 1000")]
        elif path=="/api/track":
            h=parse_qs(url.query).get("hex",[""])[0].lower()
            if not re.fullmatch("[0-9a-f]{6}",h):
                self.send_error(400);return
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("SELECT * FROM positions WHERE hex=? AND bucket>=? ORDER BY bucket LIMIT 2880",(h,int(time.time())-86400))]
        elif path=="/api/heatmap":
            with closing(connect()) as db:
                result=[dict(r) for r in db.execute("SELECT round(lat,1) AS lat,round(lon,1) AS lon,count(*) AS samples FROM positions WHERE bucket>=? GROUP BY 1,2 ORDER BY samples DESC LIMIT 5000",(int(time.time())-86400,))]
        else:
            self.send_error(404);return
        body=json.dumps(result).encode()
        self.send_response(200);self.send_header("Content-Type","application/json");self.send_header("Cache-Control","no-store");self.end_headers();self.wfile.write(body)
if __name__=="__main__":
    init()
    threading.Thread(target=collect,daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0",8090),Handler).serve_forever()

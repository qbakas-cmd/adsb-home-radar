import {el,section,button,link,control,select,get,date,value,chart,state} from "./ui.js";
import {svg,map,reception,planePath,destination} from "./plots.js";
import {airframe,airlineBadge,identify} from "./airframes.js";
import {europe} from "./command-geography.js";

const summary=(root,text)=>el(root,"p",text,"muted");
const error=root=>summary(root,"Dane niedostępne. Spróbuj ponownie.");
const ago=(days)=>new Date(Date.now()-days*86400000).toISOString().slice(0,10);
const sectors=["Poniżej 3 km","3–6 km","6–9 km","Od 9 km"];

function plotBars(parent,rows,title){
    const plot=chart(parent,"0 0 640 192",title,"chart");
    const high=Math.max(1,...rows.map(row=>row.total));
    for(let i=0;i<5;i++){
        const y=151-i*31;
        svg(plot,"line",{x1:38,y1:y,x2:632,y2:y,stroke:"var(--line)"});
        svg(plot,"text",{x:5,y:y+4,fill:"var(--muted)","font-size":10},Math.round(high*i/4));
    }
    const step=590/rows.length;
    rows.forEach((row,i)=>{
        const h=row.total*124/high,x=40+i*step;
        const bar=svg(plot,"rect",{x,y:151-h,width:Math.max(3,step-4),height:h,rx:2,fill:i===rows.length-1?"#ffcd79":"var(--accent)"});
        svg(bar,"title",{},row.label+" · "+row.total);
        if(i%Math.ceil(rows.length/8)===0)svg(plot,"text",{x,y:171,fill:"var(--muted)","font-size":10},row.label.length===10?row.label.slice(5):row.label);
    });
}
function ranking(root,title,rows,operators=false){
    const panel=section(root,title);
    const largest=Math.max(1,...rows.map(row=>row.total));
    const list=el(panel,"ol",undefined,"cc-rank-list");
    for(const [index,row] of rows.entries()){
        const item=el(list,"li",undefined,"cc-rank-row");
        item.style.setProperty("--share",Math.round(row.total/largest*90)+"%");
        el(item,"small",String(index+1));
        if(operators)airlineBadge(item,identify({airline:row.label,hex:""}));
        else el(item,"strong",row.label);
        el(item,"strong",String(row.total));
    }
    if(!rows.length)summary(panel,"Brak rozpoznanych danych.");
}
export function dashboard(root,signal){
    const filter=el(root,"div",undefined,"controls panel visual-filters");
    const body=el(root,"div",undefined,"flow");
    let ticket=0;
    async function load(days){
        const id=++ticket;
        try{
            const data=await get("/api/intelligence?days="+days,signal);
            if(signal.aborted||id!==ticket)return;
            body.replaceChildren();
            const numbers=el(body,"div",undefined,"statgrid");
            for(const [name,value] of [["Unikalne egzemplarze",data.aircraft],
                ["Unikalne egzemplarze · poprzedni okres",data.previous]]){
                const tile=el(numbers,"article",undefined,"panel stat");summary(tile,name);el(tile,"b",value.toLocaleString("pl-PL"));
            }
            const grid=el(body,"div",undefined,"dashboard-split");
            plotBars(section(grid,"Dni obserwacji"),data.days,"Samoloty dziennie");
            plotBars(section(grid,"Godzina pierwszego zapisu · czas stacji"),data.hours,"Pierwsze zapisy w poszczególnych godzinach");
            ranking(grid,"Przewoźnicy · unikalne egzemplarze",data.operators,true);
            ranking(grid,"Modele · unikalne egzemplarze",data.models);
            plotBars(section(grid,"Dzienne maksima wysokości maszyn"),data.elevations,"Przedziały wysokości");
            ranking(grid,"Kierunek pierwszej pozycji",data.headings);
            const newOnes=section(grid,"Nowe egzemplarze");
            for(const row of data.recent)button(newOnes,[row.registration||row.hex.toUpperCase(),row.model,date(row.first)].filter(Boolean).join(" · "),()=>{
                state.catalogHex=row.hex;location.hash="spot";
            },"plain-link");
            const highlights=section(grid,"Interesujące wykrycia od otwarcia aplikacji");
            for(const alert of state.alerts.slice(0,8))summary(highlights,new Date(alert.now).toLocaleTimeString("pl-PL")+" · "+alert.label);
            if(!state.alerts.length)summary(highlights,"Brak alertów od otwarcia aplikacji.");
        }catch{if(!signal.aborted&&id===ticket){body.replaceChildren();error(body);}}
    }
    select(filter,"Okres",[[1,"Dzień"],[7,"Tydzień"],[30,"30 dni"]],7,load);
    void load(7);
}

function geo(root,points){
    const {x,y}=map(root,points);
    if(!points.length)return {x,y};
    const lat=points.map(p=>p.lat),lon=points.map(p=>p.lon);
    const a=Math.min(...lat)-.1,b=Math.max(...lat)+.1,c=Math.min(...lon)-.1,d=Math.max(...lon)+.1;
    const defs=svg(root,"defs"),clip=svg(defs,"clipPath",{id:"historical-map-clip"});
    svg(clip,"rect",{width:840,height:440});
    const group=svg(root,"g",{"clip-path":"url(#historical-map-clip)","pointer-events":"none"});
    for(const name of ["borders","rivers","lakes"]){
        let path="";
        for(const [left,bottom,right,top,line] of europe[name]){
            if(right<c||left>d||top<a||bottom>b)continue;
            path+=line.map(([lng,latitude],i)=>(i?"L":"M")+x({lon:lng,lat:latitude}).toFixed(1)+" "+y({lon:lng,lat:latitude}).toFixed(1)).join("");
        }
        if(path)svg(group,"path",{d:path,fill:"none",stroke:name==="borders"?"#388ba1":"#256080","stroke-width":.7});
    }
    return {x,y};
}

function samplesGraph(root,points,field,title,unit,factor){
    const drawing=chart(root,"0 0 420 105",title,"replay-series");
    const start=points[0].bucket,end=points.at(-1).bucket;
    const max=Math.max(1,...points.map(p=>p[field]??0));
    const x=t=>26+382*(t-start)/Math.max(1,end-start);
    for(let i=0;i<3;i++){
        svg(drawing,"line",{x1:26,y1:84-i*31,x2:410,y2:84-i*31,stroke:"var(--line)"});
        svg(drawing,"text",{x:1,y:84-i*31,fill:"var(--muted)","font-size":9},Math.round(max*i/2*factor));
    }
    let path="",previous=null;
    for(const point of points){
        if(point[field]===null){previous=null;continue;}
        path+=(previous!==null&&point.bucket-previous<=90?"L":"M")+x(point.bucket)+" "+(84-62*point[field]/max);
        previous=point.bucket;
    }
    svg(drawing,"path",{d:path,stroke:"var(--accent)",fill:"none","stroke-width":1.8});
    svg(drawing,"text",{x:29,y:101,fill:"var(--muted)","font-size":10},title+" ("+unit+")");
    const cursor=svg(drawing,"line",{y1:16,y2:84,stroke:"#ffc76a"});
    return t=>{cursor.setAttribute("x1",x(t));cursor.setAttribute("x2",x(t));};
}

export function replay(root,signal){
    const toolbar=el(root,"div",undefined,"controls panel visual-filters");
    const body=el(root,"div",undefined,"flow");
    let mode="flight",selected=state.replay||"",serial=0,playing=0,speed=5;
    signal.addEventListener("abort",()=>clearInterval(playing),{once:true});
    const query=control(toolbar,"ICAO, rejestracja lub callsign",{type:"search",value:selected});
    const day=control(toolbar,"Data",{type:"date",value:"",min:ago(30),max:ago(0)});
    const end=control(toolbar,"Koniec ruchu · czas lokalny",{type:"datetime-local",value:""});
    const choices=el(toolbar,"div",undefined,"controls");
    select(toolbar,"Tryb",[["flight","Pojedynczy lot"],["traffic","Traffic Replay · 30 min"]],mode,v=>{
        mode=v;++serial;choices.replaceChildren();clearInterval(playing);body.replaceChildren();refreshMode();
    });
    function refreshMode(){
        day.parentElement.hidden=query.parentElement.hidden=mode==="traffic";
        end.parentElement.hidden=mode==="flight";
    }
    refreshMode();
    function viewport(points,multi,plane){
        body.replaceChildren();
        const header=section(body,multi?"Odtwarzanie ruchu":"Odtwarzanie przelotu");
        if(!points.length){summary(header,"Brak pozycji.");return;}
        const drawing=chart(header,"0 0 840 440","Geograficzna mapa historii","plot");
        const {x,y}=geo(drawing,points);
        const first=points[0].bucket,last=points.at(-1).bucket;
        const groups=Map.groupBy?Map.groupBy(points,r=>r.hex||selected):points.reduce((g,p)=>{
            const key=p.hex||selected;if(!g.has(key))g.set(key,[]);g.get(key).push(p);return g;
        },new Map());
        const layer=svg(drawing,"g");
        if(!multi){
            for(let i=1;i<points.length;i++){
                const [a,b]=[points[i-1],points[i]];
                if(b.bucket-a.bucket>90)continue;
                svg(layer,"line",{x1:x(a),y1:y(a),x2:x(b),y2:y(b),"stroke-width":2.4,
                    stroke:b.alt_ft===null?"#9bb2c0":"hsl("+Math.max(10,Math.min(290,b.alt_ft/160))+" 82% 63%)"});
            }
            summary(header,"Kolor trasy oznacza wysokość. Siatka i rzeczywiste granice Natural Earth.");
            if(plane)airframe(el(header,"div",undefined,"replay-photo"),plane,{lazy:true,signal});
        }
        const marks=svg(drawing,"g");
        const bar=el(header,"div",undefined,"controls");
        const input=control(bar,"Oś czasu",{type:"range",min:first,max:last,value:first,step:1});
        select(bar,"Tempo",[1,5,10,25,50].map(n=>[n,n+"×"]),speed,v=>speed=Number(v));
        const status=el(header,"output",undefined,"mono");
        const graphs=el(header,"div",undefined,"dashboard-split");
        const sync=multi?[]:[samplesGraph(graphs,points,"alt_ft","Wysokość","m",.3048),
            samplesGraph(graphs,points,"speed_kt","Prędkość","km/h",1.852)];
        function draw(){
            const time=Number(input.value);
            marks.replaceChildren();
            let text=date(time),visible=0;
            for(const rows of groups.values()){
                let low=0,high=rows.length;
                while(low<high){const mid=(low+high)>>1;if(rows[mid].bucket<=time)low=mid+1;else high=mid;}
                const a=rows[low-1],b=rows[low];
                if(!a||time-a.bucket>90||(!b&&time>a.bucket&&multi))continue;
                if(b&&b.bucket-a.bucket>90&&time>a.bucket){if(!multi)text+=" · przerwa w odbiorze";continue;}
                const t=b?(time-a.bucket)/(b.bucket-a.bucket):0;
                const px=x(a)+(b?x(b)-x(a):0)*t,py=y(a)+(b?y(b)-y(a):0)*t;
                const prior=rows[low-2], heading=b||prior;
                const angle=heading?Math.atan2(b?x(b)-x(a):x(a)-x(prior),b?y(a)-y(b):y(prior)-y(a))*180/Math.PI:0;
                svg(marks,"path",{d:planePath,fill:t?"#ffcb71":"var(--accent)",transform:"translate("+px+" "+py+") rotate("+angle+") scale(.72)"});
                if(!multi)text+=" · "+value(a.alt_ft,.3048,"m")+" · "+value(a.speed_kt,1.852,"km/h")+(t?" · pozycja interpolowana":" · próbka odbioru");
                visible++;
            }
            status.textContent=text+(multi?" · "+visible+" na mapie":"");
            sync.forEach(change=>change(time));
        }
        const play=button(bar,"Odtwórz",()=>{
            if(playing){pause();return;}
            if(input.value===input.max)input.value=input.min;
            let tick=performance.now(),time=Number(input.value);
            play.textContent="Pauza";
            playing=setInterval(()=>{const now=performance.now();time+=speed*(now-tick)/1000;tick=now;input.value=Math.floor(time);
                draw();if(input.value===input.max)pause();},150);
        },"primary");
        function pause(){clearInterval(playing);playing=0;play.textContent="Odtwórz";}
        input.oninput=()=>{pause();draw();};
        play.disabled=first===last;draw();
    }
    async function search(){
        const id=++serial;
        clearInterval(playing);playing=0;
        choices.replaceChildren();body.replaceChildren();
        try{
            if(mode==="traffic"){
                const epoch=end.value?Math.floor(new Date(end.value).getTime()/1000):Math.floor(Date.now()/1000);
                const result=await get("/api/traffic-replay?end="+epoch,signal);
                if(id!==serial)return;
                viewport(result.points,true);if(result.limited)summary(body,"Limit 16 000 pozycji. Dostępny jest najnowszy fragment okna.");
                return;
            }
            const items=await get("/api/replay-search?q="+encodeURIComponent(query.value),signal);
            if(serial!==id)return;
            if(!items.length){summary(body,"Brak rozpoznanych egzemplarzy.");return;}
            const find=select(choices,"Egzemplarz",items.map(row=>[row.hex,[row.registration,row.callsign,row.model,row.hex].filter(Boolean).join(" · ")]),
                items[0].hex,code=>void choose(items.find(row=>row.hex===code)));
            async function choose(plane){
                const job=++serial;selected=plane.hex;state.replay=selected;
                const args="hex="+selected+"&day="+encodeURIComponent(day.value);
                try{
                    const sessions=await get("/api/sessions?"+args,signal);
                    if(serial!==job)return;
                    while(choices.children.length>1)choices.lastChild.remove();
                    if(!sessions.length){body.replaceChildren();summary(body,"Brak zapisanych odcinków przelotu w tym okresie.");return;}
                    select(choices,"Odcinek lotu",sessions.map(s=>[s.start,date(s.start)+" · "+s.samples+" próbek"]),sessions[0].start,show);
                    async function show(start){
                        const request=++serial;clearInterval(playing);playing=0;
                        try{
                            const params=args+"&start="+start;
                            const data=await get("/api/sessions?"+params,signal);
                            if(request!==serial)return;
                            viewport(data,false,plane);
                            for(const fmt of ["kml","gpx"])link(body,"Eksport "+fmt.toUpperCase(),"/api/replay-export?"+params+"&format="+fmt);
                        }catch{if(!signal.aborted&&request===serial)error(body);}
                    }
                    void show(sessions[0].start);
                }catch{if(!signal.aborted&&job===serial)error(body);}
            }
            void choose(items.find(row=>row.hex===find.value));
        }catch{if(!signal.aborted&&id===serial)error(body);}
    }
    button(toolbar,"Wczytaj historię",search,"primary");
    query.onkeydown=e=>{if(e.key==="Enter")void search();};
    if(selected)void search();else summary(body,"Wyszukaj samolot lub wybierz Traffic Replay.");
}

export function antenna(root,signal){
    const toolbar=el(root,"div",undefined,"controls panel visual-filters");
    const body=el(root,"div",undefined,"dashboard-split");
    let current, band="all",measure="km",serial=0;
    let comparison;
    function draw(){
        body.replaceChildren();
        if(!current)return;
        const rows=current.cells.filter(row=>band==="all"||row.band===Number(band));
        const panel=section(body,"Profil kierunkowy");
        reception(chart(panel,"-226 -224 452 448","Zasięg według azymutu"),rows.map(row=>({...row,km:row[measure]})));
        summary(panel,(current.sampled?"Dane próbkowane. ":"")+"Pozycje historyczne względem aktualnej lokalizacji stacji.");
        const info=section(body,"Sektory z co najmniej 10 próbkami");
        const by=new Map();
        for(const row of rows)if(row.samples>=10){
            const existing=by.get(row.sector);
            if(!existing||existing[measure]<row[measure])by.set(row.sector,row);
        }
        const ordered=[...by.values()].sort((a,b)=>b[measure]-a[measure]);
        summary(info,"Liczba sektorów z danymi · "+new Set(rows.map(r=>r.sector)).size+" / 72");
        if(ordered.length)for(const [title,items] of [["Największe zasięgi obserwowane",ordered.slice(0,4)],
          ["Najmniejsze zasięgi obserwowane",ordered.slice(-4).reverse()]]){
            el(info,"h3",title);
            for(const row of items)summary(info,row.sector*5+"° · "+row[measure].toFixed(1)+" km · "+row.samples+" próbek");
        }
        summary(info,"Zasięgi odzwierciedlają odebrany ruch. Same w sobie nie mierzą skuteczności anteny.");
        if(current.peak)summary(info,"Najdalsza próbka w okresie · "+current.peak.km+" km · "+date(current.peak.bucket));
        if(by.size){
            const geography=section(body,"Zasięgi obserwowane na mapie");
            const positions=[...by.values()].map(row=>({...destination(state.site,row[measure],row.sector*5+2.5),row}));
            const graphic=chart(geography,"0 0 840 440","Geograficzne odcinki zasięgu od stacji","plot");
            const {x,y}=geo(graphic,[state.site,...positions]);
            for(const position of positions){
                const line=svg(graphic,"line",{x1:x(state.site),y1:y(state.site),x2:x(position),y2:y(position),
                    stroke:"var(--accent)","stroke-width":1.8,"stroke-opacity":.73});
                svg(line,"title",{},position.row.sector*5+"° · "+position.row[measure]+" km");
            }
            svg(graphic,"circle",{cx:x(state.site),cy:y(state.site),r:5,fill:"#ffd380"});
            summary(geography,"Kierunki odpowiadają próbkom z wybranych sektorów. Podkład Natural Earth.");
        }
        if(comparison){
            const compare=section(body,"Porównanie okresów");
            const prior=comparison.cells.filter(row=>band==="all"||row.band===Number(band));
            reception(chart(compare,"-226 -224 452 448","Zasięg w okresie porównawczym"),prior.map(row=>({...row,km:row[measure]})));
            summary(compare,"Okres porównawczy kończy się teraz. Zakresy czasu mogą się pokrywać.");
        }
    }
    async function load(days){
        const ticket=++serial;
        try{const data=await get("/api/antenna-history?days="+days,signal);if(ticket===serial&&!signal.aborted){current=data;draw();}}
        catch{if(ticket===serial&&!signal.aborted){body.replaceChildren();error(body);}}
    }
    select(toolbar,"Okres",[[1,"Dzień"],[7,"7 dni"],[30,"30 dni"]],7,load);
    select(toolbar,"Wysokość",[["all","Wszystkie"],...sectors.map((label,i)=>[i,label])],band,v=>{band=v;draw();});
    select(toolbar,"Miara",[["km","Maksimum"],["mean","Średnia"],["median","Mediana"]],measure,v=>{measure=v;draw();});
    let compareTicket=0;
    select(toolbar,"Porównaj z",[["","Bez porównania"],[1,"Dzień"],[7,"7 dni"],[30,"30 dni"]],"",async days=>{
        const request=++compareTicket;comparison=null;draw();
        if(!days)return;
        try{const data=await get("/api/antenna-history?days="+days,signal);if(request===compareTicket){comparison=data;draw();}}
        catch{if(!signal.aborted&&request===compareTicket)error(body);}
    });
    void load(7);
}


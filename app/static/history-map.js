import {el,button,link,control,select,get,state,date} from "./ui.js";
import {cities} from "./plots.js";

const tileSize=256, bounds=85.05112878;
const metersColor=[[0,[29,57,132]],[.12,[38,110,202]],[.35,[21,194,182]],[.58,[123,216,103]],[.77,[255,212,87]],[1,[255,91,99]]];
const periods=[["1h","1 h"],["6h","6 h"],["24h","24 h"],["7d","7 dni"],["30d","30 dni"]];
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const world=zoom=>tileSize*2**zoom;
function project(lat,lon,zoom){
    const size=world(zoom), sin=Math.sin(clamp(lat,-bounds,bounds)*Math.PI/180);
    return [(lon+180)/360*size,(.5-Math.log((1+sin)/(1-sin))/(4*Math.PI))*size];
}
function unproject(x,y,zoom){
    const size=world(zoom);
    return [Math.atan(Math.sinh(Math.PI*(1-2*y/size)))*180/Math.PI,x/size*360-180];
}
function wrapped(value, circumference){return ((value+circumference/2)%circumference+circumference)%circumference-circumference/2;}
function scaleColor(index,alpha){
    const t=clamp(index,0,1);
    let upper=1;while(metersColor[upper][0]<t)upper++;
    const [from,a]=metersColor[upper-1],[to,b]=metersColor[upper];
    const k=(t-from)/(to-from);
    return "rgba("+a.map((v,i)=>Math.round(v+(b[i]-v)*k)).join(",")+","+alpha+")";
}

export function heatmap(root,signal){
    const toolbar=el(root,"div",undefined,"controls panel visual-filters");
    let period="24h",mode="density",metric=2,intensity=1,opacity=.82,zoom=8,radius=1.35,band="all",category="all";
    let base=true, center=project(state.site.lat,state.site.lon,zoom);
    let model=null, request, frame=0, tileErrors=0;
    const time=select(toolbar,"Okres",periods,period,v=>{period=v;void load();});
    select(toolbar,"Warstwa",[["density","Gęstość"],["tracks","Trajektorie"]],mode,v=>{
        mode=v;metricPicker.disabled=v==="tracks";void load();
    });
    const metricPicker=select(toolbar,"Miara",[["2","Próbki pozycji"],["3","Unikalne samoloty"],["4","Przeloty widoczne w próbkach"]],"2",v=>{metric=Number(v);schedule();});
    select(toolbar,"Wysokość",[["all","Każda"],["low","Poniżej 3 km"],["middle","3–8 km"],["high","Od 8 km"]],band,v=>{band=v;void load();});
    select(toolbar,"Kategoria",[["all","Wszystkie"],["civil","Cywilne"],["military","Wojskowe"],["rescue","Ratunkowe"],["cargo","Cargo"],["helicopter","Śmigłowce"]],category,v=>{category=v;void load();});
    const range=(label,v,max,fn)=>{
        const input=control(toolbar,label,{type:"range",min:10,max,value:v});
        input.oninput=()=>{fn(Number(input.value)/100);schedule();};
    };
    range("Intensywność",100,200,v=>intensity=v);
    range("Krycie",82,100,v=>opacity=v);
    range("Promień wygładzenia",135,225,v=>radius=v);
    control(toolbar,"Podkład OSM",{type:"checkbox",value:true,action:v=>{base=v;tileErrors=0;schedule();}});
    const map=el(root,"div",undefined,"mapbox panel");
    map.tabIndex=0;
    map.setAttribute("aria-label","Mapa historii ADS-B. Użyj klawiszy strzałek, plusa lub minusa.");
    const fallback=el(map,"canvas",undefined,"map-fallback");
    const layer=el(map,"div",undefined,"map-tiles");
    const data=el(map,"canvas",undefined,"map-history");
    const tools=el(map,"div",undefined,"map-buttons");
    button(tools,"+",()=>changeZoom(1)).setAttribute("aria-label","Przybliż");
    button(tools,"−",()=>changeZoom(-1)).setAttribute("aria-label","Oddal");
    button(tools,"◎",()=>{zoom=8;center=project(state.site.lat,state.site.lon,zoom);schedule();}).setAttribute("aria-label","Wyśrodkuj na odbiorniku");
    const credit=el(map,"div",undefined,"map-attribution");
    link(credit,"© OpenStreetMap contributors","https://www.openstreetmap.org/copyright","");credit.firstChild.target="_blank";credit.firstChild.rel="noopener noreferrer";
    const attributionLink=link(credit,"Zgłoś błąd mapy","https://www.openstreetmap.org/fixthemap","");
    attributionLink.target="_blank";attributionLink.rel="noopener noreferrer";
    const scale=el(map,"div",undefined,"map-legend");
    const legendTitle=el(scale,"strong","Próbki pozycji");
    const bar=el(scale,"span",undefined,"density-gradient");
    bar.style.background="linear-gradient(90deg,"+metersColor.map(([p,rgb])=>"rgb("+rgb.join(",")+") "+p*100+"%").join(",")+")";
    const ticks=el(scale,"div",undefined,"map-ticks");
    const low=el(ticks,"span","1"), high=el(ticks,"span","—");
    const summary=el(root,"p",undefined,"map-summary muted");summary.setAttribute("aria-live","polite");
    const backdrop=el(root,"p",undefined,"muted map-backdrop-state");
    const tiles=new Map();
    const cache=new Map();
    function local(lat,lon,w,h){
        const [x,y]=project(lat,lon,zoom),size=world(zoom);
        return [w/2+wrapped(x-center[0],size),h/2+y-center[1]];
    }
    function changeZoom(delta,x=map.clientWidth/2,y=map.clientHeight/2){
        const target=clamp(zoom+delta,3,14);
        if(target===zoom)return;
        const factor=2**(target-zoom),offX=x-map.clientWidth/2,offY=y-map.clientHeight/2;
        center=[(center[0]+offX)*factor-offX,(center[1]+offY)*factor-offY];
        zoom=target;schedule();
    }
    function schedule(){
        if(!frame&&!signal.aborted)frame=requestAnimationFrame(()=>{frame=0;draw();});
    }
    function context(canvas,w,h){
        const ratio=Math.min(1.5,devicePixelRatio||1);
        const width=Math.round(w*ratio),height=Math.round(h*ratio);
        if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
        const ctx=canvas.getContext("2d");ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);
        return ctx;
    }
    function basemap(w,h){
        const fg=context(fallback,w,h);
        fg.fillStyle="#101e2b";fg.fillRect(0,0,w,h);
        const [a,b]=unproject(center[0]-w/2,center[1]+h/2,zoom);
        const [c,d]=unproject(center[0]+w/2,center[1]-h/2,zoom);
        const step=zoom>=10?.1:zoom>=7?.5:zoom>=5?2:10;
        fg.font="11px system-ui";fg.fillStyle="#8ca7ba";fg.strokeStyle="#2a4052";fg.lineWidth=1;
        for(let lon=Math.ceil(b/step)*step;lon<=d;lon+=step){
            const [x]=local(a,lon,w,h);fg.beginPath();fg.moveTo(x,0);fg.lineTo(x,h);fg.stroke();fg.fillText(lon.toFixed(1)+"°",x+5,16);
        }
        for(let lat=Math.ceil(a/step)*step;lat<=c;lat+=step){
            const [,y]=local(lat,b,w,h);fg.beginPath();fg.moveTo(0,y);fg.lineTo(w,y);fg.stroke();fg.fillText(lat.toFixed(1)+"°",6,y-5);
        }
        if(zoom>=6)for(const [name,lat,lon] of cities){
            const [x,y]=local(lat,lon,w,h);
            if(x<0||y<18||x>w||y>h)continue;
            fg.fillRect(x-1,y-1,3,3);fg.fillText(name,x+6,y-4);
        }
        credit.hidden=!base;
        const size=2**zoom, left=center[0]-w/2,top=center[1]-h/2;
        const visible=new Set();
        if(base)for(let y=Math.max(0,Math.floor(top/tileSize));y<Math.min(size,Math.ceil((top+h)/tileSize));y++){
            for(let x=Math.floor(left/tileSize);x<Math.ceil((left+w)/tileSize);x++){
                const key=zoom+"/"+x+"/"+y;
                visible.add(key);
                let image=tiles.get(key);
                if(!image){
                    image=el(layer,"img");image.alt="";image.draggable=false;image.decoding="async";
                    image.referrerPolicy="strict-origin-when-cross-origin";
                    image.onerror=()=>{image.style.opacity=0;tileErrors++;backdrop.textContent="Część kafli OSM jest niedostępna. Widoczna jest również siatka lokalna.";};
                    image.src="https://tile.openstreetmap.org/"+zoom+"/"+((x%size+size)%size)+"/"+y+".png";
                    tiles.set(key,image);
                }
                image.style.transform="translate("+Math.round(x*tileSize-left)+"px,"+Math.round(y*tileSize-top)+"px)";
            }
        }
        for(const [key,tile] of tiles)if(!visible.has(key)){tile.remove();tiles.delete(key);}
        if(!base)backdrop.textContent="Widoczna jest lokalna siatka geograficzna.";
        else if(!tileErrors)backdrop.textContent="";
    }
    function draw(){
        const w=map.clientWidth,h=map.clientHeight;
        if(!w||!h)return;
        basemap(w,h);
        const ctx=context(data,w,h);
        if(mode==="tracks"){
            scale.hidden=true;
            ctx.globalAlpha=opacity;ctx.lineWidth=clamp(1.35*intensity,.6,3);
            for(const [index,track] of (model?.tracks||[]).entries()){
                ctx.strokeStyle=["#42e4bd","#59a6ff","#e3b46b","#bda4ff"][index%4];
                ctx.beginPath();
                let previous;
                for(const [lat,lon] of track){
                    const [x,y]=local(lat,lon,w,h);
                    if(!previous||Math.abs(x-previous[0])>world(zoom)/2)ctx.moveTo(x,y);
                    else ctx.lineTo(x,y);
                    previous=[x,y];
                }
                ctx.stroke();
            }
        }else{
            scale.hidden=false;
            legendTitle.textContent=["Próbki","Unikalne maszyny","Przeloty widoczne w próbkach"][metric-2]+" w komórce";
            const cells=(model?.cells||[]).map((cell,index)=>[...cell,model.cell_sessions?.[index]??0]);
            const maximum=Math.max(1,...cells.map(p=>p[metric]));
            high.textContent=maximum.toLocaleString("pl-PL");
            for(const cell of [...cells].sort((a,b)=>a[metric]-b[metric])){
                const [lat,lon]=cell,[x,y]=local(lat,lon,w,h);
                const [east,north]=local(lat+.05,lon+.05,w,h);
                const rx=clamp(Math.abs(east-x)*radius,3,96),ry=clamp(Math.abs(north-y)*radius,3,96);
                if(x < -rx || y < -ry || x>w+rx || y>h+ry)continue;
                const t=Math.log1p(cell[metric])/Math.log1p(maximum);
                const normalized=clamp(t*intensity,0,1);
                const gradient=ctx.createRadialGradient(0,0,.06,0,0,1);
                gradient.addColorStop(0,scaleColor(normalized,opacity));
                gradient.addColorStop(.58,scaleColor(normalized*.96,opacity*.72));
                gradient.addColorStop(1,scaleColor(normalized,0));
                ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
                ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
            }
        }
        const [rx,ry]=local(state.site.lat,state.site.lon,w,h);
        ctx.globalAlpha=1;ctx.beginPath();ctx.arc(rx,ry,5,0,Math.PI*2);ctx.strokeStyle="#ecffff";ctx.lineWidth=2;ctx.stroke();
    }
    function pan(dx,dy){
        center[0]=(center[0]+dx+world(zoom))%world(zoom);
        center[1]=clamp(center[1]+dy,0,world(zoom));schedule();
    }
    map.onwheel=e=>{if(!e.ctrlKey)return;e.preventDefault();const p=map.getBoundingClientRect();changeZoom(e.deltaY<0?1:-1,e.clientX-p.left,e.clientY-p.top);};
    map.onkeydown=e=>{
        const moves={ArrowLeft:[-80,0],ArrowRight:[80,0],ArrowUp:[0,-80],ArrowDown:[0,80]};
        if(moves[e.key]){e.preventDefault();pan(...moves[e.key]);}
        else if(e.key==="+"||e.key==="-"){e.preventDefault();changeZoom(e.key==="+"?1:-1);}
    };
    let drag;
    map.onpointerdown=e=>{
        if(e.button!==0||e.target.closest("button,a"))return;
        drag=[e.pointerId,e.clientX,e.clientY];map.setPointerCapture(e.pointerId);map.classList.add("dragging");
    };
    map.onpointermove=e=>{
        if(!drag||drag[0]!==e.pointerId)return;
        pan(drag[1]-e.clientX,drag[2]-e.clientY);drag=[e.pointerId,e.clientX,e.clientY];
    };
    map.onlostpointercapture=()=>{drag=null;map.classList.remove("dragging");};
    const observer=new ResizeObserver(schedule);observer.observe(map);
    signal.addEventListener("abort",()=>{observer.disconnect();cancelAnimationFrame(frame);request?.abort();},{once:true});
    async function load(){
        request?.abort();request=new AbortController();
        const active=request.signal;
        const current=AbortSignal.any([signal,active,AbortSignal.timeout(12000)]);
        const key=new URLSearchParams({period,mode,band,category}).toString();
        summary.textContent="Odczyt historii…";
        model=null;schedule();
        try{
            let entry=cache.get(key);
            if(!entry||Date.now()-entry.at>60000){
                const result=await get("/api/visual-map?"+key,current);
                entry={at:Date.now(),result};
                if(cache.size>=4)cache.delete(cache.keys().next().value);
                cache.set(key,entry);
            }
            current.throwIfAborted();model=entry.result;
            const elapsed=model.earliest?(Date.now()/1000-model.earliest):0;
            const gaps={"1h":3600,"6h":21600,"24h":86400,"7d":604800,"30d":2592000};
            Array.from(time.options).forEach(item=>{
                const label=periods.find(([k])=>k===item.value)[1];
                item.textContent=label+(elapsed>0&&elapsed<gaps[item.value]?" · krótsza historia":"");
            });
            const limits=[model.sampled?"próbkowane dane":null,model.limited?"ograniczona liczba warstw":null];
            summary.textContent=model.samples.toLocaleString("pl-PL")+" próbek · "+model.aircraft.toLocaleString("pl-PL")+
                " unikalnych samolotów"+(mode==="tracks"?" · "+model.tracks.length+" odcinków tras":" · komórka 0,1°")+
                (model.earliest?" · zapis od "+date(model.earliest):" · brak zapisanych pozycji")+
                (limits.filter(Boolean).length?" · "+limits.filter(Boolean).join(" · "):"");
            schedule();
        }catch(error){if(!active.aborted&&!signal.aborted)summary.textContent="Nie udało się odczytać warstwy. Zmień tryb lub okres i spróbuj ponownie.";}
    }
    void load();
}

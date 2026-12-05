import {el,button,section,link,table,control,select,value,date,get,post,chart,state,settings,set,applyTheme,metadata,favorite} from "./ui.js";
import {scope,targets,geometry,altitude,color,svg,map,reception,sky,planePath,approach} from "./plots.js";
import {voices,preview,demo,reconcileQuiet} from "./audio-alerts.js";
const hexPattern=/^[0-9a-f]{6}$/;
const time=new Intl.DateTimeFormat("pl-PL",{timeStyle:"medium"});
const deploymentNote="Dane lokalne · tar1090";
const callsign=p=>p.flight||p.callsign||p.hex.toUpperCase();
const speed=p=>value(p.gs,1.852,"km/h");
const height=p=>p.alt_baro==="ground"?"Na ziemi":value(altitude(p),1,"m");
const distance=p=>geometry(state.site,p).km.toFixed(1)+" km";
const toReplay=h=>{state.replay=h;location.hash="replay";};
const small=(root,text)=>el(root,"p",text,"muted");
const fail=(root,text="Nie udało się odczytać danych.")=>el(root,"p",text,"error");

function favoriteButton(root,hex){
    if(!hex)return;
    const b=button(root,state.favorites.has(hex)?"★ Ulubiony":"☆ Do ulubionych",async()=>{
        b.disabled=true;
        try{
            const enabled=await favorite(hex);
            b.textContent=enabled?"★ Ulubiony":"☆ Do ulubionych";
            b.setAttribute("aria-pressed",enabled);
        }catch{b.textContent="Spróbuj ponownie";}finally{b.disabled=false;}
    });
    b.setAttribute("aria-pressed",state.favorites.has(hex));
}
function detail(root,p,code= p.hex){
    el(root,"h2",callsign(p));
    small(root,[code.toUpperCase(),p.t,p.r].filter(Boolean).join(" · "));
    small(root,[height(p),speed(p),distance(p)].join("  /  "));
    const model=el(root,"small",p.desc||"");
    const cached=state.metadata.get(code);
    if(cached?.model)model.textContent=cached.model;
    else if(!cached)metadata(code,AbortSignal.timeout(3500)).then(m=>{
        if(model.isConnected)model.textContent=[m.registration,m.model].filter(Boolean).join(" · ");
    }).catch(()=>{});
    const actions=el(root,"div",undefined,"controls");
    favoriteButton(actions,code);
    button(actions,"Odtwórz",()=>toReplay(code));
    button(actions,"Karta",()=>{state.catalogHex=code;location.hash="spot";});
}
export function radar(root){
    const layout=el(root,"div",undefined,"radar-layout");
    const stage=el(layout,"section",undefined,"panel stage");
    const top=el(stage,"div",undefined,"panel-head");
    el(top,"h2","Sytuacja powietrzna");
    const controls=el(top,"div",undefined,"controls");
    select(controls,"Skala",[[20,"20 km"],[50,"50 km"],[100,"100 km"],[200,"200 km"],[400,"400 km"]],
        settings.range,n=>{set("range",Number(n));drawScope();update();});
    const plot=chart(stage,"-282 -278 564 556","Radar, północ i odległość samolotów","scope-svg");
    const demoMark=button(controls,"DEMO · Zakończ",()=>state.stopDemo?.());demoMark.hidden=true;
    const footer=el(stage,"div",undefined,"scope-foot");
    for(const [name,tint] of [["Cywilne","var(--accent)"],["Nisko / ziemia","var(--warning)"],
        ["Wojskowe","#c3a5fa"],["Śmigłowce","#a0dda6"],["Cargo","#80b5ff"],["Alarm","var(--danger)"]]){
        const token=el(footer,"span");el(token,"i",undefined,"legend-dot").style.background=tint;token.append(name);
    }
    const traffic=el(layout,"section",undefined,"panel tracks");
    const title=el(el(traffic,"div",undefined,"panel-head"),"h2","Ruch w zasięgu");
    const list=el(traffic,"div",undefined,"track-list");
    const card=el(traffic,"div",undefined,"detail flow");
    let display;
    const drawScope=()=>display=scope(plot,state.site,settings.range,settings.rotation,settings.cities);
    function choose(hex) {state.selected=hex;update();}
    function update(){
        demoMark.hidden=!state.demoPlane;
        const visible=(state.demoPlane?[...state.aircraft,state.demoPlane]:state.aircraft).map(p=>({p,km:geometry(state.site,p).km}))
            .filter(x=>x.km<=settings.range).sort((a,b)=>a.km-b.km);
        const shown=visible.slice(0,200).map(({p})=>p);
        targets(display,shown,state.demoPlane?new Map([...state.trails,[state.demoPlane.hex,state.demoTrail]]):state.trails,state.selected,settings.rotation,settings.range,choose);
        title.textContent="Ruch w zasięgu · "+visible.length;
        const scroll=list.scrollTop, focus=document.activeElement?.dataset?.track;
        list.replaceChildren();
        const buttons=new Map();
        for(const plane of shown){
            const b=button(list,undefined,()=>choose(plane.hex),"track");
            b.dataset.track=plane.hex;buttons.set(plane.hex,b);
            b.setAttribute("aria-pressed",plane.hex===state.selected);
            const icon=svg(b,"svg",{viewBox:"-12 -12 24 24",class:"icon","aria-hidden":true});
            svg(icon,"path",{d:planePath,fill:color(plane),transform:"rotate(35)"});
            const main=el(b,"span");
            el(main,"strong",callsign(plane));el(main,"small",[plane.t,height(plane)].filter(Boolean).join(" · "));
            el(b,"small",distance(plane),"mono");
        }
        if(!shown.length)small(list,"Brak aktualnych pozycji w tej skali.");
        list.scrollTop=scroll;if(focus)buttons.get(focus)?.focus({preventScroll:true});
        const plane=shown.find(p=>p.hex===state.selected);
        if(!card.contains(document.activeElement)||card.dataset.hex!==state.selected){
            card.replaceChildren();card.dataset.hex=state.selected;
            if(plane?.demo)small(card,"DEMO · "+callsign(plane)+" · "+height(plane)+" · "+speed(plane));
            else if(plane)detail(card,plane);
            else small(card,"Wybierz samolot na radarze lub na liście.");
        }
    }
    drawScope();update();
    return update;
}
function stat(root,label,amount,note){
    const tile=el(root,"div",undefined,"panel stat");
    small(tile,label);el(tile,"b",amount);el(tile,"small",note);
}
export async function dashboard(root,signal){
    const [days,records,health]=await Promise.all(["/api/days","/api/records","/health"].map(p=>get(p,signal)));
    signal.throwIfAborted();
    const grid=el(root,"div",undefined,"statgrid");
    stat(grid,"Odebrane maszyny",health.aircraft??"—","Bieżąca ramka odbiornika");
    stat(grid,"Z przypisaną pozycją",health.positioned??"—","Ostatnia poprawna próbka");
    stat(grid,"Wykrycia dzienne",days[0]?.aircraft??0,days[0]?.day||"Brak danych");
    stat(grid,"Najwyższy przelot",value(records.highest[0]?.max_alt_ft,.3048,"m"),records.highest[0]?.callsign||"Rekord historii");
    const layout=el(root,"div",undefined,"dashboard-split");
    const activity=section(layout,"Aktywność · 14 dni");
    const svgRoot=chart(activity,"0 0 640 220","Wykres dziennych obserwacji","chart");
    const recent=days.slice(0,14).reverse(), max=Math.max(1,...recent.map(day=>day.aircraft));
    for(let i=0;i<5;i++){
        const y=188-i*38;
        svg(svgRoot,"line",{x1:42,y1:y,x2:632,y2:y,stroke:"var(--line)"});
        svg(svgRoot,"text",{x:5,y:y+4,fill:"var(--muted)","font-size":11},Math.round(max*i/4));
    }
    recent.forEach((day,i)=>{
        const pitch=584/recent.length, x=45+i*pitch, h=152*day.aircraft/max;
        svg(svgRoot,"rect",{x,y:188-h,width:Math.max(4,pitch-10),height:h,rx:4,fill:"var(--accent)",opacity:.75});
        if(recent.length<8||i%2===0)svg(svgRoot,"text",{x,y:208,fill:"var(--muted)","font-size":11},day.day.slice(5));
    });
    const panel=section(layout,"Aktualny ruch");
    table(panel,["Znak","Wysokość","Prędkość"],state.aircraft.slice(0,5).map(p=>[callsign(p),height(p),speed(p),p.hex]).map(row=>row.slice(0,3)));
    small(panel,"Ostatni zapis · "+date(health.last_success));
    const controls=el(panel,"div",undefined,"controls");
    link(controls,"Radar Live","#radar");link(controls,"Rekordy","#records");
    if(state.alerts.length){
        const events=section(root,"Ostatni alert w tej sesji");
        events.parentElement.style.marginTop="12px";
        table(events,["Czas","Kategoria","Zdarzenie"],state.alerts.slice(0,1).map(a=>[time.format(a.now),voices[a.key],a.label]));
    }
}
async function photograph(hex,signal){
    const response=await fetch("https://api.planespotters.net/pub/photos/hex/"+hex,{signal});
    if(!response.ok)return;
    const data=await response.json();
    return data.photos?.[0];
}
function routeDetail(root,row,signal){
    const call=state.aircraft.find(p=>p.hex===row.hex)?.flight;
    if(!call||!/^[A-Z0-9]{2,12}$/i.test(call))return;
    fetch("https://api.adsbdb.com/v0/callsign/"+encodeURIComponent(call),{signal}).then(r=>r.json()).then(data=>{
        const route=data.response?.flightroute;
        if(!root.isConnected||!route?.origin||!route.destination)return;
        small(root,[route.airline?.name,[route.origin.iata_code||route.origin.name,route.destination.iata_code||route.destination.name].join(" → ")].filter(Boolean).join(" · "));
    }).catch(()=>{});
}
export async function spot(root,signal){
    const rows=await get("/api/collection",signal);
    signal.throwIfAborted();
    const layout=el(root,"div",undefined,"catalog-layout");
    const browse=section(layout,"Kolekcja · "+rows.length);
    const tools=el(browse,"div",undefined,"controls");
    const filter=control(tools,"Szukaj",{type:"search",value:""});
    const only=control(tools,"Ulubione",{type:"checkbox",value:false});
    const list=el(browse,"div",undefined,"catalog-list");
    const info=section(layout,"Wybrany egzemplarz");
    let controller=null;
    signal.addEventListener("abort",()=>controller?.abort(),{once:true});
    function render(row){
        controller?.abort();controller=new AbortController();
        const s=AbortSignal.any([signal,controller.signal,AbortSignal.timeout(8000)]);
        info.replaceChildren();
        const title=el(info,"h2",row.model||row.type||row.hex.toUpperCase());
        const sub=small(info,[row.hex.toUpperCase(),row.registration].filter(Boolean).join(" · "));
        const photoArea=el(info,"div");
        const about=small(info,"");
        small(info,"Pierwsza obserwacja · "+date(row.first));
        small(info,"Ostatnia obserwacja · "+date(row.last));
        small(info,"Dni z detekcją · "+(row.days??"—")+"  /  Przeloty w katalogu · "+(row.visits??"—"));
        const actions=el(info,"div",undefined,"controls");
        favoriteButton(actions,row.hex);button(actions,"Flight Replay",()=>toReplay(row.hex));
        button(actions,"Pobierz zdjęcie",async()=>{
            photoArea.replaceChildren();const status=small(photoArea,"Pobieranie zdjęcia…");
            try{
                const image=await photograph(row.hex,AbortSignal.any([signal,controller.signal,AbortSignal.timeout(8000)]));
                const src=image?.thumbnail_large?.src||image?.thumbnail?.src;
                if(!photoArea.isConnected||!status.isConnected)return;
                if(!/^https:\/\//.test(src||"")){status.textContent="Brak zdjęcia w Planespotters.net.";return;}
                status.remove();
                const img=el(photoArea,"img",undefined,"picture");img.alt="Zdjęcie samolotu "+row.hex.toUpperCase();img.src=src;
                img.onerror=()=>{img.remove();small(photoArea,"Zdjęcie jest niedostępne.");};
                small(photoArea,(image.photographer||"Autor nieznany")+" · Planespotters.net");
            }catch{if(status.isConnected)status.textContent="Nie udało się pobrać zdjęcia.";}
        });
        button(actions,"Sprawdź trasę",()=>routeDetail(info,row,s));
        metadata(row.hex,s).then(m=>{
            if(s.aborted||!title.isConnected)return;
            title.textContent=m.model||row.model||row.type||row.hex.toUpperCase();
            sub.textContent=[row.hex.toUpperCase(),m.registration||row.registration,m.icao_type||row.type].filter(Boolean).join(" · ");
            about.textContent=[m.manufacturer,m.registered_owner].filter(Boolean).join(" · ");
        }).catch(()=>{});
    }
    function draw(){
        const query=filter.value.trim().toLowerCase();
        list.replaceChildren();
        const items=rows.filter(p=>(!only.checked||state.favorites.has(p.hex))&&
            [p.hex,p.registration,p.model,p.type].join(" ").toLowerCase().includes(query));
        for(const row of items.slice(0,96)){
            const b=button(list,undefined,()=>render(row));
            el(b,"strong",row.model||row.type||row.hex.toUpperCase());
            el(b,"span",row.registration||row.hex.toUpperCase(),"mono");
            el(b,"small",(state.favorites.has(row.hex)?"★  ":"")+date(row.last));
        }
        if(!items.length)small(list,"Brak pasujących samolotów.");
        if(items.length>96)small(list,"Widoczne 96 z "+items.length+" · zawęź wyszukiwanie.");
    }
    filter.oninput=only.onchange=draw;draw();
    const first=rows.find(p=>p.hex===state.catalogHex)||rows[0];
    if(first)render(first);else small(info,"Kolekcja zapełni się po pierwszych obserwacjach.");
}
export function replay(root,signal){
    const panel=section(root,"Trajektoria · ostatnie 24 godziny");
    const controls=el(panel,"div",undefined,"controls");
    const input=control(controls,"Adres ICAO",{type:"search",value:state.replay});input.maxLength=6;
    const view=el(panel,"div",undefined,"flow");
    let job=0, timer=0;
    signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
    async function load(){
        clearInterval(timer);timer=0;
        const id=++job, h=input.value.trim().toLowerCase();view.replaceChildren();
        if(!hexPattern.test(h)){fail(view,"Wpisz sześć znaków adresu ICAO.");return;}
        state.replay=h;
        try{
            const points=await get("/api/track?hex="+h,signal);
            if(signal.aborted||id!==job)return;
            if(!points.length){small(view,"Brak pozycji w analizowanym oknie.");return;}
            const root=chart(view,"0 0 840 440","Trasa samolotu na siatce geograficznej");
            const {x,y}=map(root,points);
            const d=points.map((p,i)=>(i&&p.bucket-points[i-1].bucket<=90?"L":"M")+x(p)+" "+y(p)).join(" ");
            svg(root,"path",{d,stroke:"var(--accent)","stroke-width":2.5,fill:"none"});
            const marker=svg(root,"circle",{r:7,fill:"var(--warning)",stroke:"var(--radar)","stroke-width":2});
            const row=el(view,"div",undefined,"controls");
            const slider=control(row,"Czas",{type:"range",min:points[0].bucket,max:points.at(-1).bucket,value:points[0].bucket});
            const out=el(row,"output",undefined,"mono");
            function draw(){
                const t=Number(slider.value),next=points.findIndex(p=>p.bucket>t);
                const p=points[next<0?points.length-1:Math.max(0,next-1)], q=points[next];
                const gap=q?q.bucket-p.bucket:0,ratio=gap>0&&gap<=90?(t-p.bucket)/gap:0;
                marker.setAttribute("cx",x(p)+ratio*(x(q||p)-x(p)));marker.setAttribute("cy",y(p)+ratio*(y(q||p)-y(p)));
                marker.style.visibility=gap>90&&t>p.bucket?"hidden":"visible";
                out.textContent=date(t)+" · "+value(p.alt_ft,.3048,"m")+" · "+value(p.speed_kt,1.852,"km/h");
            }
            const play=button(row,"Odtwórz",()=>{
                if(timer){clearInterval(timer);timer=0;play.textContent="Odtwórz";return;}
                if(slider.value===slider.max)slider.value=slider.min;
                play.textContent="Pauza";timer=setInterval(()=>{
                    slider.value=Number(slider.value)+30;draw();if(slider.value===slider.max)play.click();
                },220);
            },"primary");
            play.disabled=points.length<2;slider.oninput=draw;draw();
        }catch{if(!signal.aborted&&id===job)fail(view);}
    }
    button(controls,"Wczytaj trasę",load,"primary");
    input.onkeydown=e=>{if(e.key==="Enter")void load();};
    if(state.replay)void load();else small(view,"Wybierz samolot z radaru lub wpisz jego adres ICAO.");
}
export async function heatmap(root,signal){
    const points=await get("/api/heatmap",signal);signal.throwIfAborted();
    const panel=section(root,"Próbki pozycji · ostatnie 24 godziny");
    if(!points.length){small(panel,"Brak pozycji w analizowanym oknie.");return;}
    const drawing=chart(panel,"0 0 840 440","Gęstość próbek na siatce geograficznej");
    const {x,y}=map(drawing,points), max=Math.max(...points.map(p=>p.samples));
    const defs=svg(drawing,"defs"), gradient=svg(defs,"radialGradient",{id:"heat"});
    svg(gradient,"stop",{offset:"0%","stop-color":"var(--warning)","stop-opacity":.8});
    svg(gradient,"stop",{offset:"90%","stop-color":"var(--warning)","stop-opacity":0});
    for(const p of [...points].reverse()){
        const circle=svg(drawing,"circle",{cx:x(p),cy:y(p),r:8+24*Math.sqrt(p.samples/max),fill:"url(#heat)"});
        svg(circle,"title",{},p.samples+" próbek");
    }
    small(panel,"Komórka 0,1° · maksymalnie "+max+" próbek w komórce · podkład lokalny");
}
export async function antenna(root,signal){
    const rows=await get("/api/coverage",signal);signal.throwIfAborted();
    const layout=el(root,"div",undefined,"dashboard-split");
    const panel=section(layout,"Zasięg azymutalny");
    const graph=chart(panel,"-226 -224 452 448","Zasięg anteny w sektorach pięciostopniowych");
    const colors=reception(graph,rows);
    const summary=section(layout,"Maksima według wysokości");
    const grid=el(summary,"div",undefined,"flow");
    ["Poniżej 3 km","3–6 km","6–9 km","Od 9 km"].forEach((label,band)=>{
        const peak=Math.max(0,...rows.filter(r=>r.band===band).map(r=>r.km));
        const metric=el(grid,"p",label+"  /  "+(peak?peak.toFixed(1)+" km":"brak danych"));
        metric.style.color=colors[band];
    });
    small(summary,"Sektory z historią · "+new Set(rows.map(r=>r.sector)).size+" / 72");
    small(summary,"Rekordy aktualnej lokalizacji odbiornika są zapisywane podczas pracy kolektora.");
}
export function skyview(root){
    const panel=section(root,"Geometria widoku");
    const tools=el(panel,"div",undefined,"controls");
    let heading=0,fov=120;
    control(tools,"Azymut °",{value:heading,min:0,max:359,step:1,action:n=>{heading=n;update();}});
    control(tools,"Pole widzenia °",{value:fov,min:30,max:180,step:1,action:n=>{fov=n;update();}});
    const drawing=chart(panel,"0 0 840 440","Azymut i kąt wzniesienia widocznych samolotów");
    const update=()=>sky(drawing,state.aircraft,state.site,heading,fov);
    update();
    small(panel,"Model geometryczny. Widok bez przeszkód terenowych i refrakcji.");
    return update;
}
export async function records(root,signal){
    const records=await get("/api/records",signal);signal.throwIfAborted();
    const tools=el(root,"div",undefined,"controls");
    const insight=el(root,"div");
    button(tools,"Godziny, kierunki i trasy · 7 dni",async()=>{
        insight.hidden=!insight.hidden;
        if(insight.hidden||insight.children.length)return;
        try{
            const data=await get("/api/summaries",signal);
            signal.throwIfAborted();
            const report=section(insight,"Zestawienie wykryć");
            select(report,"Grupuj",[
                ["hour","Godzina"],["heading","Kierunek"],["airline","Operator"],["route","Trasa"]
            ],"hour",render);
            const grid=el(report,"div");
            function render(key){
                grid.replaceChildren();
                if(data[key].length)table(grid,["Zestawienie","Obserwacje"],data[key].slice(0,12).map(r=>[r.label,r.count]));
                else small(grid,"Brak zapisanych danych.");
            }
            render("hour");
        }catch{if(!signal.aborted)fail(insight);}
    });
    insight.hidden=true;
    const grid=el(root,"div",undefined,"record-grid");
    grid.style.marginTop="12px";
    for(const [key,name,field,factor,unit] of [
        ["highest","Najwyższe przeloty","max_alt_ft",.3048,"m"],
        ["lowest","Najniższe przeloty","min_alt_ft",.3048,"m"],
        ["fastest","Najszybsze przeloty","max_speed_kt",1.852,"km/h"],
        ["closest","Najbliższe pozycje","distance_km",1,"km"],
        ["slowest","Najwolniejsze przeloty","slow_kt",1.852,"km/h"]
    ]){
        const panel=section(grid,name);
        const rows=(records[key]||[]).map(r=>[r.hex.toUpperCase(),r.callsign||"—",r.day,value(r[field],factor,unit)]);
        if(rows.length)table(panel,["ICAO","Znak","Dzień","Wynik"],rows,r=>toReplay(r[0].toLowerCase()));
        else if(key!=="closest")small(panel,"Brak danych. Flota na ziemi jest pomijana.");
        else{
            const nearest=[...state.aircraft].sort((a,b)=>geometry(state.site,a).km-geometry(state.site,b).km).slice(0,10);
            table(panel,["ICAO","Znak","Odległość teraz"],nearest.map(p=>[p.hex.toUpperCase(),callsign(p),distance(p)]),r=>toReplay(r[0].toLowerCase()));
        }
    }
}
export async function diagnostics(root,signal){
    const [health,audio]=await Promise.all([get("/health",signal),get("/api/audio",signal)]);signal.throwIfAborted();
    const panel=section(root,"Usługi i magazyn");
    table(panel,["Parametr","Stan"],[
        ["Wersja",health.version],["Odbiornik",health.error||"Połączony"],["Ostatni zapis",date(health.last_success)],
        ["Wiadomości",health.messages??"—"],["Pozycje SQLite",health.positions_paused?"Limit zapisu":"Zapis aktywny"],
        ["MQTT Discovery",health.mqtt],["Lokalne nagrania",audio.length+" / 9"],["Źródło",deploymentNote]
    ]);
    link(panel,"Eksport historii (JSON)","/api/export");
    const logs=section(root,"Zdarzenia w tej sesji");logs.parentElement.style.marginTop="12px";
    if(state.alerts.length)table(logs,["Czas","Kategoria","Zdarzenie"],state.alerts.map(a=>[time.format(a.now),voices[a.key],a.label]));
    else small(logs,"Brak zarejestrowanych alertów.");
    const demoButtons=el(logs,"div",undefined,"controls");
    for(const key of ["military","rare","rescue","emergency","favorite"])button(demoButtons,"DEMO · "+voices[key],()=>demo(key));
    button(demoButtons,"DEMO · Przelot na radarze",()=>state.startDemo?.());
    const cpa=section(root,"Prognozowane zbliżenia · 15 minut");
    cpa.parentElement.style.marginTop="12px";
    const approaches=state.aircraft.map(p=>({p,result:approach(state.site,p)})).filter(item=>item.result)
        .sort((a,b)=>a.result.minutes-b.result.minutes).slice(0,12);
    if(approaches.length)table(cpa,["Samolot","Za min","Odległość pozioma"],approaches.map(({p,result})=>
        [callsign(p),result.minutes.toFixed(1),result.nearest.toFixed(2)+" km"]));
    else small(cpa,"Brak przewidywanych przelotów w promieniu 5 km.");
    small(cpa,"Prognoza geometryczna zakłada stały kurs i prędkość.");
}
export function options(root,signal){
    const grid=el(root,"div",undefined,"settings-grid");
    const receiver=section(grid,"Odbiornik i radar");
    const coords=el(receiver,"form",undefined,"flow");
    const lat=control(coords,"Szerokość geograficzna",{value:state.site.lat,min:-90,max:90,step:"any"});
    const lon=control(coords,"Długość geograficzna",{value:state.site.lon,min:-180,max:180,step:"any"});
    const alt=control(coords,"Wysokość odbiornika (m n.p.m.)",{value:state.site.alt,min:-500,max:9000,step:"any"});
    for(const input of [lat,lon,alt])input.required=true;
    const save=el(coords,"button","Zapisz lokalizację","primary");save.type="submit";
    const siteResult=el(coords,"p",undefined,"muted");siteResult.setAttribute("role","status");
    coords.onsubmit=async e=>{
        e.preventDefault();save.disabled=true;
        try{state.site=await post("/api/site",{lat:Number(lat.value),lon:Number(lon.value),alt:Number(alt.value)});siteResult.textContent="Zapisano lokalizację odbiornika.";}
        catch{siteResult.textContent="Błąd zapisu lokalizacji.";}finally{save.disabled=false;}
    };
    const number=(node,label,key,min,max,type)=>control(node,label,{type,value:settings[key],min,max,step:1,action:v=>{set(key,v);applyTheme();reconcileQuiet();}});
    const toggle=(node,label,key)=>control(node,label,{type:"checkbox",value:settings[key],action:v=>{set(key,v);applyTheme();reconcileQuiet();}});
    number(receiver,"Obrót radaru °","rotation",0,359);
    number(receiver,"Promień alertów (km)","alertsRange",5,400);
    toggle(receiver,"Etykiety miejscowości","cities");
    const style=section(grid,"Wygląd i tryb kioskowy");
    select(style,"Motyw",[["control","Centrum kontroli"],["beskidy","Beskidy"],["night","Nocny"]],settings.theme,v=>{set("theme",v);applyTheme();});
    toggle(style,"Automatyczny motyw nocny","autoNight");
    number(style,"Początek trybu nocnego","nightFrom",0,23);
    number(style,"Koniec trybu nocnego","nightTo",0,23);
    number(style,"Wygaszacz po minutach (0 wyłącza)","idle",0,120);
    const audio=section(grid,"Powiadomienia i dźwięk");
    number(audio,"Głośność %","volume",0,100,"range");
    toggle(audio,"Wycisz komunikaty","quiet");
    toggle(audio,"Wycisz według harmonogramu","quietSchedule");
    number(audio,"Początek godzin ciszy","quietFrom",0,23);
    number(audio,"Koniec godzin ciszy","quietTo",0,23);
    for(const key of ["military","rare","rescue","emergency","favorite"])toggle(audio,voices[key],key);
    const result=small(audio,"");result.setAttribute("role","status");
    const samples=el(audio,"div",undefined,"audio-grid");
    for(const [key,name] of Object.entries(voices)){
        const b=button(samples,name,async()=>{
            b.disabled=true;result.textContent="Odtwarzanie · "+name;
            try{await preview(key);result.textContent="Odtworzono · "+name;}
            catch(error){result.textContent=error.message;}finally{b.disabled=false;}
        });
        b.dataset.voice=key;
    }
    get("/api/audio",signal).then(found=>{
        for(const item of samples.children)item.title=found.includes(item.dataset.voice)?"Nagranie lokalne":"Plik niedostępny";
        result.textContent=found.length+" / 9 dostępnych nagrań";
    }).catch(()=>{});
    const transfer=section(grid,"Import z poprzedniej ramki");
    small(transfer,"Zaimportuj eksport LAB JSON albo pakiet z kolekcją i archiwum. Możesz powtórzyć import tego samego pliku.");
    const file=control(transfer,"Plik JSON",{type:"file",value:""});file.accept=".json,application/json";
    const summary=small(transfer,"");summary.setAttribute("role","status");
    async function importData(read){
        try{
            const counts=await post("/api/import",await read());
            state.favorites=new Set(await get("/api/favorites",signal));
            summary.textContent="Odczytano: "+counts.aircraft+" maszyn, "+counts.favorites+" ulubionych, "+counts.sectors+" sektorów, "+counts.records+" rekordów.";
        }catch{summary.textContent="Import nie powiódł się. Sprawdź format i limit 8 MiB.";}
    }
    button(transfer,"Importuj plik",()=>importData(async()=>{
        if(!file.files[0]||file.files[0].size>8388608)throw Error();
        return JSON.parse(await file.files[0].text());
    }),"primary");
    button(transfer,"Importuj dane z tej przeglądarki",()=>importData(()=>({
        lab:JSON.parse(localStorage.getItem("adsbHomeLabV1")||"{}"),
        history:JSON.parse(localStorage.getItem("adsbHistoryV2")||"{}")
    })));
}

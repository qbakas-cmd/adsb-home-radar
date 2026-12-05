import {$,el,get,state,settings,value,date} from "./ui.js";
import {geometry,altitude,svg} from "./plots.js";

export function presentation(){
    const body=document.body, menu=$("nav-toggle"), rail=$("main-rail"), full=$("fullscreen"), kiosk=$("kiosk");
    function close(){
        body.classList.remove("rail-expanded");
        menu.setAttribute("aria-expanded","false");
    }
    function sync(){
        const active=Boolean(document.fullscreenElement)||body.classList.contains("viewport-mode");
        body.classList.toggle("app-fullscreen",active);
        full.textContent=active?"Wyjdź z pełnego ekranu":"Pełny ekran";
        full.setAttribute("aria-pressed",active);
        if(!active)close();
    }
    $("nav-close").onclick=()=>{close();menu.focus({preventScroll:true});};
    menu.onclick=()=>{
        const open=body.classList.toggle("rail-expanded");
        menu.setAttribute("aria-expanded",open);
        if(open)rail.querySelector("[aria-current=page], a")?.focus({preventScroll:true});
    };
    rail.addEventListener("click",event=>{if(event.target.closest("a"))close();});
    full.onclick=async()=>{
        if(document.fullscreenElement){await document.exitFullscreen().catch(()=>{});}
        else if(body.classList.contains("viewport-mode"))body.classList.remove("viewport-mode");
        else{
            try{
                if(!document.documentElement.requestFullscreen)throw Error();
                await document.documentElement.requestFullscreen();
            }catch{body.classList.add("viewport-mode");}
        }
        sync();
    };
    const stopKiosk=()=>{
        if(!body.classList.contains("kiosk"))return;
        body.classList.remove("kiosk");
        $("exit-kiosk").hidden=true;
        state.kiosk=false;
        if(state.autoSelected===state.selected){state.selected="";state.refresh?.();}
        state.autoSelected="";
    };
    kiosk.onclick=()=>{
        close();
        state.kiosk=true;state.autoNext=0;
        body.classList.add("kiosk");$("exit-kiosk").hidden=false;
        location.hash="radar";
        $("exit-kiosk").focus({preventScroll:true});
        kioskSelection();
        state.refresh?.();
    };
    $("exit-kiosk").onclick=()=>{stopKiosk();kiosk.focus({preventScroll:true});};
    document.addEventListener("fullscreenchange",sync);
    document.addEventListener("keydown",event=>{
        if(event.key!=="Escape")return;
        if(body.classList.contains("rail-expanded")){close();menu.focus({preventScroll:true});}
        else if(state.kiosk)stopKiosk();
        else if(!document.fullscreenElement&&body.classList.contains("viewport-mode")){body.classList.remove("viewport-mode");sync();}
    });
    sync();
    return stopKiosk;
}
const recent=new Map();
export function kioskSelection(now=Date.now()){
    if(!state.kiosk||!settings.kioskSpotlight||now<(state.autoNext||0)||document.hidden)return;
    for(const [hex,time] of recent)if(now-time>90000)recent.delete(hex);
    const candidates=state.aircraft.map(p=>{
        const km=geometry(state.site,p).km;
        const aircraftType=p.t||state.metadata.get(p.hex)?.icao_type;
        const sqlRare=state.rareModels?.has(aircraftType);
        const emergency=["7500","7600","7700"].includes(String(p.squawk));
        const score=emergency?5:state.favorites.has(p.hex)?4:sqlRare?3:Number(p.dbFlags)&1?2:
            /^(LPR|RATOWNIK)\s*\d+/i.test(p.flight||"")?1:0;
        return {p,km,score};
    }).filter(({p,km,score})=>score&&km<=settings.range&&!recent.has(p.hex))
      .sort((a,b)=>b.score-a.score||a.km-b.km);
    const next=candidates[0]?.p;
    if(next){
        recent.set(next.hex,now);
        state.selected=state.autoSelected=next.hex;
        state.autoNext=now+18000;
    }else{
        if(state.selected===state.autoSelected)state.selected="";
        state.autoSelected="";
        state.autoNext=now+10000;
    }
}

const telemetryIcons={
    receiver:"M12 12v8m-4 0h8M8 16a6 6 0 1 1 8 0M5 19a10 10 0 1 1 14 0",
    radar:"M12 12l8-8M3 12a9 9 0 1 0 9-9M7 12a5 5 0 1 0 5-5",
    today:"M7 3h10v5a5 5 0 0 1-10 0zM7 6H3v2a4 4 0 0 0 4 4M17 6h4v2a4 4 0 0 1-4 4M12 13v7m-5 1h10"
};
export function radarTelemetry(root,signal){
    const stack=el(root,"aside",undefined,"radar-telemetry");
    stack.setAttribute("aria-label","Parametry stacji i rekordy dzienne");
    function panel(title,icon){
        const p=el(stack,"section",undefined,"panel telemetry-tile");
        const top=el(p,"div",undefined,"telemetry-head");
        const flag=svg(top,"svg",{class:"icon",viewBox:"0 0 24 24","aria-hidden":true});
        svg(flag,"path",{d:telemetryIcons[icon],stroke:"currentColor",fill:"none","stroke-width":1.5,"stroke-linecap":"round","stroke-linejoin":"round"});
        el(top,"h2",title);
        return p;
    }
    function field(parent,label){
        const line=el(parent,"div",undefined,"telemetry-field");
        el(line,"span",label);
        return el(line,"b","—");
    }
    const traffic=panel("Ruch w skali","radar");
    const count=el(traffic,"strong","0","telemetry-count");
    const density=el(traffic,"small","Z aktualną pozycją");
    const nearest=field(traffic,"Najbliżej");
    const day=panel("Rekordy dnia","today");
    const detected=el(day,"strong","—","telemetry-count");
    el(day,"small","Wykryte egzemplarze");
    const high=field(day,"Najwyżej"),fast=field(day,"Najszybciej"),closest=field(day,"Najbliżej");
    const receiver=panel("Odbiornik","receiver");
    const live=el(receiver,"strong","Oczekiwanie","telemetry-status");
    const range=field(receiver,"Zasięg stacji"), messages=field(receiver,"Wiadomości");
    const last=el(receiver,"small","");
    let report;
    async function read(){
        try{
            report=await get("/api/radar-summary",AbortSignal.any([signal,AbortSignal.timeout(6000)]));
            if(signal.aborted)return;
            detected.textContent=(report.detected??0).toLocaleString("pl-PL");
            high.textContent=value(report.highest,.3048,"m");
            fast.textContent=value(report.fastest,1.852,"km/h");
            closest.textContent=Number.isFinite(report.closest)?report.closest.toFixed(1)+" km":"—";
            range.textContent=report.range?report.range.toFixed(1)+" km":"—";
            const feed=report.receiver;
            messages.textContent=Number.isFinite(feed.messages)?feed.messages.toLocaleString("pl-PL"):"—";
            last.textContent=feed.last_success?"Zapis · "+date(feed.last_success):"Brak zapisu";
        }catch{}
    }
    const interval=setInterval(read,30000);
    signal.addEventListener("abort",()=>clearInterval(interval),{once:true});
    void read();
    return list=>{
        count.textContent=list.length.toLocaleString("pl-PL");
        density.textContent=settings.range+" km · pozycje ADS-B";
        nearest.textContent=list.length?list[0].km.toFixed(1)+" km":"—";
        live.textContent=state.connected?"Online":state.connected===false?"Brak sygnału":"Oczekiwanie";
        live.classList.toggle("online",Boolean(state.connected));
    };
}


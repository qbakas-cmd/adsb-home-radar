import {$,state,settings} from "./ui.js";
import {geometry} from "./plots.js";

export function presentation(){
    const body=document.body, menu=$("nav-toggle"), rail=$("main-rail"), full=$("fullscreen"), kiosk=$("kiosk");
    function close(){
        body.classList.remove("rail-expanded");
        menu.setAttribute("aria-expanded","false");
    }
    let wasFullscreen=false;
    function sync(){
        const active=Boolean(document.fullscreenElement)||body.classList.contains("viewport-mode");
        body.classList.toggle("app-fullscreen",active);
        full.textContent=active?"Wyjdź z pełnego ekranu":"Pełny ekran";
        full.setAttribute("aria-pressed",active);
        if(active&&!wasFullscreen&&innerWidth>760){
            body.classList.add("rail-expanded");menu.setAttribute("aria-expanded","true");
        }
        if(!active)close();
        wasFullscreen=active;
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
    $("exit-kiosk").onclick=()=>{stopKiosk();document.querySelector(".command-preferences summary").focus({preventScroll:true});};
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


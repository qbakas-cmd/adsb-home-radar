import {date as formatDate,getLanguage,message,setLanguage} from "./i18n.js";
import {$,el,get,state,settings,applyTheme,stationDefault} from "./ui.js";
import {svg,geometry,destination} from "./plots.js";
import {observeAlerts,feedTransition,unlock,reconcileQuiet,demo} from "./audio-alerts.js";
import * as screens from "./screens.js";
import {profile,ranking} from "./collector-views.js";
import {presentation,kioskSelection} from "./presentation.js";
import {screensaver} from "./screensaver.js";
import {wizard} from "./setup-wizard.js";

const paths={
    radar:["Radar Live","Sytuacja taktyczna odbiornika","M12 12 20 4 M3 12a9 9 0 1 0 9-9 M7 12a5 5 0 1 0 5-5"],
    dashboard:["Dashboard","Historia ruchu i stan stacji","M3 3h7v7H3z M14 3h7v12h-7z M3 14h7v7H3z M14 19h7"],
    profile:["Profil kolekcjonera","Punkty XP, postęp i zdobyte odznaki","M12 3 19 6v7a7 7 0 0 1-7 8 7 7 0 0 1-7-8V6z M9 12l2 2 4-4"],
    ranking:["Rankingi kolekcji","Najczęściej obserwowane maszyny i postęp w czasie","M4 20v-6h4v6 M10 20V4h4v16 M16 20V9h4v11 M3 21h18"],
    spot:["PlaneSpotter","Katalog zaobserwowanych egzemplarzy","M2 5h20v14H2z M8 10a2 2 0 1 0 0 .1 M3 16l5-3 4 3 4-5 5 5"],
    replay:["Flight Replay","Odtwarzanie zapisanych pozycji","M4 10a8 8 0 1 1 1 7 M4 4v6h6 M12 8v5l3 2"],
    heatmap:["Heatmap","Rozkład przestrzenny ruchu","M3 3h18v18H3z M8 8h.1 M16 8h.1 M12 12h.1 M8 16h.1 M16 16h.1"],
    antenna:["Antenna Analytics","Rzeczywisty zasięg według azymutu i wysokości","M12 12v10m-3 0h6M8 16a6 6 0 1 1 8 0M5 19a10 10 0 1 1 14 0"],
    sky:["SkyView","Kierunek patrzenia i pozycja nad horyzontem","M2 17c5-2 8-7 12-4l5 4h3 M2 21h20 M17 3v6m-3-3h6"],
    records:["Rekordy","Wyniki zapisane w centralnej historii","M7 3h10v5a5 5 0 0 1-10 0z M7 5H3v2a4 4 0 0 0 4 4 M17 5h4v2a4 4 0 0 1-4 4 M12 13v7m-5 1h10"],
    health:["Diagnostyka","Odbiornik, dane, MQTT i symulacja alertów","M2 12h5l3-7 4 14 3-7h5"],
    settings:["Ustawienia","Odbiornik, prezentacja i prywatne nagrania","M4 7h16M4 17h16 M8 4v6m8 4v6"]
};
const routes={radar:screens.radar,dashboard:screens.dashboard,spot:screens.spot,profile,ranking,replay:screens.replay,
    heatmap:screens.heatmap,antenna:screens.antenna,sky:screens.skyview,records:screens.records,
    health:screens.diagnostics,settings:screens.options};
setLanguage(getLanguage());
const nav=$("navigation");
const navigationOrder=["radar","dashboard","spot","replay","heatmap","antenna","sky","records","ranking","profile","health","settings"];
for(const id of navigationOrder){
    const [label,,path]=paths[id];
    const a=el(nav,"a");a.href="#"+id;a.dataset.route=id;a.title=message(label);a.setAttribute("aria-label",message(label));
    const icon=svg(a,"svg",{class:"icon",viewBox:"0 0 24 24","aria-hidden":true});
    svg(icon,"path",{d:path,stroke:"currentColor",fill:"none","stroke-width":1.55,
        "stroke-linecap":"round","stroke-linejoin":"round"});
    el(a,"span",label);
}
let view=null,controller=null,polling=false;
async function open(){
    let next=location.hash.slice(1);
    if(!Object.hasOwn(routes,next)||(state.mode==="INTERNET"&&next==="antenna"))next="radar";
    if(document.body.classList.contains("kiosk")&&next!=="radar")stopKiosk();
    const [label,subtitle]=paths[next];
    view=next;
    controller?.abort();controller=new AbortController();
    const {signal}=controller;
    state.refresh=null;
    for(const entry of nav.children){
        if(entry.dataset.route===next)entry.setAttribute("aria-current","page");
        else entry.removeAttribute("aria-current");
    }
    const root=$("screen");root.replaceChildren();
    const head=el(root,"div",undefined,"heading");
    const text=el(head,"div");
    el(text,"h1",label);el(text,"p",subtitle);
    const content=el(root,"div");content.dataset.view=next;
    try{
        const redraw=await routes[next](content,signal);
        if(!signal.aborted&&typeof redraw==="function")state.refresh=redraw;
    }catch(error){
        if(!signal.aborted)el(content,"p","Nie udało się otworzyć widoku.","error");
    }
}
function status(healthy){
    state.connected=healthy;
    $("status-dot").classList.toggle("online",healthy);
    $("status").textContent=state.mode==="INTERNET"?(healthy?"Dostawca online":"Brak aktualnych danych"):(healthy?"Odbiornik online":"Brak aktualnego sygnału");
}
function trails(aircraft){
    const present=new Set();
    for(const p of aircraft){
        present.add(p.hex);
        let trail=state.trails.get(p.hex);
        if(!trail){trail=[];state.trails.set(p.hex,trail);}
        const old=trail.at(-1);
        if(Number.isFinite(p.position_at)&&(!old||p.position_at>(old.position_at??0)+.2)&&
            (!old||old.lat!==p.lat||old.lon!==p.lon||p.position_at>old.position_at+3))trail.push({...p});
        if(trail.length>18)trail.shift();
    }
    for(const key of state.trails.keys())if(!present.has(key))state.trails.delete(key);
}
let tickCount=0;
async function poll(){
    if(polling||document.hidden)return;
    polling=true;
    try{
        const signal=AbortSignal.timeout(3800);
        const snapshot=await get("/api/feed",signal);
        state.aircraft=snapshot.aircraft;
        state.snapshotStale=Boolean(snapshot.stale);
        const waiting=snapshot.source_state==="first";
        const failed=["quota","connection","write","stale"].includes(snapshot.source_state);
        status(!failed&&!waiting);
        if(!waiting)feedTransition(!failed);
        if(!state.snapshotStale){trails(state.aircraft);observeAlerts(state.aircraft);}
        if(++tickCount%3===0){
            get("/api/favorites",AbortSignal.timeout(3500)).then(items=>state.favorites=new Set(items)).catch(()=>{});
        }
        // Bounded background metadata lookups used only inside the alert radius.
        const candidate=state.aircraft.find(p=>!p.t&&!state.metadata.has(p.hex)&&geometry(state.site,p).km<=settings.alertsRange);
        if(candidate){
            const h=candidate.hex;
            get("/aircraft-db/aircraft/"+h,AbortSignal.timeout(3500)).then(data=>{
                if(state.metadata.size>=400)state.metadata.delete(state.metadata.keys().next().value);
                state.metadata.set(h,data);
            }).catch(()=>{});
        }
    }catch{
        status(false);feedTransition(false);state.aircraft=[];
    }finally{polling=false;}
    kioskSelection();
    state.refresh?.();
}
let demoTimer=0;
state.stopDemo=()=>{
    clearInterval(demoTimer);
    state.demoPlane=null;
    state.demoTrail=[];
    state.refresh?.();
};
state.startDemo=()=>{
    state.stopDemo();
    location.hash="radar";
    const start=Date.now(), edge=settings.range*.9;
    let announced=false;
    function frame(){
        const progress=(Date.now()-start)/36000;
        if(progress>=1){state.stopDemo();return;}
        const east=edge*(2*progress-1),north=Math.min(settings.range*.28,12);
        const point=destination(state.site,Math.hypot(east,north),Math.atan2(east,north)*180/Math.PI);
        state.demoPlane={...point,hex:"000000",flight:"DEMO A380",track:90,t:"A388",alt_baro:14500,gs:250,demo:true};
        state.demoTrail.push(point);
        if(state.demoTrail.length>20)state.demoTrail.shift();
        if(!announced&&Math.hypot(east,north)<=settings.alertsRange){announced=true;demo("rare");}
        state.refresh?.();
    }
    frame();
    demoTimer=setInterval(frame,420);
};
$("sound").onclick=unlock;
let configuring=false;
const saver=screensaver();
state.previewSaver=()=>saver.preview();
const stopKiosk=presentation();
function clockTick(){
    const now=new Date();
    const zone=settings.clockUtc?"UTC":state.timezone;
    $("clock").textContent=formatDate(now,{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:settings.clockFormat==="12",timeZone:zone,timeZoneName:"short"});
    $("command-local-date").textContent=formatDate(now,{weekday:"short",day:"numeric",month:"long",year:"numeric",timeZone:zone});
    if(!configuring)saver.tick(now);
    applyTheme();reconcileQuiet();
}
clockTick();
setInterval(clockTick,1000);
applyTheme();
const [site,favorites,rules,installation]=await Promise.allSettled(["/api/site","/api/favorites","/api/collector-rules","/api/setup"].map(path=>get(path,AbortSignal.timeout(3800))));
if(site.status==="fulfilled")state.site=site.value;
if(installation.status==="fulfilled"){
    const config=installation.value;
    state.photosEnabled=config.photosEnabled===true;
    state.weatherEnabled=config.weatherEnabled===true;
    state.timezone=config.timezone;state.units=settings.unitsOverride==="station"?(config.units||"metric"):settings.unitsOverride;
    state.mode=config.mode;state.provider=config.providers?.find(p=>p.id===config.provider);state.radius=config.radius;
    document.documentElement.dataset.observationMode=config.mode;
    if(config.mode==="INTERNET")nav.querySelector('[data-route="antenna"]')?.remove();
    document.documentElement.dataset.panorama=config.panorama?"custom":config.ready&&!config.name?"legacy":"neutral";
    stationDefault("stationName",config.name);stationDefault("theme",config.theme);
    stationDefault("nightBrightness",config.night_brightness);
    applyTheme();
    configuring=!config.ready;
    if(configuring)wizard(config);
}
$("command-station-alt").textContent=state.mode==="INTERNET"?"bez anteny":Number.isFinite(state.site.alt)?state.site.alt.toLocaleString("pl-PL")+" m n.p.m.":"Stacja ADS-B";
$("command-station-name").textContent=settings.stationName||"Stacja ADS-B";
$("command-mode").textContent=state.mode||"LOCAL";
document.querySelector(".command-wordmark strong").dataset.mode=state.mode||"LOCAL";
$("fullscreen").addEventListener("click",()=>document.querySelector(".command-preferences").open=false);
$("kiosk").addEventListener("click",()=>document.querySelector(".command-preferences").open=false);
if(favorites.status==="fulfilled")state.favorites=new Set(favorites.value);
if(rules.status==="fulfilled")state.rareModels=new Set(rules.value.rare_models);
addEventListener("hashchange",open);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)void poll();});
if(!configuring){
    await Promise.all([open(),poll()]);
    setInterval(poll,5000);
}
setInterval(()=>{if(view==="dashboard"&&!document.hidden&&!$("screen").contains(document.activeElement))void open();},30000);
if("serviceWorker" in navigator&&window.isSecureContext)navigator.serviceWorker.register("/sw.js").catch(()=>{});

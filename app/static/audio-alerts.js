import {$,el,button,settings,state,timeWindow} from "./ui.js";
import {geometry} from "./plots.js";

export const voices={military:"Lot wojskowy",rare:"Rzadki samolot",rescue:"Lot ratunkowy",emergency:"Kod awaryjny",
    favorite:"Ulubiony samolot",startup:"Uruchomienie",offline:"Utrata odbioru",online:"Powrót odbioru",test:"Komunikat testowy"};
const rare=new Set(["A388","B748","BLCF","A337","A3ST","AN22","A124","C5M"]);
let enabled=false, lastFeed=null, failures=0, voice=null, playing=false, noticeTimer=0;
const queue=[], seen=new Map();
export const isQuiet=()=>settings.quiet || settings.quietSchedule && timeWindow(settings.quietFrom,settings.quietTo);

function play(key){
    return new Promise((resolve,reject)=>{
        const audio=new Audio("/audio/"+(settings.audioLanguage==="en"?"en/":"")+key+".mp3");
        voice=audio;
        audio.volume=Math.min(1,Math.max(0,settings.volume/100));
        const timer=setTimeout(()=>{audio.pause();finish(Error("Przekroczono czas odtwarzania"));},20000);
        function finish(error){
            clearTimeout(timer);
            audio.onended=audio.onerror=null;
            if(voice===audio)voice=null;
            if(error)reject(error);else resolve();
        }
        audio.onended=()=>finish();
        audio.onerror=()=>finish(Error("Plik MP3 jest niedostępny"));
        audio.play().catch(error=>finish(error.name==="NotAllowedError"?Error("Chromium blokuje automatyczne odtwarzanie. Kliknij Włącz dźwięk."):error));
    });
}
async function drain(){
    if(playing)return;
    playing=true;
    try{
        while(queue.length&&!isQuiet()){
            try{await play(queue.shift());}catch{}
        }
        queue.length=0;
    }finally{playing=false;}
}
function announce(key){
    if(!enabled||isQuiet()||queue.length>=10)return;
    if(key==="emergency")queue.unshift(key);else queue.push(key);
    void drain();
}
export function reconcileQuiet(){
    if(isQuiet()&&voice){queue.length=0;voice.pause();voice.onended?.();}
}
export async function preview(key){
    if(isQuiet())throw Error("Tryb cichy jest aktywny");
    if(playing||voice)throw Error("Trwa odtwarzanie innego komunikatu");
    await play(key);
}
export function unlock(){
    enabled=!enabled;
    $("sound").textContent=enabled?"Wycisz dźwięk":"Włącz dźwięk";
    $("sound").setAttribute("aria-pressed",enabled);
    if(enabled&&lastFeed===true)announce("startup");
    if(!enabled){
        queue.length=0;
        if(voice){voice.pause();voice.onended?.();}
    }
}
export function feedTransition(healthy){
    if(healthy){
        failures=0;
        if(lastFeed!==true)announce(lastFeed===null?"startup":"online");
        lastFeed=true;
    }else if(++failures>=3&&lastFeed!==false){
        lastFeed=false;announce("offline");
    }
}
function notice(key,label,now,simulated=false){
    const root=$("notification");
    root.replaceChildren();
    el(root,"strong",(simulated?"DEMO · ":"")+voices[key]);
    el(root,"p",label);
    button(root,"Zamknij",()=>{root.hidden=true;});
    root.hidden=false;
    if(key==="emergency")$("saver").hidden=true;
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>root.hidden=true,11000);
    if(!simulated&&settings.logEvents){
        state.alerts.unshift({key,label,now});state.alerts.length=Math.min(50,state.alerts.length);
    }
    announce(key);
}
export function demo(key){notice(key,"Symulowany samolot · 18 km",Date.now(),true);}
export function observeAlerts(aircraft){
    const now=Date.now();
    for(const [id,t] of seen)if(now-t>=3600000)seen.delete(id);
    for(const p of aircraft){
        const km=geometry(state.site,p).km;
        const cs=p.flight||p.hex.toUpperCase();
        if(km>settings.alertsRange)continue;
        const local=state.metadata.get(p.hex);
        const classified=local?.military===1;
        const types=[
            ["emergency",["7500","7600","7700"].includes(String(p.squawk))],
            ["rescue",/^(LPR|RATOWNIK)\s*\d+/i.test(cs)],
            ["military",Boolean(Number(p.dbFlags)&1)||classified],
            ["rare",rare.has(p.t||local?.icao_type)],
            ["favorite",state.favorites.has(p.hex)]
        ];
        const key=types.find(([name,match])=>settings[name]&&match)?.[0];
        if(!key)continue;
        const id=p.hex+":"+key+(key==="emergency"?p.squawk:"");
        if(seen.has(id))continue;
        seen.set(id,now);
        notice(key,cs+" · "+km.toFixed(1)+" km"+(key==="emergency"?" · "+p.squawk:""),now);
    }
}

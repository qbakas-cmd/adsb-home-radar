import {$,get,settings,state} from "./ui.js";
import {date as formatDate,number,t,translatePage} from "./i18n.js";
import {svg} from "./plots.js";


const weatherFields="temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,is_day";
const skyPaths={
    sun:"M16 9a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M16 2v3m0 22v3M2 16h3m22 0h3M6 6l2 2m16 16 2 2M6 26l2-2M24 8l2-2",
    moon:"M23 23A12 12 0 0 1 10 5a12 12 0 1 0 13 18z",
    cloud:"M9 22a5 5 0 1 1 1-10 7 7 0 0 1 13 2 4 4 0 1 1 0 8z",
    rain:"M11 25l-2 4m8-4-2 4m8-4-2 4",
    snow:"M10 26h.1m7 3h.1m6-3h.1",
    fog:"M7 25h18M10 29h12"
};
function describe(code,daylight){
    if(code===0)return [t("weather.clear"),daylight?"sun":"moon"];
    if(code<=3)return [code===3?t("weather.overcast"):t("weather.partial"),"cloud"];
    if(code===45||code===48)return [t("weather.fog"),"fog"];
    if(code>=95)return [t("weather.storm"),"rain"];
    if((code>=71&&code<=77)||code===85||code===86)return [t("weather.snow"),"snow"];
    if(code>=51&&code<=82)return [code<60?t("weather.drizzle"):t("weather.rain"),"rain"];
    return [t("weather.unknown"),"cloud"];
}

export function screensaver(){
    const overlay=$("saver"),wakeButton=$("wake");
    const count=$("saver-count"),countNote=$("saver-count-note");
    const temperature=$("saver-temperature"),weatherNote=$("saver-weather-note"),icon=$("saver-weather-icon");
    let active=Date.now(), controller, priorFocus, nextStation=0, stationDay, stationDate;
    let weatherKey="", weather=null, nextWeather=0, weatherPending=false;
    let driftPhase=-1;
    const group=overlay.querySelector(".saver-console");

    function renderWeather(now){
        icon.replaceChildren();
        const valid=weather&&now-weather.at<3600000?weather.current:null;
        if(!valid){
            delete overlay.dataset.skyTime;
            temperature.textContent="—";
            weatherNote.textContent=weatherPending?t("saver.loading"):t("saver.unavailable");
            return;
        }
        temperature.textContent=number(valid.temperature_2m)+" °C";
        const [label,shape]=describe(valid.weather_code,Boolean(valid.is_day));
        icon.dataset.sky=valid.weather_code>=95?"storm":shape;
        overlay.dataset.skyTime=valid.is_day?"day":"night";
        const wind=Number.isFinite(valid.wind_speed_10m)?" · "+t("saver.wind")+" "+number(valid.wind_speed_10m)+" km/h":"";
        const humidity=Number.isFinite(valid.relative_humidity_2m)?" · "+t("saver.humidity")+" "+number(valid.relative_humidity_2m)+"%":"";
        weatherNote.textContent=label+wind+humidity+(weather.stale?" · "+t("saver.last"):"");
        const d=skyPaths[shape]+(["rain","snow","fog"].includes(shape)?" "+skyPaths.cloud:"");
        svg(icon,"path",{d,fill:"none",stroke:"currentColor","stroke-width":1.7,"stroke-linecap":"round"});
    }

    async function updateWeather(location,signal,now){
        if(!state.weatherEnabled){renderWeather(now);return;}
        if(!location){
            weather=null;weatherKey="";nextWeather=0;renderWeather(now);
            weatherNote.textContent=t("saver.location");
            return;
        }
        const key=location.lat+","+location.lon;
        if(key!==weatherKey){weatherKey=key;weather=null;nextWeather=0;}
        if(now<nextWeather){renderWeather(now);return;}
        nextWeather=now+120000;
        const query=new URLSearchParams({latitude:location.lat,longitude:location.lon,current:weatherFields});
        weatherPending=true;renderWeather(now);
        try{
            const reading=await get("https://api.open-meteo.com/v1/forecast?"+query,AbortSignal.any([signal,AbortSignal.timeout(6000)]));
            signal.throwIfAborted();
            if(!Number.isFinite(reading.current?.temperature_2m)||!Number.isFinite(reading.current?.weather_code))throw Error();
            weather={current:reading.current,at:Date.now(),stale:false};
            nextWeather=Date.now()+900000;
        }catch{
            if(signal.aborted){nextWeather=0;return;}
            if(weather)weather.stale=true;
        }finally{
            if(!signal.aborted){weatherPending=false;renderWeather(Date.now());}
        }
    }

    async function refresh(now,signal){
        nextStation=now+30000;
        try{
            const report=await get("/api/screensaver",AbortSignal.any([signal,AbortSignal.timeout(4500)]));
            signal.throwIfAborted();
            stationDate=new Intl.DateTimeFormat("sv-SE",{timeZone:report.timezone});
            stationDay=report.day;
            count.textContent=number(report.detected);
            countNote.textContent=t("saver.countNote");
            await updateWeather(report.weather_location,signal,now);
        }catch{
            if(!signal.aborted){
                count.textContent="—";countNote.textContent=t("saver.stationError");
                renderWeather(Date.now());
            }
        }
    }

    function wake(){
        active=Date.now();
        if(overlay.hidden)return;
        controller.abort();
        weatherPending=false;
        overlay.hidden=true;
        priorFocus?.focus({preventScroll:true});
    }
    wakeButton.onclick=wake;
    document.addEventListener("keydown",event=>{
        if(!overlay.hidden&&event.key!=="Tab"&&event.key!=="Enter"&&event.key!==" "){
            event.preventDefault();event.stopPropagation();wake();
        }else active=Date.now();
    },true);
    document.addEventListener("pointermove",wake,{passive:true});
    document.addEventListener("pointerdown",()=>active=Date.now(),{passive:true});

    function show(timestamp){
        controller=new AbortController();priorFocus=document.activeElement;nextStation=0;
        $("saver-station").textContent=settings.stationName;
        if(stationDate?.format(timestamp)!==stationDay)count.textContent="—";
        translatePage(overlay);renderWeather(timestamp);
        overlay.hidden=false;wakeButton.focus({preventScroll:true});
    }
    return {preview(){if(overlay.hidden)show(Date.now());this.tick(new Date());},tick(now){
        const timestamp=now.getTime();
        if(overlay.hidden){
            if(settings.idle<=0||timestamp-active<settings.idle*60000||!$("notification").hidden)return;
            show(timestamp);
        }
        const timeZone=settings.clockUtc?"UTC":state.timezone;
        $("saver-clock").textContent=formatDate(now,{hour:"2-digit",minute:"2-digit",hour12:settings.clockFormat==="12",timeZone});
        $("saver-date").textContent=formatDate(now,{dateStyle:"full",timeZone});
        const phase=Math.floor(timestamp/60000)%9;
        if(phase!==driftPhase){
            driftPhase=phase;
            group.style.setProperty("--idle-x",((phase%3)-1)*2+"vw");
            group.style.setProperty("--idle-y",(Math.floor(phase/3)-1)*2+"vh");
        }
        if(stationDate&&stationDate.format(now)!==stationDay&&count.textContent!=="—"){
            count.textContent="—";nextStation=0;
        }
        if(timestamp>=nextStation)void refresh(timestamp,controller.signal);
    }};
}

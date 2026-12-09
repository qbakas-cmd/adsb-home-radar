import {locale,message} from "./i18n.js";
import {el,button,section,chart,date,get,state} from "./ui.js";
import {svg,geometry} from "./plots.js";
import {identify,airlineBadge,photo} from "./airframes.js";
import {flag} from "./country-flag.js";
import {typeManufacturers} from "./type-manufacturers.js";
import {aircraftAltitude,aircraftSpeed,aircraftDistance} from "./units.js";

const missing=message("Niedostępne");
const text=v=>typeof v==="string"&&v.trim()?v.trim():missing;
const number=(v,digits=0)=>Number.isFinite(v)?v.toLocaleString(locale(),{maximumFractionDigits:digits}):missing;
const measure=(v,factor,unit,digits=0)=>Number.isFinite(v)?number(v*factor,digits)+" "+unit:missing;
const bearings=["północy","północnego wschodu","wschodu","południowego wschodu",
    "południa","południowego zachodu","zachodu","północnego zachodu"];
const alarms={"7500":"Uprowadzenie","7600":"Utrata łączności radiowej","7700":"Sytuacja awaryjna"};
const emergencies={none:"Brak zgłoszonej sytuacji",general:"Sytuacja awaryjna",lifeguard:"Lot ratunkowy",
    minfuel:"Minimalny zapas paliwa",nordo:"Brak łączności",unlawful:"Bezprawna ingerencja",downed:"Statek powietrzny w niebezpieczeństwie"};

export function alarmLabel(code){return Object.hasOwn(alarms,code)?alarms[code]:null;}

export function sidePlane(root){
    const graphic=svg(root,"svg",{class:"side-plane",viewBox:"0 0 36 24","aria-hidden":"true"});
    const body=svg(graphic,"g");
    svg(body,"path",{d:"M4 13 1 6h4l6 7h8l-5-7h4l9 7h4q4 0 4 2t-4 2h-9l-5 5h-4l4-5H8q-4 0-4-4z",fill:"currentColor"});
    return body;
}

export function vertical(plane){
    const rate=Number.isFinite(plane.baro_rate)?plane.baro_rate:plane.geom_rate;
    if(!Number.isFinite(rate))return {label:message("Brak danych"),detail:missing,mode:"unknown",angle:0};
    const sign=rate>100?"up":rate< -100?"down":"level";
    const aviation=state.units==="aviation";
    const meters=Math.round(rate*(aviation?1:.3048));
    const label=(meters>0?"+":"")+number(meters)+(aviation?" ft/min":" m/min");
    return {label,detail:label+(Number.isFinite(plane.baro_rate)?" · barometryczna":" · geometryczna"),
        mode:sign,angle:{up:-20,down:20,level:0}[sign]};
}

export function showTelemetry(root,initial,signal){
    const modal=el(root,"dialog",undefined,"flight-dialog flight-telemetry");
    modal.setAttribute("aria-label","Szczegóły samolotu");
    const request=new AbortController();
    const active=AbortSignal.any([signal,request.signal]);
    const header=el(modal,"header",undefined,"flight-telemetry-head");
    const actions=el(header,"div",undefined,"controls");
    button(actions,"Flight Replay",()=>{state.replay=initial.hex;location.hash="replay";modal.close();},"primary");
    button(actions,"PlaneSpotter",()=>{state.catalogHex=initial.hex;location.hash="spot";modal.close();});
    const close=button(actions,"Zamknij",()=>modal.close());
    const hero=el(modal,"div",undefined,"flight-hero");
    const initialId=identify(initial);
    photo(hero,initialId,{signal:active,large:true,lazy:false});
    const summary=el(hero,"div",undefined,"flight-hero-summary");
    const title=el(summary,"h2",initialId.call);
    airlineBadge(summary,initialId);
    const model=el(summary,"p");
    const heroReadings=el(summary,"div",undefined,"flight-hero-readings");
    const readings=["Wysokość barometryczna","Prędkość nad ziemią","Prędkość pionowa"].map(label=>{
        const tile=el(heroReadings,"div");
        el(tile,"span",label);
        return el(tile,"strong",missing);
    });
    const panels=el(modal,"div",undefined,"flight-telemetry-grid");
    function facts(label,names){
        const content=section(panels,label);
        const list=el(content,"dl",undefined,"flight-facts");
        const fields=names.map(name=>{el(list,"dt",name);return el(list,"dd",missing);});
        return {content,fields,update:values=>values.forEach((v,i)=>{fields[i].textContent=v;})};
    }
    const identity=facts("Identyfikacja",["Callsign","ICAO HEX","Rejestracja","Model","Producent","Operator","Kraj rejestracji"]);
    const flight=facts("Parametry lotu",["Wysokość barometryczna","Wysokość geometryczna","GS · nad ziemią",
        "IAS · wskazywana","TAS · rzeczywista","Mach","Prędkość pionowa","Track · droga nad ziemią",
        "Kierunek nosa · rzeczywisty","Kierunek nosa · magnetyczny","Współrzędne","Odległość od stacji"]);
    const weather=facts("Meteorologia samolotu",["OAT · na zewnątrz","TAT · całkowita","Prędkość wiatru","Wiatr z"]);
    const instruments=el(weather.content,"div",undefined,"flight-weather-instruments");
    const thermometer=chart(instruments,"0 0 55 100","Temperatura zewnętrzna OAT","flight-thermometer");
    svg(thermometer,"path",{d:"M21 71V18a6 6 0 0 1 12 0v53a12 12 0 1 1-12 0z",stroke:"currentColor",fill:"none"});
    svg(thermometer,"path",{d:"M37 24h7m-7 12h5m-5 12h7m-7 12h5",stroke:"currentColor",fill:"none"});
    const liquid=svg(thermometer,"line",{x1:27,x2:27,y1:80,y2:80,stroke:"#7cf8e5","stroke-width":5,"stroke-linecap":"round"});
    const bulb=svg(thermometer,"circle",{cx:27,cy:81,r:7,fill:"#7cf8e5"});
    const compass=chart(instruments,"0 0 100 100","Kompas wskazuje, skąd wieje wiatr","flight-wind");
    svg(compass,"circle",{cx:50,cy:50,r:34,stroke:"currentColor",fill:"none"});
    svg(compass,"circle",{cx:50,cy:50,r:24,stroke:"currentColor",fill:"none","stroke-opacity":.28});
    for(const [x,y,label] of [[50,12,"N"],[91,53,"E"],[50,96,"S"],[8,53,"W"]])
        svg(compass,"text",{x,y,"text-anchor":"middle",fill:"currentColor","font-size":10},label);
    const arrow=svg(compass,"path",{d:"M50 20v33m-6-6 6 6 6-6",stroke:"#7cf8e5","stroke-width":3,fill:"none"});
    el(weather.content,"small","Wartości wyznaczone przez readsb z dostępnych danych samolotu.","muted");
    const transponder=facts("Transponder",["SQUAWK","Emergency","Kategoria ADS-B","Wersja ADS-B","NIC","NACp","SIL"]);
    const internet=initial.observation_source==="internet"||state.mode==="INTERNET";
    const radio=facts(internet?"Źródło pozycji":"Odbiór radiowy",["RSSI","Wiadomości","Od ostatniej wiadomości","Od ostatniej pozycji","Źródło danych"]);
    const gauge=el(radio.content,"div",undefined,"flight-rssi");
    gauge.setAttribute("role","meter");gauge.setAttribute("aria-valuemin","-50");
    gauge.setAttribute("aria-valuemax","0");gauge.setAttribute("aria-label","Orientacyjna siła sygnału RSSI");
    const bars=Array.from({length:10},(_,i)=>{
        const bar=el(gauge,"span");
        bar.style.setProperty("--bar-height",(i+1)*10+"%");bar.setAttribute("aria-hidden","true");return bar;
    });
    const history=facts("Historia stacji",["Pierwsza obserwacja","Ostatnia obserwacja","Przeloty łącznie"]);
    get("/api/gallery?hex="+encodeURIComponent(initial.hex),AbortSignal.any([active,AbortSignal.timeout(6000)]))
        .then(data=>{
            if(active.aborted)return;
            const row=data.rows[0];
            if(row)history.update([row.first?date(row.first):missing,row.last?date(row.last):missing,number(row.sessions)]);
        }).catch(()=>{});
    const closeOnAbort=()=>modal.close();
    signal.addEventListener("abort",closeOnAbort,{once:true});
    modal.addEventListener("close",()=>{request.abort();signal.removeEventListener("abort",closeOnAbort);modal.remove();},{once:true});
    modal.showModal();close.focus();
    function update(plane){
        if(active.aborted||!modal.open)return;
        const id=identify(plane);
        const hasPosition=Number.isFinite(plane.lat)&&Number.isFinite(plane.lon);
        const angle=Number.isFinite(plane.wd)?((plane.wd%360)+360)%360:null;
        const alarm=alarmLabel(plane.squawk);
        title.textContent=id.call;
        model.textContent=[id.model||id.type,id.registration,id.hex.toUpperCase()].filter(Boolean).join(" · ");
        const maker=plane.manufacturer||(Object.hasOwn(typeManufacturers,id.type)?typeManufacturers[id.type]:null);
        identity.fields[4].title=!plane.manufacturer&&maker?"Źródło: wykaz typu ICAO "+id.type:"";
        const formatted=(format,input)=>Number.isFinite(input)?format(input):missing;
        const alt=plane.alt_baro==="ground"?"Na ziemi":formatted(aircraftAltitude,plane.alt_baro);
        const speed=formatted(aircraftSpeed,plane.gs),rate=vertical(plane);
        [alt,speed,rate.label].forEach((result,index)=>readings[index].textContent=result);
        identity.update([text(plane.flight),id.hex.toUpperCase(),text(id.registration),text(id.model||id.type),
            text(maker),text(id.operator),text(plane.country)]);
        flag(identity.fields[6],plane.country_code);
        flight.update([alt,
            formatted(aircraftAltitude,plane.alt_geom),speed,formatted(aircraftSpeed,plane.ias),
            formatted(aircraftSpeed,plane.tas),number(plane.mach,3),rate.detail,
            measure(plane.track,1,"°",1),measure(plane.true_heading,1,"°",1),measure(plane.mag_heading,1,"°",1),
            hasPosition?plane.lat.toFixed(5)+"°, "+plane.lon.toFixed(5)+"°":missing,
            hasPosition?aircraftDistance(geometry(state.site,plane).km):missing]);
        weather.update([measure(plane.oat,1,"°C",1),measure(plane.tat,1,"°C",1),measure(plane.ws,1.852,"km/h"),
            angle===null?missing:number(angle)+"° · z "+bearings[Math.round(angle/45)%8]]);
        arrow.setAttribute("visibility",angle===null?"hidden":"visible");
        arrow.setAttribute("transform","rotate("+(angle??0)+" 50 50)");
        const oat=Number.isFinite(plane.oat);
        liquid.setAttribute("visibility",oat?"visible":"hidden");
        bulb.setAttribute("visibility",oat?"visible":"hidden");
        if(oat)liquid.setAttribute("y2",70-52*Math.max(0,Math.min(1,(plane.oat+80)/130)));
        transponder.update([alarm?plane.squawk+" · "+alarm:text(plane.squawk),emergencies[plane.emergency]||text(plane.emergency),
            text(plane.category),number(plane.version),number(plane.nic),number(plane.nac_p),
            Number.isFinite(plane.sil)?number(plane.sil)+({perhour:" · na godzinę",persample:" · na próbkę"}[plane.sil_type]??""):missing]);
        transponder.fields[0].classList.toggle("flight-squawk-alert",Boolean(alarm));
        radio.update([measure(plane.rssi,1,"dBFS",1),number(plane.messages),measure(plane.seen,1,"s",1),
            measure(plane.seen_pos,1,"s",1),internet?[state.provider?.name,plane.type].filter(Boolean).join(" · "):text(plane.type)]);
        gauge.hidden=!Number.isFinite(plane.rssi);
        if(!gauge.hidden){
            const level=Math.max(-50,Math.min(0,plane.rssi));
            gauge.setAttribute("aria-valuenow",level);
            gauge.setAttribute("aria-valuetext",number(plane.rssi,1)+" dBFS");
            bars.forEach((bar,i)=>bar.classList.toggle("lit",i<Math.round((level+50)/5)));
        }
    }
    update(initial);
    return update;
}

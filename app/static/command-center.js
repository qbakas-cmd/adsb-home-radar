import {message} from "./i18n.js";
import {el,button,link,chart,value,get,state,settings,set,select,favorite} from "./ui.js";
import {scope,targets,geometry,altitude,color,svg,planePath,directions} from "./plots.js";
import {identify,airlineBadge,photo} from "./airframes.js";
import {radarCard} from "./visual-views.js";
import {flightRoute,observationKey,countryLabel,routeLabels,fr24,diagnostics} from "./flight-route.js";
import {alarmLabel,showTelemetry,sidePlane,vertical} from "./flight-telemetry.js";
import {motion,validFix} from "./radar-motion.js";
import {flag} from "./country-flag.js";
import {aircraftAltitude,aircraftSpeed,aircraftDistance} from "./units.js";

const paths={
    radar:"M12 12 20 4 M3 12a9 9 0 1 0 9-9 M7 12a5 5 0 1 0 5-5",
    plane:"M22 3c-2-2-5 0-7 2l-3 3-7-2-3 2 6 4-3 4H2v2l4 1 1 3h2v-3l4-3 4 6 2-3-2-7 3-3c2-2 4-5 2-6z",
    layers:"M12 2 2 7l10 5 10-5z M2 12l10 5 10-5 M2 17l10 5 10-5",
    antenna:"M12 11 7 22m5-11 5 11m-8-4h6 M9 15h6 M9 11a4 4 0 1 1 6 0 M5 13a8 8 0 1 1 14 0",
    trophy:"M7 3h10v5a5 5 0 0 1-10 0z M7 5H3v2a4 4 0 0 0 4 4 M17 5h4v2a4 4 0 0 1-4 4 M12 13v7m-5 1h10",
    altitude:"M2 19 9 7l4 6 3-3 6 9z M7 11l2 2 2-2",
    speed:"M3 19a9 9 0 1 1 18 0 M12 17l4-5 M6 16l2 1m10-1-2 1 M12 8v2",
    distance:"M3 21 21 3m-7 0h7v7M3 14v7h7",
    heading:"M3 11 22 3l-8 19-2-9z",
    play:"M7 3 21 12 7 21z",
    pin:"M12 22c4-5 8-9 8-13a8 8 0 0 0-16 0c0 4 4 8 8 13z M12 6a3 3 0 1 0 0 6 3 3 0 1 0 0-6",
    star:"m12 2 3 7 7 .5-5.3 5 1.7 7-6.4-3.8-6.4 3.8 1.7-7L2 9.5 9 9z"
};
function icon(parent,name,cls="command-icon"){
    const node=svg(parent,"svg",{class:cls,viewBox:"0 0 24 24","aria-hidden":true});
    svg(node,"path",{d:paths[name],fill:"none",stroke:"currentColor","stroke-width":1.55,
        "stroke-linecap":"round","stroke-linejoin":"round"});
    return node;
}
function action(root,label,name,run,cls){
    const b=button(root,undefined,run,cls);icon(b,name);el(b,"span",label);return b;
}
const integer=new Intl.NumberFormat("pl-PL");
const count=v=>Number.isFinite(v)?integer.format(v):"—";
const km=aircraftDistance;
const record=(root,name,label)=>{
    const row=el(root,"div",undefined,"cc-record");icon(row,name);el(row,"span",label);
    return el(row,"strong","—");
};
function bars(root,css,label){
    const drawing=chart(root,"0 0 240 50",label,css);
    drawing.setAttribute("preserveAspectRatio","none");
    const bars=[];
    for(let i=0;i<24;i++)bars.push(svg(drawing,"rect",{x:i*10,y:49,width:6,height:0,rx:.5}));
    return values=>{
        const largest=Math.max(1,...values);
        bars.forEach((rect,i)=>{
            const height=values[i]?5+43*values[i]/largest:0;
            rect.setAttribute("y",49-height);rect.setAttribute("height",height);
        });
    };
}

function hourlyTraffic(root){
    const wrapper=el(root,"div",undefined,"cc-activity-wrap");
    const drawing=chart(wrapper,"0 0 240 50","Samoloty z pozycją w ostatnich 24 godzinach","cc-activity-bars");
    drawing.setAttribute("preserveAspectRatio","none");
    drawing.setAttribute("aria-hidden","true");
    const interactions=el(wrapper,"div",undefined,"cc-activity-hits");
    const empty=el(wrapper,"small","","cc-activity-empty");empty.hidden=true;
    const times=el(wrapper,"div",undefined,"cc-activity-times");
    const tooltip=el(wrapper,"div",undefined,"cc-traffic-tooltip");tooltip.hidden=true;
    const columns=Array.from({length:24},(_,i)=>{
        const gap=svg(drawing,"rect",{x:i*10,y:1,width:10,height:48});
        const bar=svg(drawing,"rect",{x:i*10+2,y:49,width:6,height:0,rx:1,class:"traffic-bar"});
        const hit=el(interactions,"button",undefined,"traffic-hit");hit.type="button";
        const show=()=>{tooltip.textContent=hit.getAttribute("aria-label");tooltip.hidden=false;};
        const hide=()=>{if(document.activeElement!==hit&&!hit.matches(":hover"))tooltip.hidden=true;};
        hit.addEventListener("pointerenter",show);hit.addEventListener("focus",show);
        hit.addEventListener("pointerleave",hide);hit.addEventListener("blur",()=>{if(!hit.matches(":hover"))tooltip.hidden=true;});
        return {gap,bar,hit};
    });
    return (hours,zone)=>{
        if(!hours?.length)return;
        const hour=new Intl.DateTimeFormat("pl-PL",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
        const date=new Intl.DateTimeFormat("pl-PL",{timeZone:zone,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",timeZoneName:"short"});
        const max=Math.max(1,...hours.map(h=>h.count));
        times.replaceChildren();
        empty.hidden=hours.some(h=>h.count>0);empty.textContent=hours.every(h=>h.quality==="online")?"0 samolotów z pozycją":"Brak zapisanych pozycji w oknie 24 h";
        hours.forEach(({at,count,quality},i)=>{
            const {gap,bar,hit}=columns[i];
            const height=count?Math.max(5,47*count/max):quality==="online"?2:0;
            bar.setAttribute("height",height);bar.setAttribute("y",49-height);
            gap.setAttribute("class",quality==="offline"?"traffic-offline":quality==="missing"?"traffic-gap":"traffic-online");
            const status=quality==="offline"?" · Przerwa w połączeniu ze źródłem":quality==="missing"?" · Brak pełnych danych":"";
            hit.setAttribute("aria-label",date.format(at*1000)+" · Samoloty z pozycją: "+(count||quality==="online"?count:"—")+status);
            el(times,"span",hour.format(at*1000));
        });
    };
}

function receiverGraphic(root){
    const mark=svg(root,"svg",{class:"cc-receiver-figure",viewBox:"0 0 96 62","aria-hidden":true});
    const d=svg(mark,"defs"), gradient=svg(d,"linearGradient",{id:"sdr-housing",x1:"0",y1:"0",x2:"0",y2:"1"});
    svg(gradient,"stop",{offset:"0%","stop-color":"#6c8c9a"});
    svg(gradient,"stop",{offset:"37%","stop-color":"#324956"});
    svg(gradient,"stop",{offset:"100%","stop-color":"#122631"});
    svg(mark,"rect",{x:5,y:9,width:86,height:44,rx:9,fill:"#062433",stroke:"#257082"});
    svg(mark,"path",{d:"M15 27 23 20h49l5 8v15H15Z",fill:"url(#sdr-housing)",stroke:"#476876"});
    svg(mark,"path",{d:"M17 29h58M19 41h54",stroke:"#0b1c28",opacity:.8});
    svg(mark,"rect",{x:77,y:31,width:7,height:7,rx:1,fill:"#c7a46d"});
    svg(mark,"circle",{cx:22,cy:34,r:1.75,fill:"#49fcb8"});
}
function telemetry(root,footer,signal){
    const column=el(root,"aside",undefined,"cc-telemetry");
    function card(name,label,cls){
        const p=el(column,"section",undefined,"cc-tile "+(cls||""));
        const title=el(p,"div",undefined,"cc-tile-title");if(name)icon(title,name);
        const heading=el(title,"h2",label);
        return {p,title,heading};
    }
    const internet=state.mode==="INTERNET";
    const receiver=card(null,internet?"Dostawca danych":"Odbiornik","cc-receiver");
    const light=el(null,"i",undefined,"cc-light");receiver.title.prepend(light);
    const hardware=el(receiver.p,"div",undefined,"cc-device");
    if(internet)icon(hardware,"layers");else receiverGraphic(hardware);
    const deviceCopy=el(hardware,"div");
    if(internet)link(deviceCopy,state.provider?.name||"Dostawca",state.provider?.homepage||"#","cc-provider");
    else el(deviceCopy,"strong",settings.receiverLabel||"Odbiornik ADS-B");
    const last=el(deviceCopy,"small","Oczekiwanie na dane");
    const traffic=card("plane","Ruch na żywo","cc-live");
    const large=icon(traffic.p,"plane","cc-tile-watermark");
    large.setAttribute("viewBox","0 0 24 24");
    const line=el(traffic.p,"div",undefined,"cc-volume");
    const active=el(line,"strong","—");el(line,"span","samoloty w zasięgu");
    const today=card("layers","Dzisiejsza aktywność","cc-today");
    const todayCount=el(today.p,"strong","—","cc-count is-amber");el(today.p,"small","wykrytych samolotów");
    const mini=bars(today.p,"cc-mini-bars","Ruch w ciągu ostatnich 24 godzin");
    const reach=card(internet?"radar":"antenna",internet?"Promień obserwacji":"Zasięg stacji","cc-reach");
    const limit=el(reach.p,"strong","—","cc-count");
    const rangeQuality=el(reach.p,"small","","cc-range-quality");
    const aim=svg(reach.p,"svg",{class:"cc-range-decor",viewBox:"-42 -42 84 84","aria-hidden":"true"});
    for(const radius of [10,23,36])svg(aim,"circle",{r:radius,fill:"none",stroke:"#21cbd6","stroke-width":.6});
    svg(aim,"path",{d:"M-36 0h72M0-36v72",stroke:"#2da2b0","stroke-width":.55});
    svg(aim,"circle",{r:3,fill:"#53f9ed"});
    const records=card("trophy","Rekordy dnia","cc-records");
    const highest=record(records.p,"altitude","Najwyżej"),fastest=record(records.p,"speed","Najszybciej"),
        closest=record(records.p,"distance","Najbliżej");
    function countsBlock(name,title){
        const block=el(footer,"section",undefined,"cc-footer-block");
        const header=el(block,"h2");icon(header,name);el(header,"span",title);
        const metrics=el(block,"div",undefined,"cc-footer-values");
        return ["Samoloty","Typy samolotów","Przewoźnicy"].map(label=>{
             const entry=el(metrics,"div");const value=el(entry,"strong","—");el(entry,"small",label);return value;
        });
    }
    const dailyValues=countsBlock("plane","Dzisiaj w eterze"), totalValues=countsBlock("layers","Moja kolekcja");
    const activity=el(footer,"section",undefined,"cc-footer-block cc-footer-activity");
    el(activity,"h2","Ruch (ostatnie 24 h)");
    const activityBars=hourlyTraffic(activity);
    const timing=internet?el(deviceCopy,"small","","cc-provider-timing"):null;
    const sourceDetail=el(deviceCopy,"small","","cc-source-detail");
    let known=false,schedule=null,fetched=null;
    function countdown(){
        if(!timing||!schedule)return;
        const now=schedule.at+(performance.now()-schedule.local)/1000;
        timing.textContent=(fetched?"Wiek "+Math.max(0,Math.floor(now-fetched))+" s · ":"")+
            "Interwał "+schedule.interval+" s · "+(schedule.due>now?"za "+Math.ceil(schedule.due-now)+" s":"oczekiwanie na pobranie");
    }
    const clock=internet?setInterval(countdown,1000):null;
    signal.addEventListener("abort",()=>clearInterval(clock),{once:true});
    async function read(){
        try{
            const payload=await get("/api/radar-summary",AbortSignal.any([signal,AbortSignal.timeout(6500)]));
            if(signal.aborted)return;
            known=true;
            if(payload.schedule){schedule={...payload.schedule,local:performance.now()};fetched=payload.receiver.last_success;countdown();}
            const connection=payload.source_state;
            const labels={first:"Oczekiwanie na pierwszą migawkę",online:"Dostawca online",empty:"Migawka bez samolotów",
                stale:"Nieaktualne pozycje",quota:"Ograniczenie API",connection:"Błąd połączenia",write:"Błąd zapisu danych"};
            receiver.heading.textContent=message(internet?(labels[connection]||"Stan nieznany"):
                (payload.receiver.error?"Brak sygnału":"Odbiornik online"));
            receiver.heading.title=payload.receiver.error||"";
            if(timing)timing.title=receiver.heading.title;
            sourceDetail.textContent=internet?(connection==="first"?"Próba zgodna z harmonogramem dostawcy":(["online","empty","stale"].includes(connection)?"":payload.receiver.error||"")):
                Number.isFinite(payload.receiver.messages)?count(payload.receiver.messages)+" wiadomości ADS-B":"";
            light.classList.toggle("connected",internet?["online","empty"].includes(connection):!payload.receiver.error);
            last.textContent=payload.receiver.last_success
                ?(internet?"Pobrano · ":"Ostatni zapis · ")+new Date(payload.receiver.last_success*1000).toLocaleTimeString("pl-PL",{timeStyle:"short",timeZone:payload.traffic_timezone})
                :"Oczekiwanie na zapis";
            todayCount.textContent=count(payload.detected);
            highest.textContent=aircraftAltitude(payload.highest);
            fastest.textContent=aircraftSpeed(payload.fastest);
            closest.textContent=km(payload.closest);
            limit.textContent=internet?km(state.radius):km(payload.range);
            rangeQuality.textContent=internet?"INTERNET · ODbL 1.0":payload.range==null?"":({suspect:"Podejrzana pozycja",consistent:"Spójny ślad",unknown:"Bez weryfikacji"})[payload.range_quality]||"";
            rangeQuality.dataset.quality=payload.range_quality||"";
            if(!internet&&payload.recorded_range_quality==="suspect")rangeQuality.title="Podejrzany zapis: "+km(payload.recorded_range)+" · zobacz Rekordy";
            [payload.detected,payload.models,payload.airlines].forEach((v,i)=>dailyValues[i].textContent=count(v));
            [payload.collection.airframes,payload.collection.model||0,payload.collection.airline||0].forEach((v,i)=>totalValues[i].textContent=count(v));
            mini(payload.traffic_hours.map(row=>row.count));activityBars(payload.traffic_hours,payload.traffic_timezone);
        }catch{}
    }
    void read();
    const timer=setInterval(read,internet?10000:30000);
    signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
    return qty=>{
        active.textContent=state.connected||state.snapshotStale?count(qty):"—";
        traffic.heading.textContent=message(state.snapshotStale?"Ostatnia migawka":"Ruch na żywo");
        if(state.connected!==undefined){
            if(!internet)receiver.heading.textContent=message(state.connected?"Odbiornik online":"Brak sygnału");
            if(!internet)light.classList.toggle("connected",Boolean(state.connected));
        }else if(!known)receiver.heading.textContent="Łączenie z odbiornikiem";
    };
}

function routePanel(root,signal){
    const panel=el(root,"section",undefined,"cc-flight-route");
    const bar=el(panel,"div",undefined,"cc-route-topline");
    const title=el(bar,"h3","Brak danych o trasie");
    const content=el(panel,"div");
    const foot=el(panel,"div",undefined,"cc-route-foot");
    let last="", next=0, busy=false;
    function airport(row,airport,label){
        const end=el(row,"div",undefined,"cc-route-airport");
        el(end,"small",label);
        const code=el(end,"strong",airport.iata||airport.icao||"—");
        code.title=airport.name||"";
        if(!airport.iata&&airport.icao)el(end,"small","ICAO","route-code-system");
        el(end,"span",airport.city||airport.name||"Miasto niedostępne");
        el(end,"small",countryLabel(airport)||"Państwo niedostępne");
    }
    function render(report,plane){
        content.replaceChildren();foot.replaceChildren();
        const status=report?.status||"unavailable";
        title.textContent=message(routeLabels[status]);
        panel.classList.toggle("cc-route-warning",status==="conflict");
        if(report?.route){
            const row=el(content,"div",undefined,"cc-route-airports");
            airport(row,report.route.origin,"Wylot");
            sidePlane(el(row,"div",undefined,"cc-route-plane"));
            airport(row,report.route.destination,"Przylot");
            if(report.route.stops?.length)el(content,"small","Przez "+report.route.stops.map(p=>p.iata||p.icao||"—").join(", "),"muted");
        }
        if(report?.updated_at){
            const time=new Date(report.updated_at*1000).toISOString().slice(11,16)+" UTC";
            const sources=report.source||report.diagnostics.map(p=>p.source).join(" / ");
            el(foot,"small",[sources,time].filter(Boolean).join(" · "),"muted");
        }
        fr24(foot,plane);
        if(report?.diagnostics.length)button(foot,"Diagnostyka",()=>diagnostics(root,report,signal),"plain-link");
    }
    return async plane=>{
        const key=observationKey(plane),now=Date.now();
        if(key!==last){last=key;next=0;busy=false;render(null,plane);}
        if(busy||now<next||!plane.route_session)return;
        busy=true;next=now+25000;
        try{
            const report=await flightRoute(plane,signal);
            if(signal.aborted||key!==last)return;
            if(report?.pending){next=Date.now()+5000;return;}
            if(!report||report.session===plane.route_session)render(report,plane);
        }catch{if(!signal.aborted&&key===last)render(null,plane);}
        finally{if(key===last)busy=false;}
    };
}

function selected(root,signal){
    const p=el(root,"section",undefined,"cc-aircraft");
    const identity=el(p,"div",undefined,"cc-aircraft-content");
    const list=el(p,"div",undefined,"cc-track-list");
    const switcher=el(p,"div",undefined,"cc-aircraft-switch");
    let redrawList;
    let listMode=false, lastHex="", lastIdentity="", metrics=[], cardAbort, amount=0;
    let verticalCell, silhouette, rateText, squawk, updateDetails, detailsHex, currentPlane, updateRoute;
    const show=button(switcher,"Ruch w zasięgu",()=>{
        listMode=!listMode;
        sync();
        if(listMode)redrawList?.();
    },"cc-subtle");
    function sync(){
        list.hidden=!listMode;identity.hidden=listMode;
        show.textContent=listMode?"Karta samolotu":"Ruch w zasięgu · "+amount;
        show.setAttribute("aria-expanded",listMode);
    }
    function render(plane){
        currentPlane=plane;
        const next=plane?.hex||"";
        const key=plane?[plane.desc,plane.r,plane.flight,plane.operator,plane.airline,plane.t,plane.country_code,plane.route_session].join("|"):"";
        if(lastHex!==next||lastIdentity!==key||!identity.children.length){
            lastHex=next;lastIdentity=key;
            cardAbort?.abort();cardAbort=new AbortController();
            const render=AbortSignal.any([signal,cardAbort.signal]);
            identity.replaceChildren();metrics=[];updateRoute=null;
            if(!plane){
                const empty=el(identity,"div",undefined,"cc-aircraft-empty");
                icon(empty,"plane");
                el(empty,"h2","Wybierz samolot");
                el(empty,"p","Po wybraniu znacznika pojawią się zdjęcie i parametry lotu.","muted");
                return;
            }
            const id=identify(plane);
            const mast=el(identity,"div",undefined,"cc-aircraft-mast");
            el(mast,"h2",id.call);
            squawk=el(mast,"span",undefined,"flight-squawk-alert");squawk.hidden=true;
            let star=null, mainStar=null;
            async function toggle(){
                if(star.disabled)return;star.disabled=true;mainStar.disabled=true;
                try{await favorite(plane.hex);mark();}catch{}finally{star.disabled=false;mainStar.disabled=false;}
            }
            function mark(){
                const on=state.favorites.has(plane.hex);
                [star,mainStar].forEach(b=>b.setAttribute("aria-pressed",on));
                mainStar.lastChild.textContent=on?"Ulubiony":"Do ulubionych";
            }
            if(!plane.demo){
                star=button(mast,undefined,toggle,"cc-aircraft-star");
                icon(star,"star");star.setAttribute("aria-label","Zmień status ulubionego");
            }
            const org=el(identity,"div",undefined,"cc-aircraft-org");icon(org,"plane");
            airlineBadge(org,id);if(!id.operator)el(org,"span","Przewoźnik nieustalony","muted");
            if(plane.observation_source==="internet")el(identity,"small","Pozycja · "+(state.provider?.name||"INTERNET"),"cc-position-source");
            if(!plane.demo)photo(identity,id,{lazy:false,large:true,signal:render});
            const modelRow=el(identity,"div",undefined,"cc-model");icon(modelRow,"plane");
            const labels=el(modelRow,"div");
            const model=el(labels,"h3",id.model||id.type||"Model nierozpoznany");
            const sub=el(labels,"p",undefined,"cc-registration");
            function registration(details){
                sub.replaceChildren();
                if(plane.country_code){
                    const country=el(sub,"span");country.title=plane.country;
                    country.setAttribute("aria-label",plane.country);flag(country,plane.country_code);
                }
                el(sub,"span",[details.registration,details.type,id.hex.toUpperCase()].filter(Boolean).join(" · "));
            }
            registration(id);
            if(!plane.demo&&(!id.model||!id.registration)){
                get("/aircraft-db/aircraft/"+plane.hex,AbortSignal.any([render,AbortSignal.timeout(4000)])).then(data=>{
                    if(!model.isConnected)return;
                    const detail=identify(data,plane);
                    model.textContent=detail.model||detail.type||model.textContent;
                    registration(detail);
                }).catch(()=>{});
            }
            if(!plane.demo)updateRoute=routePanel(identity,render);
            const panel=el(identity,"div",undefined,"cc-metrics");
            for(const [name,label] of [["altitude","Wysokość"],["speed","Prędkość"],["distance","Odległość"],["heading","Kierunek"]]){
                const cell=el(panel,"div");icon(cell,name);const copy=el(cell,"div");el(copy,"span",label);
                metrics.push(el(copy,"strong","—"));
            }
            verticalCell=el(panel,"div",undefined,"cc-vertical");
            silhouette=sidePlane(verticalCell);
            el(verticalCell,"span","Prędkość pionowa");
            rateText=el(verticalCell,"strong","—");
            if(!plane.demo){
                const buttons=el(identity,"div",undefined,"cc-aircraft-actions");
                mainStar=action(buttons,"Do ulubionych","star",toggle,"cc-main-star");
                action(buttons,"Odtwórz","play",()=>{state.replay=plane.hex;location.hash="replay";});
                action(buttons,"Karta","pin",()=>{
                    if(!currentPlane||currentPlane.hex!==plane.hex)return;
                    detailsHex=plane.hex;
                    updateDetails=showTelemetry(root,currentPlane,signal);
                });
                mark();
            }
        }
        if(!plane||!metrics.length)return;
        const h=Number(plane.track);
        const track=Number.isFinite(h)&&plane.track!==null
            ?directions[Math.round(h/45)%8]+" ("+Math.round(h)+"°)":"—";
        const data=[plane.alt_baro==="ground"?"Na ziemi":aircraftAltitude(Number.isFinite(plane.alt_baro)?plane.alt_baro:plane.alt_geom),
            aircraftSpeed(plane.gs),aircraftDistance(geometry(state.site,plane).km),track];
        metrics.forEach((field,i)=>field.textContent=data[i]);
        const rate=vertical(plane);
        verticalCell.dataset.rate=rate.mode;rateText.textContent=rate.label;
        silhouette.setAttribute("transform","rotate("+rate.angle+" 18 12)");
        const alarm=alarmLabel(plane.squawk);
        squawk.hidden=!alarm;squawk.textContent=alarm?plane.squawk:"";squawk.title=alarm||"";
        updateRoute?.(plane);
        if(detailsHex===plane.hex)updateDetails?.(plane);
    }
    function update(shown,plane,choose){
        amount=shown.length;sync();render(plane);
        redrawList=()=>update(shown,plane,choose);
        const scroll=list.scrollTop, focus=document.activeElement?.dataset?.track;
        list.replaceChildren();
        if(listMode)for(const target of shown){
            const b=button(list,undefined,()=>{listMode=false;choose(target.hex);},"track cc-track");
            b.dataset.track=target.hex;
            b.setAttribute("aria-pressed",target.hex===state.selected);
            const node=svg(b,"svg",{class:"icon",viewBox:"-12 -12 24 24","aria-hidden":true});
            svg(node,"path",{d:planePath,fill:color(target),transform:"rotate(35)"});
            const side=el(b,"span");el(side,"strong",target.flight||target.hex.toUpperCase());
            el(side,"small",[target.t,value(altitude(target),1,"m")].filter(Boolean).join(" · "));
            el(b,"small",km(geometry(state.site,target).km),"mono");
            if(focus===target.hex)b.focus({preventScroll:true});
        }
        if(!shown.length)el(list,"p","Brak samolotów w zasięgu.","muted");
        list.scrollTop=scroll;
    }
    signal.addEventListener("abort",()=>cardAbort?.abort(),{once:true});
    return update;
}
export function radar(root,signal){
    const composition=el(root,"div",undefined,"cc-composition");
    const main=el(composition,"div",undefined,"cc-main");
    const footer=el(composition,"footer",undefined,"cc-footer");
    const station=telemetry(main,footer,signal);
    const stage=el(main,"section",undefined,"cc-scope stage");
    const plot=chart(stage,"-277 -277 554 554","Radar z rzeczywistym podkładem geograficznym","cc-radar-svg");
    const controls=el(stage,"div",undefined,"cc-scope-controls");
    const internet=state.mode==="INTERNET";
    let range=internet?state.radius:settings.range;
    const scales=internet?[25,50,100,150,200,300,400].filter(km=>km<=state.radius):[20,50,100,200,400];
    select(controls,"Skala",scales.map(km=>[km,km+" km"]),range,n=>{
        range=Number(n);if(!internet)set("range",range);draw();update();
    });
    let floatingEnabled=Boolean(settings.radarFloating);
    const compact=button(controls,"⌖",()=>{
        floatingEnabled=!floatingEnabled;set("radarFloating",floatingEnabled);compact.setAttribute("aria-pressed",floatingEnabled);update();
    },"cc-scope-pin");
    compact.title="Karta pływająca";compact.setAttribute("aria-label","Karta pływająca");
    compact.setAttribute("aria-pressed",floatingEnabled);
    const demo=button(controls,"Zakończ DEMO",()=>state.stopDemo?.(),"cc-subtle");demo.hidden=true;
    const sources=el(stage,"div",undefined,"cc-map-credit");
    link(sources,"Natural Earth","https://www.naturalearthdata.com/","").target="_blank";
    if(settings.radarTiles)link(sources,"© OpenStreetMap contributors","https://www.openstreetmap.org/copyright","").target="_blank";
    const floating=radarCard(stage,plot,signal);
    const identity=selected(main,signal);
    let drawing,cycleAt=0,nodes,lastFrame=0,frameId;
    const fixes=new Map();
    const hint=el(stage,"output","","radar-fix-hint");hint.hidden=true;
    hint.onclick=()=>hint.hidden=true;
    const cycle=button(controls,"Auto",()=>{set("radarCycle",!settings.radarCycle);cycleAt=0;update();},"cc-subtle");
    cycle.setAttribute("aria-label","Automatyczna prezentacja samolotów");
    const draw=()=>drawing=scope(plot,state.site,range,settings.rotation,settings.cities);
    function choose(hex){
        state.selected=hex;state.autoSelected="";state.autoNext=Date.now()+45000;cycleAt=Date.now()+20000;update();
    }
    function update(){
        const live=state.aircraft.map(p=>({p,km:geometry(state.site,p).km})).filter(x=>x.km<=range).sort((a,b)=>a.km-b.km);
        station(live.length);
        const shown=live.slice(0,200).map(({p})=>p);
        if(state.demoPlane&&geometry(state.site,state.demoPlane).km<=range)shown.push(state.demoPlane);
        demo.hidden=!state.demoPlane;
        if(!shown.some(p=>p.hex===state.selected)&&!live.some(({p})=>p.hex===state.selected))state.selected=state.kiosk?"":(shown[0]?.hex||"");
        cycle.setAttribute("aria-pressed",settings.radarCycle);
        if(settings.radarCycle&&!state.kiosk&&shown.length&&Date.now()>=cycleAt){
            cycleAt=Date.now()+14000;
            const idx=shown.findIndex(p=>p.hex===state.selected);
            state.selected=shown[(idx+1)%shown.length].hex;
        }
        const plane=shown.find(p=>p.hex===state.selected)||live.find(({p})=>p.hex===state.selected)?.p;
        const trails=state.demoPlane?new Map([...state.trails,[state.demoPlane.hex,state.demoTrail]]):state.trails;
        nodes=targets(drawing,plane&&!shown.includes(plane)?[...shown.slice(0,199),plane]:shown,trails,state.selected,settings.rotation,range,choose);
        const now=Date.now()/1000;
        for(const [hex,node] of nodes){
            const p=node.plane;
            if(!validFix(p))continue;
            const old=fixes.get(hex);
            if(!old||p.position_at>old.fix.position_at+.2){
                fixes.set(hex,{fix:p,received:now,prior:old?.display});
            }
        }
        for(const hex of fixes.keys())if(!nodes.has(hex))fixes.delete(hex);
        paint(now);
        identity(live.map(({p})=>p).concat(shown.filter(p=>p.demo)),plane,choose);
        stage.classList.toggle("cc-spotlight",Boolean(plane&&state.kiosk&&state.autoSelected===plane.hex));
        floating(floatingEnabled?plane:null);
    }
    draw();update();
    function paint(now){
        for(const [hex,node] of nodes||[]){
            const item=fixes.get(hex);if(!item)continue;
            if(node.drawn&&item.display?.age>25&&now-item.received>3)continue;
            const p=settings.smoothRadar?motion(item.fix,now,item.prior,item.received):{...item.fix,course:item.fix.track||0,age:now-item.fix.position_at};
            const [x,y,km]=drawing.position(p);
            if(!Number.isFinite(x)||km>range)continue;
            item.display=p;
            const transform="translate("+x.toFixed(2)+" "+y.toFixed(2)+")";
            const heading="rotate("+Math.round(p.course-settings.rotation)+") scale(.88)";
            const stale=p.age>25||state.snapshotStale;
            const key=[transform,heading,stale,p.estimated].join("|");
            if(node.drawn===key)continue;
            node.drawn=key;
            node.marker.setAttribute("transform",transform);
            node.symbol.setAttribute("transform",heading);
            node.marker.classList.toggle("radar-stale",stale);
            node.marker.setAttribute("aria-label",(node.plane.flight||hex)+(stale?" · nieaktualna pozycja":""));
            if(node.forecast){
                node.forecast.setAttribute("x2",x);node.forecast.setAttribute("y2",y);
                node.forecast.setAttribute("visibility",p.estimated?"visible":"hidden");
            }
        }
    }
    function animate(frame){
        if(signal.aborted)return;
        if(!document.hidden&&frame-lastFrame>=42){lastFrame=frame;if(settings.smoothRadar)paint(Date.now()/1000);}
        frameId=requestAnimationFrame(animate);
    }
    frameId=requestAnimationFrame(animate);
    signal.addEventListener("abort",()=>cancelAnimationFrame(frameId),{once:true});
    const trailsReady=AbortSignal.any([signal,AbortSignal.timeout(4500)]);
    get("/api/radar-trails",trailsReady).then(history=>{
        if(trailsReady.aborted)return;
        for(const [hex,points] of Object.entries(history)){
            const combined=[...points,...(state.trails.get(hex)||[])];
            state.trails.set(hex,combined.filter((p,i)=>!i||p.lat!==combined[i-1].lat||p.lon!==combined[i-1].lon).slice(-18));
        }
        update();
    }).catch(()=>{});
    return update;
}

import {el,chart,state,metadata} from "./ui.js";
import {svg,planePath} from "./plots.js";
import {typeModels} from "./type-manufacturers.js";

const carriers={
    LOT:["LOT Polish Airlines","lot.com"], DLH:["Lufthansa","lufthansa.com"],
    RYR:["Ryanair","ryanair.com"], RYS:["Buzz","ryanair.com"], WZZ:["Wizz Air","wizzair.com"],
    WMT:["Wizz Air Malta","wizzair.com"], KLM:["KLM","klm.com"], AFR:["Air France","airfrance.com"],
    EZY:["easyJet","easyjet.com"], BAW:["British Airways","britishairways.com"],
    FIN:["Finnair","finnair.com"], SAS:["SAS","flysas.com"], SWR:["SWISS","swiss.com"],
    AUA:["Austrian Airlines","austrian.com"], UPS:["UPS Airlines","ups.com"], FDX:["FedEx","fedex.com"],
    TAP:["TAP Air Portugal","flytap.com"], EWG:["Eurowings","eurowings.com"],
    TVS:["Smartwings","smartwings.com"], THY:["Turkish Airlines","turkishairlines.com"],
    UAE:["Emirates","emirates.com"], FDB:["flydubai","flydubai.com"],
    TGZ:["Georgian Airways","georgian-airways.com"], QTR:["Qatar Airways","qatarairways.com"],
    ELY:["EL AL","elal.com"], BCS:["DHL","dhl.com"], CLX:["Cargolux","cargolux.com"],
    AAL:["American Airlines","aa.com"], UAL:["United Airlines","united.com"], DAL:["Delta Air Lines","delta.com"],
    EJU:["easyJet Europe","easyjet.com"], BEL:["Brussels Airlines","brusselsairlines.com"],
    IBE:["Iberia","iberia.com"], VLG:["Vueling","vueling.com"], BER:["Air Berlin","airberlin.com"],
    NAX:["Norwegian","norwegian.com"], RCH:["US Air Mobility Command","amc.af.mil"],
    EZS:["easyJet Switzerland","easyjet.com"], WUK:["Wizz Air UK","wizzair.com"],
    RUK:["Ryanair UK","ryanair.com"], MAY:["Malta Air","ryanair.com"],
    LDM:["Lauda Europe","ryanair.com"], CCA:["Air China","airchina.com"],
    CSN:["China Southern Airlines","csair.com"], CES:["China Eastern Airlines","ceair.com"],
    PGT:["Pegasus Airlines","flypgs.com"], SXS:["SunExpress","sunexpress.com"],
    SVA:["Saudia","saudia.com"], ETD:["Etihad Airways","etihad.com"],
    TRA:["Transavia","transavia.com"], VOE:["Volotea","volotea.com"],
    BTI:["airBaltic","airbaltic.com"], AEE:["Aegean Airlines","aegeanair.com"],
    ROT:["TAROM","tarom.ro"], JBU:["JetBlue","jetblue.com"], ICE:["Icelandair","icelandair.com"]
};
const cache=new Map(), queue=[];
let pending=0;
const cap=2;
function schedule(run){
    return new Promise((resolve,reject)=>{
        queue.push({run,resolve,reject});
        pump();
    });
}
function pump(){
    while(pending<cap&&queue.length){
        const {run,resolve,reject}=queue.shift();
        pending++;
        run().then(resolve,reject).finally(()=>{pending--;pump();});
    }
}
function photoFor(hex,reg){
    const key=hex+"|"+(reg||"");
    const timestamp=Date.now(), prior=cache.get(key);
    if(prior&&prior.expires>timestamp)return prior.promise;
    if(queue.length>=36)return Promise.resolve(null);
    if(cache.size>=350)cache.delete(cache.keys().next().value);
    const entry={expires:timestamp+300000};
    entry.promise=schedule(async()=>{
        const load=async path=>{
            const r=await fetch("https://api.planespotters.net/pub/photos/"+path,{signal:AbortSignal.timeout(6000)});
            return r.ok?(await r.json()).photos?.find(x=>x.photographer&&/^https:\/\/(?:www\.)?planespotters\.net\//i.test(x.link)):null;
        };
        try{
            const photo=await load("hex/"+hex) || (reg&&/^[A-Z0-9-]{2,15}$/i.test(reg)?await load("reg/"+encodeURIComponent(reg)):null);
            entry.expires=Date.now()+(photo?86400000:1800000);
            return photo;
        }catch{return null;}
    });
    cache.set(key,entry);
    return entry.promise;
}
export function carrierAliases(term){
    const query=term.toLocaleLowerCase("pl");
    return query?Object.entries(carriers).filter(([, [name]])=>name.toLocaleLowerCase("pl").includes(query)).map(([id])=>id):[];
}
export function identify(value, fallback={}){
    const hex=value.hex||fallback.hex||"";
    const call=(value.flight||value.callsign||fallback.flight||fallback.callsign||"").trim();
    const rawCode=String(value.airline||value.operator_icao||fallback.airline||"").toUpperCase();
    const observed=call.match(/^([A-Z]{3})[0-9][A-Z0-9]*$/i)?.[1]?.toUpperCase();
    const code=observed||(/^[A-Z]{3}$/.test(rawCode)&&rawCode!=="UNK"?rawCode:undefined);
    const carrier=carriers[code];
    const aircraftType=plane=>{
        const type=String(plane.icao_type||plane.t||plane.type||"").trim().toUpperCase();
        return /^[A-Z][A-Z0-9]{1,3}$/.test(type)&&!["UNKN","UNK","NULL","NONE","ZZZZ","TBD"].includes(type)?type:"";
    };
    const type=aircraftType(value)||aircraftType(fallback);
    return {hex,call:call||hex.toUpperCase(), registration:value.registration||value.r||fallback.registration||fallback.r||"",
        model:value.model||value.desc||fallback.model||fallback.desc||(Object.hasOwn(typeModels,type)?typeModels[type]:""), type,
        operator:carrier?.[0]||(!observed||observed===rawCode?(value.operator||fallback.operator):"")||code||"", code, domain:carrier?.[1]};
}
export function airlineBadge(root,id){
    const badge=el(root,"span",undefined,"airline-badge");
    if(!id.operator){badge.hidden=true;return badge;}
    const emblem=el(badge,"span",id.code||"•","airline-mark");
    const bundled={LOT:"lot",RYR:"ryr",EZY:"ezy"}[id.code];
    if(bundled||id.domain){
        const img=el(badge,"img");img.alt="";img.width=24;img.height=24;img.loading="lazy";
        img.style.visibility="hidden";
        const ready=()=>{img.style.visibility="";emblem.remove();};
        if(id.code==="DLH")img.classList.add("light-logo");
        if(bundled){
            img.loading="eager";img.onerror=()=>img.remove();img.onload=ready;img.classList.add("bundled-logo");
            img.src="/static/airline-"+bundled+".svg";
        }else{
        const direct=()=>{
            img.onerror=()=>img.remove();
            img.onload=()=>{img.style.visibility="";emblem.remove();};
            img.src="https://"+id.domain+"/favicon.ico";
        };
        img.onerror=direct;
        img.onload=()=>{if(img.naturalWidth<=16)direct();else{img.style.visibility="";emblem.remove();}};
        img.src="https://www.google.com/s2/favicons?sz=64&domain="+encodeURIComponent(id.domain);
        }
    }
    el(badge,"span",id.operator);
    return badge;
}
export function photo(root,id,{lazy=true,large=false,signal}={}){
    const frame=el(root,"figure",undefined,"airframe-photo");
    frame.dataset.hex=id.hex;
    const fallback=el(frame,"div",undefined,"airframe-fallback");
    const glyph=chart(fallback,"-16 -16 32 32","", "airframe-glyph");
    glyph.setAttribute("aria-hidden","true");svg(glyph,"path",{d:planePath,fill:"currentColor",transform:"rotate(35)"});
    const note=el(fallback,"span",id.type||"Zdjęcie egzemplarza");
    const start=async()=>{
        if(signal?.aborted||!frame.isConnected||!(/^[a-f0-9]{6}$/.test(id.hex)))return;
        const result=await photoFor(id.hex,id.registration);
        if(signal?.aborted||!frame.isConnected)return;
        const src=(large?result?.thumbnail_large?.src:result?.thumbnail?.src)||result?.thumbnail_large?.src;
        if(!src||!/^https:\/\//i.test(src)){note.textContent="Zdjęcie niedostępne";return;}
        const anchor=el(frame,"a");anchor.href=result.link;anchor.target="_blank";anchor.rel="noreferrer";
        const img=el(anchor,"img");img.alt="Zdjęcie "+(id.registration||id.model||id.hex.toUpperCase());
        const credit=el(frame,"figcaption","© "+result.photographer+" · Planespotters.net");
        credit.hidden=true;
        img.onload=()=>{fallback.hidden=true;credit.hidden=false;};
        img.onerror=()=>{anchor.remove();credit.remove();note.textContent="Zdjęcie niedostępne";};
        img.src=src;
    };
    if(lazy&&typeof IntersectionObserver!=="undefined"){
        const watcher=new IntersectionObserver(entries=>{
            if(entries.some(entry=>entry.isIntersecting)){watcher.disconnect();void start();}
        },{rootMargin:"80px"});
        watcher.observe(frame);
        signal?.addEventListener("abort",()=>watcher.disconnect(),{once:true});
    }else queueMicrotask(start);
    return frame;
}
export function airframe(root,record,{lazy=false,signal,headline=true}={}){
    const id=identify(record);
    photo(root,id,{lazy,large:true,signal});
    const main=el(root,"div",undefined,"airframe-identity");
    if(headline)el(main,"h3",id.call);
    const type=el(main,"strong",id.model||id.type||"Model nierozpoznany");
    const registration=el(main,"small",[id.registration,id.hex.toUpperCase()].filter(Boolean).join(" · "),"mono");
    let badge=airlineBadge(main,id);
    if(id.hex&&(!id.model||!id.registration||!id.operator)){
        const request=signal?AbortSignal.any([signal,AbortSignal.timeout(4000)]):AbortSignal.timeout(4000);
        const info=state.metadata.get(id.hex);
        (info?Promise.resolve(info):metadata(id.hex,request)).then(value=>{
            if(request.aborted||!main.isConnected)return;
            const resolved=identify(value,record);
            type.textContent=resolved.model||resolved.type||"Model nierozpoznany";
            registration.textContent=[resolved.registration,id.hex.toUpperCase()].filter(Boolean).join(" · ");
            if(resolved.operator!==id.operator){badge.remove();badge=airlineBadge(main,resolved);}
        }).catch(()=>{});
    }
    return id;
}

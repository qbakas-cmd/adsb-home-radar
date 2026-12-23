import {getLanguage,locale,message,number as formatNumber} from "./i18n.js";
export const settings = {theme:"control", range:100, rotation:0, alertsRange:50, volume:70,
    quiet:false, quietSchedule:true, quietFrom:22, quietTo:6, nightFrom:21, nightTo:6, nightBrightness:55, autoNight:false, clockUtc:false, clockFormat:"24", unitsOverride:"station", audioLanguage:"pl", radarCycle:false, idle:5, cities:true, kioskSpotlight:true, radarTiles:true, radarFloating:false, radarLabels:"auto", radarTrails:true, smoothRadar:true, radarPoints:true, radarLast:true, radarForecast:true, trailLength:8, sweepEnabled:true, sweepIntensity:38, sweepPeriod:13, themeSchedule:"legacy", dayTheme:"daylight", nightTheme:"night", stationName:"Stacja ADS-B", receiverLabel:"Odbiornik ADS-B",
    military:true, rare:true, rescue:true, emergency:true, favorite:true, logEvents:true};
const savedKeys=new Set();
try {
    const saved=JSON.parse(localStorage.getItem("adsbConsole")||"{}");
    for(const key of Object.keys(settings))if(typeof saved[key]===typeof settings[key]){
        settings[key]=saved[key];savedKeys.add(key);
    }
} catch {}
export function stationDefault(key,value){
    if(!savedKeys.has(key)&&typeof value===typeof settings[key])settings[key]=value;
}
export function set(key,value) {
    settings[key]=value;
    savedKeys.add(key);
    try{localStorage.setItem("adsbConsole",JSON.stringify(settings));}catch{}
}
export const $=id=>document.getElementById(id);
export function el(parent, tag, content, cls) {
    const node=document.createElement(tag);
    if(content!==undefined)node.textContent=message(content);
    if(cls)node.className=cls;
    parent?.append(node);
    return node;
}
export function button(root,label,action,cls){
    const b=el(root,"button",label,cls);
    b.type="button";b.onclick=action;
    return b;
}
export function section(root,title,cls="panel"){
    const p=el(root,"section",undefined,cls);
    el(el(p,"div",undefined,"panel-head"),"h2",title);
    return el(p,"div",undefined,"panel-body flow");
}
export function link(root,label,href,cls="button"){
    const a=el(root,"a",label,cls);a.href=href;return a;
}
export function value(v,factor,unit) {
    return Number.isFinite(v)?formatNumber(Math.round(v*factor))+" "+unit:"—";
}
export const date=v=>v?new Date(v*1000).toLocaleString(locale()):"—";
export function table(root,headers,rows,choose){
    const t=el(el(root,"div",undefined,"table-wrap"),"table");
    const h=el(el(t,"thead"),"tr");
    headers.forEach(text=>{el(h,"th",text).scope="col";});
    const body=el(t,"tbody");
    for(const row of rows){
        const tr=el(body,"tr");
        row.forEach((v,i)=>{
            const cell=el(tr,"td");
            if(i===0&&choose)button(cell,v,()=>choose(row));
            else cell.textContent=v;
        });
    }
}
export function control(root,label,{type="number",value,min,max,step,action}){
    const wrapper=el(root,"label",label+" ");
    const input=el(wrapper,"input");
    input.type=type;if(min!==undefined)input.min=min;if(max!==undefined)input.max=max;
    if(step!==undefined)input.step=step;
    if(type==="checkbox"){input.checked=value;wrapper.classList.add("toggle");}
    else input.value=value;
    if(action)input.onchange=()=>{if(input.reportValidity())action(type==="checkbox"?input.checked:type==="number"||type==="range"?Number(input.value):input.value);};
    return input;
}
export function select(root,label,options,selected,change){
    const picker=el(el(root,"label",label+" "),"select");
    for(const [key,name] of options){const opt=el(picker,"option",name);opt.value=key;}
    picker.value=selected;
    picker.onchange=()=>change(picker.value);
    return picker;
}
export async function get(path,signal){
    const response=await fetch(path,{signal,cache:"no-store"});
    if(!response.ok)throw Error(response.status);
    return response.json();
}
export async function post(path,payload){
    if(!["/api/site","/api/favorites","/api/collector-rules","/api/import","/api/audio-manager"].includes(path))throw Error("Invalid route");
    const en=getLanguage()==="en";
    const token=await new Promise(resolve=>{
        const dialog=el(document.body,"dialog");
        const form=el(dialog,"form");
        form.method="dialog";
        const label=el(form,"label",en?"Station key to save changes":"Klucz stacji do zapisu zmian");
        const input=el(label,"input");
        input.type="password";
        input.autocomplete="off";
        input.required=true;
        input.autofocus=true;
        const cancel=el(form,"button",en?"Cancel":"Anuluj");
        cancel.type="button";
        cancel.onclick=()=>dialog.close();
        el(form,"button",en?"Save":"Zapisz").value="save";
        dialog.onclose=()=>{
            const value=dialog.returnValue==="save"?input.value.trim():"";
            input.value="";
            dialog.remove();
            resolve(value);
        };
        dialog.showModal();
    });
    if(!token)throw Error("Cancelled");
    const result=await fetch(path,{method:"POST",redirect:"error",mode:"same-origin",
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify(payload)});
    if(result.status===403)alert(en?"Write denied. Check the station key.":"Odmowa zapisu. Sprawdź klucz stacji.");
    if(!result.ok)throw Error(result.status);
    return result.json();
}
export function chart(root,viewbox,label,cls="plot"){
    const plot=document.createElementNS("http://www.w3.org/2000/svg","svg");
    plot.setAttribute("viewBox",viewbox);plot.setAttribute("role","img");
    plot.setAttribute("aria-label",label);plot.classList.add(cls);root.append(plot);return plot;
}
export function timeWindow(from,to){
    const h=Number(new Intl.DateTimeFormat("en",{hour:"numeric",hourCycle:"h23",timeZone:state.timezone}).format());
    return from!==to&&(from<to?h>=from&&h<to:h>=from||h<to);
}
export function applyTheme(){
    const root=document.documentElement;
    const hour=Number(new Intl.DateTimeFormat("en",{hour:"numeric",hourCycle:"h23",timeZone:state.timezone}).format());
    const from=settings.nightFrom,to=settings.nightTo;
    const scheduled=from!==to&&(from<to?hour>=from&&hour<to:hour>=from||hour<to);
    const automatic=settings.themeSchedule==="solar"?solarNight(new Date(),state.site):
        settings.themeSchedule==="hours"?scheduled:false;
    const theme=["hours","solar"].includes(settings.themeSchedule)?(automatic?settings.nightTheme:settings.dayTheme):settings.theme;
    const night=theme==="night"||(settings.themeSchedule==="legacy"&&settings.autoNight&&scheduled);
    root.dataset.theme=theme==="night"?"control":theme;
    root.style.setProperty("--sweep-level",settings.sweepEnabled?settings.sweepIntensity/100:0);
    root.style.setProperty("--sweep-period",settings.sweepPeriod+"s");
    root.dataset.sweep=settings.sweepEnabled&&settings.sweepIntensity>0?"on":"off";
    root.dataset.night=String(night);
    const intensity=night?Math.max(20,Math.min(100,settings.nightBrightness))/100:1;
    root.style.setProperty("--night-light",intensity);
}
export const state={site:{lat:0,lon:0,alt:0},units:"metric",timezone:undefined,aircraft:[],favorites:new Set(),trails:new Map(),alerts:[],
    health:{}, selected:"", replay:"", refresh:null, metadata:new Map()};

export async function metadata(hex,signal){
    if(state.metadata.has(hex))return state.metadata.get(hex);
    const data=await get("/aircraft-db/aircraft/"+hex,signal);
    if(state.metadata.size>=400)state.metadata.delete(state.metadata.keys().next().value);
    state.metadata.set(hex,data);return data;
}
export async function favorite(hex){
    const {enabled}=await post("/api/favorites",{hex,enabled:!state.favorites.has(hex)});
    if(enabled)state.favorites.add(hex);else state.favorites.delete(hex);
    return enabled;
}

export function solarNight(date,{lat,lon}){
    const radians=Math.PI/180;
    const day=(date-Date.UTC(date.getUTCFullYear(),0,1))/86400000;
    const gamma=2*Math.PI/(new Date(Date.UTC(date.getUTCFullYear(),1,29)).getUTCMonth()===1?366:365)*(day-.5);
    const equation=229.18*(.000075+.001868*Math.cos(gamma)-.032077*Math.sin(gamma)-.014615*Math.cos(2*gamma)-.040849*Math.sin(2*gamma));
    const decl=.006918-.399912*Math.cos(gamma)+.070257*Math.sin(gamma)-.006758*Math.cos(2*gamma)+.000907*Math.sin(2*gamma)-.002697*Math.cos(3*gamma)+.00148*Math.sin(3*gamma);
    const angle=(date.getUTCHours()*15+date.getUTCMinutes()/4+equation/4+lon-180)*radians;
    const sine=Math.sin(lat*radians)*Math.sin(decl)+Math.cos(lat*radians)*Math.cos(decl)*Math.cos(angle);
    return sine<Math.sin(-.833*radians);
}

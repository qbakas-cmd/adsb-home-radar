import {geometry} from "./plots.js";

const memory=new Map();
let busy=0;
const regions=new Intl.DisplayNames(["pl"],{type:"region",fallback:"none"});
function airport(p){
    const region=String(p.country_iso_name??"").toUpperCase();
    return {iata:p.iata_code,icao:p.icao_code,city:p.municipality,country:/^[A-Z]{2}$/.test(region)?regions.of(region):null,
        name:p.name,lat:p.latitude,lon:p.longitude};
}
export function flightRoute(value){
    const flight=String(value||"").trim().toUpperCase();
    if(!/^[A-Z0-9]{2,12}$/.test(flight))return Promise.resolve(null);
    const cached=memory.get(flight);
    if(cached&&cached.until>Date.now())return cached.request;
    if(busy>=2)return Promise.resolve(null);
    if(memory.size>=160)memory.delete(memory.keys().next().value);
    busy++;
    const entry={until:Date.now()+180000};
    entry.request=fetch("https://api.adsbdb.com/v0/callsign/"+encodeURIComponent(flight),{signal:AbortSignal.timeout(4500)})
      .then(async r=>{
        if(!r.ok)return null;
        const route=(await r.json()).response?.flightroute;
        const a=route?.origin,b=route?.destination;
        if(!a||!b)return null;
        entry.until=Date.now()+3600000;
        return {origin:airport(a),destination:airport(b)};
      }).catch(()=>null).finally(()=>busy--);
    memory.set(flight,entry);return entry.request;
}
const validPosition=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180;
const radians=Math.PI/180, earth=6371;
export function routeAgreement(route,plane){
    const {origin,destination}=route;
    if(![origin,destination,plane].every(validPosition))return null;
    const leg=geometry(origin,destination);
    if(leg.km<1||leg.km>19950)return null;
    const start=geometry(origin,plane);
    const end=geometry(plane,destination);
    const delta=start.km/earth,difference=(start.bearing-leg.bearing)*radians;
    const along=earth*Math.atan2(Math.sin(delta)*Math.cos(difference),Math.cos(delta));
    const distance=along<0||along>leg.km?Math.min(start.km,end.km):
        earth*Math.abs(Math.asin(Math.max(-1,Math.min(1,Math.sin(delta)*Math.sin(difference)))));
    const tolerance=Math.min(550,Math.max(175,leg.km*.22));
    const heading=Number.isFinite(plane.track)&&end.km>100
        &&Math.abs(((plane.track-end.bearing+540)%360+360)%360-180)>105;
    return {distance,unlikely:distance>tolerance,heading};
}
export function routeText(route){
    return [route.origin,route.destination].map(p=>[p.iata||p.icao,p.city||p.name].filter(Boolean).join(" · ")).join(" → ");
}

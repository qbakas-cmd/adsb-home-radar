const memory=new Map();
let busy=0;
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
        const airport=p=>({iata:p.iata_code,icao:p.icao_code,city:p.municipality,country:p.country_name,name:p.name});
        return {origin:airport(a),destination:airport(b)};
      }).catch(()=>null).finally(()=>busy--);
    memory.set(flight,entry);return entry.request;
}
export function routeText(route){
    return [route.origin,route.destination].map(p=>[p.iata||p.icao,p.city||p.name].filter(Boolean).join(" · ")).join(" → ");
}

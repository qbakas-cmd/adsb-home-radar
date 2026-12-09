import {locale} from "./i18n.js";
import {get,date,el,button,link} from "./ui.js";

const regions=new Map();
export const routeLabels={confirmed:"Potwierdzona trasa",probable:"Trasa prawdopodobna",
    unverified:"Trasa niezweryfikowana",conflict:"Niezgodność danych",unavailable:"Brak danych o trasie"};
export const observationKey=plane=>[plane?.hex,plane?.route_session,(plane?.flight||"").trim().toUpperCase()].join("|");
export function countryLabel(airport){
    const code=String(airport.country_code??"").toUpperCase();
    if(!/^[A-Z]{2}$/.test(code))return null;
    if(!regions.has(locale()))regions.set(locale(),new Intl.DisplayNames([locale()],{type:"region",fallback:"none"}));
    return regions.get(locale()).of(code);
}
export function flightRoute(plane,signal){
    if(!plane?.hex||!plane?.route_session||!plane?.flight?.trim())return Promise.resolve(null);
    const query=new URLSearchParams({hex:plane.hex,session:plane.route_session,callsign:plane.flight.trim().toUpperCase()});
    return get("/api/flight-route?"+query,AbortSignal.any([signal,AbortSignal.timeout(7500)]));
}
export function fr24(root,plane){
    const reg=(plane.r||plane.registration||"").trim().toLowerCase();
    const call=(plane.flight||plane.callsign||"").trim().toUpperCase();
    const path=/^[a-z0-9-]{2,18}$/.test(reg)?"/data/aircraft/"+reg:
        /^[A-Z0-9]{2,12}$/.test(call)?"/"+call:"/";
    const control=link(root,"Sprawdź w FR24","https://www.flightradar24.com"+path,"plain-link");
    control.target="_blank";control.rel="noopener noreferrer";
    return control;
}
export function routeText(route){
    return [route.origin,...(route.stops||[]),route.destination].map(p=>p.iata||p.icao||"—").join(" → ");
}
export function diagnostics(root,report,signal){
    const modal=el(root,"dialog",undefined,"flight-dialog route-diagnostics");
    const content=el(modal,"section",undefined,"detail-profile flow");
    el(content,"h2","Diagnostyka trasy");
    el(content,"p","Obserwacja: "+date(report.observed_at)+" · Zapytanie: "+date(report.updated_at),"muted");
    for(const entry of report.diagnostics){
        const card=el(content,"article",undefined,"panel station-route-evidence");
        el(card,"strong",entry.source);
        el(card,"p",entry.route?routeText(entry.route):({missing:"Brak wpisu",error:"Błąd połączenia",
            limited:"Limit zapytań",queued:"Oczekiwanie na zbiorcze zapytanie"}[entry.status]||"Brak danych"));
        if(entry.geometry){
            el(card,"small",entry.geometry.distance_km+" km od najbliższego odcinka · próg "+entry.geometry.limit_km+" km"+
                (entry.geometry.contrary_track?" · kurs rozbieżny":""));
        }
        if(entry.diverted)el(card,"small","Dostawca wskazał przekierowanie.");
    }
    const dismiss=()=>modal.close();
    signal.addEventListener("abort",dismiss,{once:true});
    modal.addEventListener("close",()=>{signal.removeEventListener("abort",dismiss);modal.remove();},{once:true});
    button(content,"Zamknij",dismiss);modal.showModal();
}

import {el,button,link,table,control,section,date,get,post,chart,state} from "./ui.js";
import {identify} from "./airframes.js";
import {svg} from "./plots.js";

const fmt = new Intl.NumberFormat("pl-PL");
const number = value => fmt.format(value??0);
const pointsLabels={airframe:"Nowy egzemplarz",model:"Nowy model ICAO",airline:"Nowy przewoźnik",
    helicopter:"Nowy śmigłowiec",military:"Nowy samolot wojskowy",rare:"Rzadki model",range:"Nowy rekord zasięgu"};
const emblems={
    century:["#60dfc9","M12 4 14 8l5 1-3 4 1 5-5-2-5 2 1-5-3-4 5-1z","100 zdobytych egzemplarzy"],
    thousand:["#ffcb78","M5 18V8l4 4 3-6 3 6 4-4v10z","1000 zdobytych egzemplarzy"],
    military:["#9eb9fc","M12 4 5 7v5c0 3 3 6 7 8 4-2 7-5 7-8V7z M9 12l2 2 4-4","Pierwszy rozpoznany wojskowy egzemplarz"],
    night:["#d0b1fa","M16 5a8 8 0 1 0 3 12A9 9 0 0 1 16 5z M19 4v5m-2.5-2.5h5","Obserwacja między 22:00 a 06:00"],
    helicopter:["#81d6a5","M4 5h16M12 5v4m-5 5a5 5 0 0 1 10 0v2H7zm2 2v3m6-3v3m-8 0h10","Pierwszy rozpoznany śmigłowiec"],
    rare:["#f597b2","M5 7h14l2 4-9 9-9-9z M8 7l4 13 4-13M3 11h18","Pierwszy model z listy rzadkości"],
    distant:["#81cbef","M12 6v12m-6-6h12m-6-8a8 8 0 1 0 0 16 8 8 0 0 0 0-16z","Przekroczony próg zasięgu"]
};
function metric(root,label,value,caption){
    const tile=el(root,"div",undefined,"profile-metric");
    el(tile,"span",label);
    el(tile,"strong",value);
    if(caption)el(tile,"small",caption);
    return tile;
}
function badges(root,items,far){
    const panel=section(root,"Odznaki kolekcjonerskie");
    const grid=el(panel,"div",undefined,"badge-grid");
    for(const entry of items){
        const [tint,path,label]=emblems[entry.id];
        const tile=el(grid,"article",undefined,"collector-badge"+(entry.earned?" earned":""));
        tile.style.setProperty("--badge-tint",tint);
        const symbol=svg(tile,"svg",{viewBox:"0 0 48 48","aria-hidden":"true"});
        svg(symbol,"path",{d:"M24 2 43 12v23L24 46 5 35V12z",fill:"none",stroke:tint,"stroke-width":1.2});
        svg(symbol,"path",{d:"M24 6 39 15v18L24 42 9 33V15z",fill:tint,opacity:.08});
        svg(symbol,"path",{d:path,stroke:tint,fill:"none","stroke-width":1.25,transform:"translate(6 6) scale(1.5)","stroke-linecap":"round","stroke-linejoin":"round"});
        el(tile,"strong",entry.name);
        el(tile,"small",entry.id==="distant"?label+" · "+far+" km":label);
        el(tile,"span",entry.earned?"Zdobyta":"Do zdobycia","badge-state");
    }
}
export async function profile(root,signal){
    const score=await get("/api/profile",signal);
    signal.throwIfAborted();
    const hero=el(root,"section",undefined,"panel profile-hero");
    const icon=svg(hero,"svg",{viewBox:"0 0 90 90",class:"profile-medallion","aria-hidden":"true"});
    svg(icon,"path",{d:"M45 3 79 21v46L45 87 11 67V21z",fill:"#112c39",stroke:"var(--accent)","stroke-width":1.4});
    svg(icon,"path",{d:"M45 12 70 27v33L45 77 20 60V27z",fill:"none",stroke:"var(--accent)","stroke-opacity":.33});
    svg(icon,"text",{x:45,y:52,"text-anchor":"middle",fill:"var(--accent)","font-size":26,"font-weight":750},score.level);
    const title=el(hero,"div",undefined,"profile-progress");
    el(title,"h2","Poziom "+score.level);
    const current=(score.xp%250);
    el(title,"p",number(score.xp)+" XP · kolejny poziom od "+number(score.next)+" XP","muted");
    const bar=el(title,"progress");bar.max=250;bar.value=current;bar.setAttribute("aria-label","Postęp do kolejnego poziomu");
    el(title,"small",number(250-current)+" XP do kolejnego poziomu");
    const links=el(hero,"div",undefined,"controls");
    link(links,"Kolekcja","#spot");link(links,"Rankingi","#ranking","button primary");
    const counters=el(root,"div",undefined,"panel profile-summary");
    metric(counters,"Egzemplarze",number(score.airframes),"Unikalne ICAO");
    metric(counters,"Modele",number(score.counts.model),"Rozpoznane typy ICAO");
    metric(counters,"Przewoźnicy",number(score.counts.airline),"Kody operatorów");
    metric(counters,"Sesje",number(score.sessions),"Przerwa co najmniej 30 min");
    metric(counters,"Rzadkie modele",number(score.counts.rare),"Według reguł kolekcji");
    if(score.pending)el(root,"p","Kolejka przeliczeń: "+number(score.pending)+" · odśwież widok po uzupełnieniu.","muted");
    badges(root,score.badges,score.rules.far_km);
    const foot=el(root,"div",undefined,"dashboard-split profile-rules");
    const awards=section(foot,"Punktacja XP");
    table(awards,["Osiągnięcie","XP"],Object.entries(score.points).map(([k,x])=>[pointsLabels[k],String(x)]));
    const local=section(foot,"Reguły kolekcji");
    el(local,"p","Rzadkość wynika z listy kodów modeli ICAO. Zmiana listy uruchamia przeliczenie archiwum. Zdobyte XP i odznaki pozostają w profilu.","muted");
    const form=el(local,"form",undefined,"flow collector-config");
    const text=el(el(form,"label","Rzadkie modele ICAO"),"textarea");
    text.value=score.rules.rare_models.join(", ");text.rows=3;text.maxLength=900;
    const distance=control(form,"Daleki kontakt (km)",{value:score.rules.far_km,min:1,max:2000,step:1});distance.required=true;
    const save=el(form,"button","Zapisz reguły","primary");save.type="submit";
    const note=el(form,"p",undefined,"muted");note.setAttribute("role","status");
    form.onsubmit=async event=>{
        event.preventDefault();save.disabled=true;
        try{
            const value=await post("/api/collector-rules",{rare_models:text.value.toUpperCase().split(/[\s,;]+/).filter(Boolean),far_km:Number(distance.value)});
            text.value=value.rare_models.join(", ");
            state.rareModels=new Set(value.rare_models);
            note.textContent="Zapisano reguły. Kolekcja zostanie przeliczona w tle.";
        }catch{note.textContent="Nie udało się zapisać. Podaj kody ICAO i odległość od 1 do 2000 km.";}
        finally{save.disabled=false;}
    };
}

function timeline(root,points){
    const panel=section(root,"Nowe egzemplarze · 30 dni");
    const plot=chart(panel,"0 0 620 174","Nowe egzemplarze według dnia od pierwszej detekcji","progress-chart");
    const top=Math.max(1,...points.map(day=>day.aircraft));
    for(let i=0;i<4;i++){
        const y=144-39*i;
        svg(plot,"line",{x1:38,y1:y,x2:608,y2:y,stroke:"var(--line)"});
        svg(plot,"text",{x:1,y:y+4,fill:"var(--muted)","font-size":10},Math.round(top*i/3));
    }
    for(const [index,day] of points.entries()){
        const x=42+index*18.7,y=117*day.aircraft/top;
        const bar=svg(plot,"rect",{x,y:144-y,width:13,height:Math.max(1,y),rx:3,fill:"var(--accent)",opacity:day.aircraft?.84:.19});
        svg(bar,"title",{},day.day+" · "+day.aircraft);
        if(index%6===0||index===29)svg(plot,"text",{x,y:164,fill:"var(--muted)","font-size":10},day.day.slice(5));
    }
}
function item(row){
    const id=identify(row);
    return id.registration||row.hex.toUpperCase();
}
function name(code){return identify({airline:code,hex:""}).operator||code;}
function showAircraft(row){
    state.catalogHex=row.hex;
    location.hash="spot";
}
function grouped(root,title,rows,labels){
    const panel=section(root,title);
    if(!rows.length){el(panel,"p","Brak zapisanych danych.","muted");return;}
    const list=el(panel,"ol",undefined,"cc-rank-list");
    const max=Math.max(1,...rows.map(row=>row.sessions));
    rows.forEach((row,index)=>{
        const item=el(list,"li",undefined,"cc-rank-row");
        item.style.setProperty("--share",Math.round(row.sessions*86/max)+"%");
        el(item,"small",String(index+1).padStart(2,"0"));
        el(item,"span",labels==="Przewoźnik"?name(row.label):row.label,"cc-rank-label");
        const values=el(item,"div",undefined,"cc-rank-values");
        el(values,"span",number(row.airframes)+" masz.", "").title="Unikalne maszyny";
        el(values,"span",number(row.days)+" dni").title="Samoloto-dni";
        el(values,"strong",number(row.sessions)+" sesji");
    });
}
function list(root,title,rows,dated=false){
    const panel=section(root,title);
    if(!rows.length){el(panel,"p","Brak pozycji w tym zestawieniu.","muted");return;}
    const headings=dated?["Egzemplarz","Model","Pierwsza detekcja"]:["Egzemplarz","Model","Dni","Sesje"];
    table(panel,headings,rows.map(r=>dated?
        [item(r),r.model||r.type||"—",date(r.first)]:[item(r),r.model||r.type||"—",number(r.days),number(r.sessions)]),
        row=>{const target=rows.find(p=>item(p)===row[0]);if(target)showAircraft(target);});
}
export async function ranking(root,signal){
    const ranking=await get("/api/collector-ranking",signal);
    signal.throwIfAborted();
    el(root,"p","Grupy sortowane według sesji wykrycia. Samoloto-dni to suma dni z detekcją poszczególnych maszyn.","ranking-note muted");
    timeline(root,ranking.timeline);
    const grid=el(root,"div",undefined,"collection-rank-grid");
    grouped(grid,"Przewoźnicy",ranking.airlines,"Przewoźnik");
    grouped(grid,"Modele",ranking.models,"Kod ICAO");
    list(grid,"Najczęściej obserwowane egzemplarze",ranking.aircraft);
    grouped(grid,"Kraje rejestracji",ranking.countries,"Kraj");
    list(grid,"Najrzadsze zdobycze",ranking.rare);
    list(grid,"Nowe zdobycze dnia",ranking.today,true);
    list(grid,"Nowe zdobycze tygodnia",ranking.week,true);
    el(root,"p","Sesja zaczyna się po co najmniej 30 minutach przerwy. Kraj wnioskujemy z dostępnego prefiksu rejestracji. Rzadkie zdobycze to samoloty z nagrodzonych typów, od najrzadziej wykrywanych.","ranking-note muted");
}


import {message} from "./i18n.js";
import {flag} from "./country-flag.js";
import {el,button,link,table,control,select,section,date,get,post,chart,state} from "./ui.js";
import {identify} from "./airframes.js";
import {airlineBadge,photo} from "./airframes.js";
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
        const [tint,path,label]=emblems[entry.id]??[emblems.century[0],emblems.century[1],entry.name];
        const tile=el(grid,"article",undefined,"collector-badge"+(entry.earned?" earned":""));
        tile.style.setProperty("--badge-tint",tint);
        const symbol=svg(tile,"svg",{viewBox:"0 0 48 48","aria-hidden":"true"});
        svg(symbol,"path",{d:"M24 2 43 12v23L24 46 5 35V12z",fill:"none",stroke:tint,"stroke-width":1.2});
        svg(symbol,"path",{d:"M24 6 39 15v18L24 42 9 33V15z",fill:tint,opacity:.08});
        svg(symbol,"path",{d:path,stroke:tint,fill:"none","stroke-width":1.25,transform:"translate(6 6) scale(1.5)","stroke-linecap":"round","stroke-linejoin":"round"});
        el(tile,"strong",entry.name);
        el(tile,"small",entry.id==="distant"?label+" · "+far+" km":label);
        el(tile,"span",entry.earned?"Zdobyta":"Do zdobycia","badge-state");
        if(entry.earned)el(tile,"small",date(entry.earned));
        else if(entry.goal>1){
            const progress=el(tile,"progress");progress.max=entry.goal;progress.value=entry.progress;
            progress.setAttribute("aria-label",entry.name);
            el(tile,"small",number(entry.progress)+" / "+number(entry.goal));
        }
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
    el(title,"h2",(score.level>=20?"Dowódca obserwacji":score.level>=8?"Doświadczony obserwator":"Obserwator")+" · poziom "+score.level);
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
    metric(counters,"Przeloty",number(score.sessions),"Łącznie");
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
const rankingMetrics=[
    ["airframes","Egzemplarze w kolekcji","Każdy ICAO HEX liczony raz w całej kolekcji."],
    ["detected_today","Unikalne dziś","Każdy ICAO HEX liczony raz w bieżącym dniu stacji."],
    ["flights_today","Przeloty dziś","Przeloty rozpoczęte w bieżącym dniu stacji."],
    ["flights_total","Przeloty łącznie","Wszystkie zapisane przeloty, także powroty tego samego egzemplarza."]
];
const rankingViews=[["airlines","Przewoźnicy"],["models","Modele"],["countries","Kraje"],
    ["aircraft","Egzemplarze"],["rare","Rzadkie zdobycze"]];
const countryReasons={missing:"Brak rejestracji",format:"Nieobsługiwany format rejestracji",
    prefix:"Oznaczenie niestandardowe lub prefiks spoza wykazu",shared:"Wspólny prefiks bez jednoznacznego rozróżnienia",
    mismatch:"Kraj rejestracji i przydział ICAO różnią się"};
function flightCount(root, tag, row, metric, className){
    const value=el(root,tag,number(row[metric]),className);
    const estimated=metric==="flights_total"?row.estimated_flights:metric==="flights_today"?row.estimated_today:0;
    if(estimated){
        const detail=message("Szacunkowe")+": "+number(estimated)+" / "+number(row[metric]);
        const note=el(value,"small",detail,"estimate-detail");
        note.hidden=true;
        const toggle=button(value,"ⓘ",()=>{
            note.hidden=!note.hidden;
            toggle.setAttribute("aria-expanded",String(!note.hidden));
        },"estimate-toggle");
        toggle.title=detail;
        toggle.setAttribute("aria-label",detail);
        toggle.setAttribute("aria-expanded","false");
        value.append(note);
    }
    return value;
}
function groupAircraft(root,key,row,metric,signal){
    const dialog=el(root,"dialog",undefined,"flight-dialog ranking-aircraft-dialog");
    const content=section(dialog,key==="airlines"?name(row.label):row.label);
    const close=button(content,"Zamknij",()=>dialog.close());
    const cards=el(content,"div",undefined,"gallery-grid");
    const pages=el(content,"div",undefined,"gallery-pagination");
    const lifetime=new AbortController();
    const closeOnAbort=()=>dialog.close();
    signal.addEventListener("abort",closeOnAbort,{once:true});
    dialog.addEventListener("close",()=>{
        signal.removeEventListener("abort",closeOnAbort);
        lifetime.abort();dialog.remove();
    },{once:true});
    let request;
    async function load(page){
        request?.abort();request=new AbortController();
        const current=AbortSignal.any([lifetime.signal,signal,request.signal]);
        const query=new URLSearchParams({group:key,label:row.label,metric,page});
        cards.replaceChildren();pages.replaceChildren();
        cards.setAttribute("aria-busy","true");
        try{
            const data=await get("/api/collector-ranking?"+query,current);
            current.throwIfAborted();
            for(const plane of data.rows){
                const id=identify(plane),card=el(cards,"article",undefined,"panel gallery-card");
                photo(card,id,{signal:current});
                const body=el(card,"div",undefined,"gallery-body");
                el(body,"strong",id.model||id.type||"Model nieustalony");
                el(body,"span",(id.registration||"Brak rejestracji")+" · ICAO "+plane.hex.toUpperCase(),"mono");
                if(id.operator)airlineBadge(body,id);else el(body,"span","Przewoźnik nieustalony","muted");
                const facts=el(body,"dl",undefined,"ranking-aircraft-facts");
                for(const [label,value] of [["Kraj z rejestracji",plane.country],
                    ["Przydział adresu ICAO",plane.allocation_country],["Przeloty dziś","flights_today"],
                    ["Przeloty łącznie","flights_total"],["Pierwsze wykrycie",date(plane.first)],["Ostatnie wykrycie",date(plane.last)]]){
                    el(facts,"dt",label);
                    if(value==="flights_today"||value==="flights_total")flightCount(facts,"dd",plane,value);
                    else el(facts,"dd",value);
                }
                if(countryReasons[plane.country_reason])el(body,"small",countryReasons[plane.country_reason],"muted");
                if(plane.country_reason==="corroborated")el(body,"small","Wspólny znak rejestracyjny rozróżniony przydziałem ICAO.","muted");
            }
            el(pages,"span",number(data.total)+" samolotów · "+data.page+" / "+data.pages);
            button(pages,"Poprzednia",()=>load(data.page-1)).disabled=data.page<=1;
            button(pages,"Następna",()=>load(data.page+1)).disabled=data.page>=data.pages;
        }catch{if(!current.aborted)el(cards,"p","Nie udało się odczytać samolotów.","muted");}
        finally{if(!current.aborted)cards.setAttribute("aria-busy","false");}
    }
    dialog.showModal();close.focus();void load(1);
}
function grouped(root,title,rows,key,metric,open,signal,offset){
    const panel=section(root,title,"panel collection-ranking-panel");
    if(!rows.length){el(panel,"p","Brak zapisanych danych.","muted");return;}
    function entry(root,row){
        const action=button(root,undefined,()=>open(key,row),"plain-link ranking-entry");
        const model=key==="models"?identify({type:row.label,model:row.model}).model:"";
        if(row.hex){
            el(action,"span",item(row));
            if(row.model||row.type)el(action,"span",row.model||row.type,"ranking-model-code");
        }else if(key==="airlines")airlineBadge(action,identify({hex:"",airline:row.label,operator:name(row.label)}));
        else if(model&&model.toUpperCase()!==row.label.toUpperCase()){
            el(action,"span",model);
            el(action,"span",row.label,"ranking-model-code");
        }else{
            flag(action,row.country_code);
            el(action,"span",row.label);
        }
    }
    if(!offset){
        const podium=el(panel,"div",undefined,"ranking-podium collection-podium");
        for(const [index,row] of rows.slice(0,3).entries()){
            const card=el(podium,"article",undefined,"profile-metric medal-"+(index+1));
            el(card,"strong","#"+(index+1),"ranking-medal");
            entry(card,row);
            flightCount(card,"strong",row,metric,"ranking-podium-value");
            el(card,"small",rankingMetrics.find(([id])=>id===metric)[1]);
            if(key==="airlines"){
                card.classList.add("carrier-podium");
                el(card,"small",message("Bez przypisanego przelotu")+": "+number(row.without_flights)+" / "+number(row.airframes),"muted");
            }
            if(row.representative_hex||row.hex){
                photo(card,identify({...row,hex:row.representative_hex||row.hex,type:row.type||row.label}),{signal});
                if(row.representative_hex)el(card,"small","Przykładowy egzemplarz","muted");
            }
        }
    }
    const wrap=el(panel,"div",undefined,"table-wrap ranking-table-wrap");
    wrap.tabIndex=0;
    wrap.setAttribute("role","region");
    wrap.setAttribute("aria-label",title+" · tabela");
    const list=el(wrap,"table",undefined,"ranking-table");
    const header=el(el(list,"thead"),"tr");
    el(header,"th","Nazwa").scope="col";
    for(const [id,label,help] of rankingMetrics){
        const column=el(header,"th",label,id===metric?"ranking-selected":"");
        column.scope="col";
        column.title=help;
        if(id===metric)column.setAttribute("aria-sort",key==="rare"?"ascending":"descending");
    }
    const tbody=el(list,"tbody");
    const max=Math.max(1,...rows.map(row=>row[metric]));
    for(const [index,row] of rows.entries()){
        const line=el(tbody,"tr");
        const title=el(line,"th");
        title.scope="row";
        const identity=el(title,"div",undefined,"ranking-identity");
        if(offset+index<3)line.classList.add("medal-"+(offset+index+1));
        el(identity,"span",String(offset+index+1).padStart(2,"0"),"ranking-position");
        entry(identity,row);
        const track=el(title,"div",undefined,"ranking-track");
        track.setAttribute("aria-hidden","true");
        el(track,"span").style.width=(row[metric]*100/max)+"%";
        for(const [key] of rankingMetrics)flightCount(line,"td",row,key,key===metric?"ranking-selected":"");
    }
}
function list(root,title,rows,dated=false){
    const panel=section(root,title);
    if(!rows.length){el(panel,"p","Brak pozycji w tym zestawieniu.","muted");return;}
    const headings=dated?["Egzemplarz","Model","Pierwsza detekcja"]:["Egzemplarz","Model","Przeloty dzisiaj","Przeloty łącznie"];
    table(panel,headings,rows.map(r=>dated?
        [item(r),r.model||r.type||"—",date(r.first)]:[item(r),r.model||r.type||"—",number(r.flights_today),number(r.flights_total)]),
        row=>{const target=rows.find(p=>item(p)===row[0]);if(target)showAircraft(target);});
}
export async function ranking(root,signal){
    const filters=el(root,"div",undefined,"controls panel visual-filters");
    let view="airlines",page=1,full=false;
    const nav=el(filters,"nav",undefined,"ranking-tabs");
    nav.setAttribute("aria-label","Kategorie rankingu");
    const tabs=new Map(rankingViews.map(([key,label])=>[key,button(nav,label,()=>{
        view=key;page=1;full=false;void load();
    })]));
    const metric=select(filters,"Sortuj według",rankingMetrics,"airframes",()=>{page=1;void load();});
    const help=el(root,"details",undefined,"panel ranking-help");
    el(help,"summary","Jak liczymy egzemplarze i przeloty?");
    el(help,"p","Unikalny egzemplarz to jeden ICAO HEX. Przelot oznacza sesję odbioru. Nową liczymy po co najmniej 30 minutach przerwy w odbiorze tego samego adresu. To statystyka stacji, a nie potwierdzony lot handlowy.");
    el(help,"p","Przelot przypisujemy do dnia rozpoczęcia. Egzemplarz nadal odbierany po północy pojawi się w liczniku „Unikalne dziś”.");
    el(help,"p","Samolot może należeć do kilku pozycji rankingu przewoźników. Przeloty bez wiarygodnego przypisania pozostają w sumach ogólnych.");
    el(help,"p","Szacunkowe przypisania historyczne są ujęte w sumie i oznaczone osobno.");
    const body=el(root,"div",undefined,"collection-rank-body");
    const archive=el(root,"details",undefined,"panel ranking-help");
    el(archive,"summary","Postęp kolekcji i nowe zdobycze");
    const history=el(archive,"div");
    archive.ontoggle=async()=>{
        if(!archive.open||history.childElementCount)return;
        try{
            const data=await get("/api/collector-ranking",signal);
            signal.throwIfAborted();timeline(history,data.timeline);
            list(history,"Nowe zdobycze dnia",data.today,true);
            list(history,"Nowe zdobycze tygodnia",data.week,true);
        }catch{if(!signal.aborted)el(history,"p","Nie udało się odczytać postępu kolekcji.","muted");}
    };
    let active, rollover;
    signal.addEventListener("abort",()=>{active?.abort();clearTimeout(rollover);},{once:true});
    async function load(){
        active?.abort();clearTimeout(rollover);active=new AbortController();
        const current=AbortSignal.any([signal,active.signal]);
        for(const [key,tab] of tabs)tab.setAttribute("aria-pressed",key===view);
        metric.disabled=view==="rare";
        const selected=view==="rare"?"flights_total":metric.value;
        body.replaceChildren();body.setAttribute("aria-busy","true");
        try{
            const size=full?50:10;
            const data=await get("/api/collector-ranking?"+new URLSearchParams({metric:selected,view,page,size}),current);
            current.throwIfAborted();
            rollover=setTimeout(load,Math.max(1000,data.next_day*1000-Date.now()+1000));
            el(body,"p","Dzień odbiornika · "+data.day,"ranking-note muted");
            const open=(key,row)=>row.hex?showAircraft(row):groupAircraft(root,key,row,selected,current);
            grouped(body,rankingViews.find(([key])=>key===view)[1],data[view],view,selected,open,current,(page-1)*size);
            if(data.more||full){
                const controls=el(body,"div",undefined,"controls ranking-pages");
                button(controls,full?"Wróć do TOP 10":"Rozwiń pełny ranking",()=>{full=!full;page=1;void load();});
                if(full){
                    button(controls,"Poprzednia",()=>{page--;void load();}).disabled=page===1;
                    el(controls,"span","Strona "+page);
                    button(controls,"Następna",()=>{page++;void load();}).disabled=!data.more;
                }
            }
            if(view==="airlines"&&data.unassigned_operator?.flights_total){
                const note=el(body,"p","Przeloty bez przypisanego operatora","ranking-note muted");
                el(note,"strong"," · "+number(data.unassigned_operator.flights_total));
            }
            if(view==="countries"){
                const unknown=section(body,"Kraj nieustalony");
                const row=data.unknown_country;
                if(row.airframes)button(unknown,"Zobacz egzemplarze · "+number(row.airframes),()=>open("countries",row));
                else el(unknown,"p","Wszystkie egzemplarze mają rozpoznany kraj.","muted");
                if(data.country_diagnostics.length){
                    const diagnostics=el(unknown,"details");
                    el(diagnostics,"summary","Diagnostyka rozpoznawania");
                    table(diagnostics,["Przyczyna lub rozbieżność","Egzemplarze","Z przydziałem ICAO"],
                        data.country_diagnostics.map(r=>[countryReasons[r.reason]||r.reason,number(r.total),number(r.with_allocation)]));
                }
                el(unknown,"p","Przydział ICAO jest widoczny w szczegółach egzemplarza. Sam przydział nie kwalifikuje do podium krajów rejestracji.","muted");
            }
        }catch{if(!current.aborted){el(body,"p","Nie udało się odczytać rankingu.","muted");button(body,"Spróbuj ponownie",load);}}
        finally{if(!current.aborted)body.setAttribute("aria-busy","false");}
    }
    await load();
}

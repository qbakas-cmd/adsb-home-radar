import {el,button,table,control,select,value,date,get,section,state,favorite} from "./ui.js";
import {identify,airlineBadge,photo,airframe,carrierAliases} from "./airframes.js";
import {svg} from "./plots.js";
import {flightRoute,routeText,routeLabels,fr24} from "./flight-route.js";

const subtitle=(root,text)=>el(root,"p",text,"muted");
const fail=root=>subtitle(root,"Nie udało się odczytać danych. Spróbuj ponownie.");
function openReplay(hex){state.replay=hex;location.hash="replay";}

export function radarCard(stage,plot,signal){
    const card=el(stage,"aside",undefined,"floating-airframe");
    card.hidden=true;
    card.setAttribute("aria-label","Wybrany egzemplarz");
    let last="", removed="", controller;
    function place(){
        if(card.hidden||signal.aborted)return;
        const marker=plot.querySelector('[data-aircraft="'+last+'"]');
        if(!marker)return;
        const scope=stage.getBoundingClientRect(), selected=marker.getBoundingClientRect();
        const x=selected.left+selected.width/2-scope.left;
        const y=selected.top+selected.height/2-scope.top;
        const margin=9,padding=27;
        const width=card.offsetWidth,height=card.offsetHeight;
        const minX=Math.max(margin,margin-scope.left),minY=Math.max(margin,margin-scope.top);
        const maxX=Math.min(scope.width,innerWidth-scope.left)-width-margin;
        const maxY=Math.min(scope.height,innerHeight-scope.top)-height-margin;
        if(maxX<minX||maxY<minY){card.style.visibility="hidden";return;}
        const clampX=v=>Math.max(minX,Math.min(v,maxX));
        const clampY=v=>Math.max(minY,Math.min(v,maxY));
        const candidates=[
            [clampX(x-padding-width),clampY(y-height/2)], [clampX(x+padding+36),clampY(y-height/2)],
            [clampX(x-width/2),clampY(y+padding)], [clampX(x-width/2),clampY(y-height-padding)],
        ];
        const chosen=candidates.find(([a,b])=>x<a-padding/2||x>a+width+padding/2||y<b-padding/2||y>b+height+padding/2);
        // Keep the marker visible on exceptionally short viewports as well.
        card.style.visibility=chosen?"visible":"hidden";
        if(chosen){card.style.left=chosen[0]+"px";card.style.top=chosen[1]+"px";}
    }
    const observer=new ResizeObserver(place);
    observer.observe(card);observer.observe(stage);
    addEventListener("scroll",place,{passive:true,signal});
    addEventListener("resize",place,{passive:true,signal});
    signal.addEventListener("abort",()=>{observer.disconnect();controller?.abort();},{once:true});
    return plane=>{
        const key=plane?.demo?"":plane?.hex||"";
        if(!key){removed="";last="";card.hidden=true;controller?.abort();return;}
        if(key===removed&&key===last)return;
        if(last!==key||card.hidden){
            last=key;removed="";
            controller?.abort();controller=new AbortController();
            card.replaceChildren();card.hidden=false;
            card.style.visibility="hidden";
            airframe(card,plane,{signal:controller.signal});
            const close=button(card,"×",()=>{removed=last;card.hidden=true;controller.abort();},"float-close");
            close.setAttribute("aria-label","Ukryj pływającą kartę");
        }
        place();
    };
}

function star(root,row,update){
    const buttonStar=button(root,row.favorite?"★":"☆",async()=>{
        buttonStar.disabled=true;
        try{
            if(row.favorite)state.favorites.add(row.hex);else state.favorites.delete(row.hex);
            row.favorite=await favorite(row.hex);
            buttonStar.textContent=row.favorite?"★":"☆";
            buttonStar.setAttribute("aria-pressed",Boolean(row.favorite));
            update?.();
        }catch{buttonStar.title="Spróbuj ponownie";}
        finally{buttonStar.disabled=false;}
    },"star");
    buttonStar.setAttribute("aria-label","Ulubiony · "+row.hex.toUpperCase());
    buttonStar.setAttribute("aria-pressed",Boolean(row.favorite));
}

function details(root,row,signal){
    const dialog=el(root,"dialog",undefined,"flight-dialog");
    dialog.setAttribute("aria-label","Szczegóły samolotu");
    const controller=new AbortController();
    const current=AbortSignal.any([signal,controller.signal]);
    dialog.addEventListener("close",()=>{controller.abort();dialog.remove();},{once:true});
    signal.addEventListener("abort",()=>{controller.abort();dialog.remove();},{once:true});
    const body=el(dialog,"article",undefined,"detail-profile");
    airframe(body,row,{signal:current});
    if(row.sessions!==undefined){
        subtitle(body,row.sessions+" przelotów · "+row.known_days+" dni obserwacji");
        subtitle(body,"Pierwsza detekcja · "+date(row.first));
        subtitle(body,"Ostatnia detekcja · "+date(row.last));
    }
    if(row.manufacturer||row.country)subtitle(body,[row.manufacturer,row.country].filter(Boolean).join(" · "));
    if(row.observed)subtitle(body,"Czas wyniku · "+date(row.observed));
    if(row.day)subtitle(body,"Data wyniku · "+row.day);
    const tools=el(body,"div",undefined,"controls");
    button(tools,"Flight Replay",()=>openReplay(row.hex),"primary");
    const history=el(body,"div");
    button(tools,"Ostatnie trajektorie",async()=>{
        history.replaceChildren();subtitle(history,"Odczyt historii…");
        try{
            const data=await get("/api/sessions?hex="+encodeURIComponent(row.hex),current);
            current.throwIfAborted();history.replaceChildren();
            if(!data.length)subtitle(history,"Brak zapisanych pozycji z ostatnich 30 dni.");
            else table(history,["Początek","Koniec","Próbki"],data.slice(0,8).map(s=>[date(s.start),date(s.end),s.samples]));
        }catch{if(!current.aborted){history.replaceChildren();fail(history);}}
    });
    const tracked=state.aircraft.find(p=>p.hex===row.hex);
    if(tracked?.route_session&&tracked.flight?.trim()){
        button(tools,"Sprawdź trasę",async()=>{
            const tip=subtitle(body,"Pobieranie trasy…");
            try{
                const report=await flightRoute(tracked,current);
                if(!current.aborted)tip.textContent=report?[routeLabels[report.status],report.route&&routeText(report.route)].filter(Boolean).join(" · "):routeLabels.unavailable;
            }catch{tip.textContent="Trasa niedostępna.";}
        });
    }
    fr24(tools,tracked||row);
    star(tools,row);
    const close=button(tools,"Zamknij",()=>dialog.close());
    dialog.showModal();close.focus();
}

export function spot(root,signal){
    const collector=el(root,"div",undefined,"controls collection-links");
    const profileLink=el(collector,"a","Profil kolekcjonera","button");profileLink.href="#profile";
    const rankLink=el(collector,"a","Rankingi kolekcji","button");rankLink.href="#ranking";
    const tools=el(root,"div",undefined,"panel visual-filters");
    const first=el(tools,"div",undefined,"controls");
    const second=el(tools,"div",undefined,"controls");
    const result=el(root,"div",undefined,"gallery-results");
    const summary=el(root,"div",undefined,"gallery-pagination");
    let page=1, mode="gallery", selectedRequest, rendering, timer=0, pendingFocus=state.catalogHex;
    let lastModel=[], lastPage={page:1,pages:1,total:0};
    signal.addEventListener("abort",()=>{selectedRequest?.abort();rendering?.abort();clearTimeout(timer);},{once:true});
    const defaults={q:"",operator:"",model:"",category:"",favorite:"",known:"",sort:"last"};
    let filters={...defaults,...state.catalogFilter};
    state.catalogFilter=null;
    function filter(key,v){filters[key]=v;page=1;clearTimeout(timer);timer=setTimeout(load,235);}
    for(const [key,label,hint] of [["q","Egzemplarz","ICAO lub rejestracja"],["operator","Przewoźnik","Nazwa lub kod ICAO"],["model","Model","np. A320"],["manufacturer","Producent","np. Airbus"],["country","Kraj rejestracji","np. Polska"]]){
        const input=control(first,label,{type:"search",value:filters[key]||""});input.placeholder=hint;
        input.oninput=()=>filter(key,input.value.trim());
    }
    select(second,"Kategoria",[["","Wszystkie"],["civil","Cywilne"],["military","Wojskowe"],["rescue","Ratunkowe"],["cargo","Cargo"],["helicopter","Śmigłowce"]],"",v=>filter("category",v));
    select(second,"Rzadkość",[["","Wszystkie"],["rare","Rzadkie"]],"",v=>filter("rarity",v));
    select(second,"Rozpoznanie",[["","Wszystkie"],["known","Rozpoznane"],["unknown","Nierozpoznane"]],"",v=>filter("known",v));
    select(second,"Sortuj",[["last","Ostatnia obserwacja"],["first","Pierwsza obserwacja"],["visits","Liczba przelotów"],["rare","Najrzadsze"]],"last",v=>filter("sort",v));
    control(second,"Ulubione",{type:"checkbox",value:false,action:x=>filter("favorite",x?"1":"")});
    const options=el(first,"div",undefined,"segmented");
    const modeButtons=new Map();
    for(const [key,name] of [["gallery","Galeria"],["table","Tabela"]]){
        const option=button(options,name,()=>{mode=key;draw();});
        modeButtons.set(key,option);
    }
    function draw(){
        rendering?.abort();rendering=new AbortController();
        const showing=AbortSignal.any([signal,rendering.signal]);
        for(const [key,b] of modeButtons)b.setAttribute("aria-pressed",key===mode);
        result.className=mode==="gallery"?"gallery-results gallery-grid":"gallery-results panel gallery-table";
        result.replaceChildren();summary.replaceChildren();
        const show=row=>details(root,{...row},signal);
        if(!lastModel.length)subtitle(result,"Brak samolotów dla wybranych filtrów.");
        else if(mode==="gallery")for(const row of lastModel){
            const id=identify(row);
            const card=el(result,"article",undefined,"panel gallery-card");
            photo(card,id,{signal:showing});
            const body=el(card,"div",undefined,"gallery-body");
            const top=el(body,"div",undefined,"gallery-card-head");
            button(top,id.model||id.type||"Nierozpoznany model",()=>show(row),"plain-link");
            star(top,row,()=>{if(filters.favorite)void load();});
            el(body,"small",id.registration||id.hex.toUpperCase(),"mono");
            if(row.first>=Date.now()/1000-7*86400)el(body,"small","W kolekcji od "+date(row.first),"catalog-new");
            airlineBadge(body,id);
            const footer=el(body,"div",undefined,"gallery-observation");
            el(footer,"span",row.sessions+" przelotów · "+row.known_days+" dni");
            const observed=el(footer,"time",row.last?new Date(row.last*1000).toLocaleDateString("pl-PL"):"—");
            if(row.last){observed.dateTime=new Date(row.last*1000).toISOString();observed.title=date(row.last);}
        }
        else{
            const t=el(el(result,"div",undefined,"table-wrap"),"table");
            const headers=el(el(t,"thead"),"tr");
            for(const h of ["Zdjęcie","Model / egzemplarz","Przewoźnik","Przeloty / dni","Ostatnia detekcja","Ulubiony"])el(headers,"th",h).scope="col";
            const tbody=el(t,"tbody");
            for(const row of lastModel){
                const id=identify(row), tr=el(tbody,"tr");
                photo(el(tr,"td"),id,{signal:showing});
                const identity=el(tr,"td");
                button(identity,id.model||id.type||"Nierozpoznany",()=>show(row),"plain-link");
                el(identity,"small",id.registration||id.hex.toUpperCase());
                const carrier=el(tr,"td");
                if(id.operator)airlineBadge(carrier,id);else carrier.textContent="—";
                el(tr,"td",row.sessions+" / "+row.known_days);el(tr,"td",date(row.last));
                star(el(tr,"td"),row,()=>{if(filters.favorite)void load();});
            }
        }
        el(summary,"span",lastPage.total+" egzemplarzy · strona "+lastPage.page+" / "+lastPage.pages);
        const prev=button(summary,"← Poprzednia",()=>{page--;void load();});prev.disabled=lastPage.page<=1;
        const next=button(summary,"Następna →",()=>{page++;void load();});next.disabled=lastPage.page>=lastPage.pages;
    }
    async function load(){
        selectedRequest?.abort();selectedRequest=new AbortController();
        const current=AbortSignal.any([selectedRequest.signal,signal]);
        result.setAttribute("aria-busy","true");
        try{
            const query=new URLSearchParams({...filters,page,carrier_codes:carrierAliases(filters.operator).join(",")});
            const data=await get("/api/gallery?"+query,current);
            current.throwIfAborted();lastPage=data;lastModel=data.rows;page=data.page;draw();
            if(pendingFocus){
                const hex=pendingFocus;pendingFocus=null;state.catalogHex="";
                const local=lastModel.find(row=>row.hex===hex);
                const row=local||(await get("/api/gallery?hex="+encodeURIComponent(hex),current)).rows[0];
                if(row&&!current.aborted)details(root,{...row},signal);
            }
        }catch{if(!current.aborted){result.replaceChildren();fail(result);}}
        finally{if(!current.aborted)result.setAttribute("aria-busy","false");}
    }
    void load();
}

const categories=[
    ["farthest","Najdalszy kontakt","distance_km",1,"km","#91cfff","M12 12 20 4M15 4h5v5M3 12a9 9 0 0 0 9 9m-5-9a5 5 0 0 0 5 5"],
    ["highest","Najwyższy przelot","max_alt_ft",.3048,"m","#5be1d2","M4 20 12 4l8 16M8 13h8"],
    ["lowest","Najniższy przelot","min_alt_ft",.3048,"m","#8daeff","M4 6l8 12 8-12M3 21h18"],
    ["fastest","Najszybszy przelot","max_speed_kt",1.852,"km/h","#ffc878","M13 2 4 14h7l-1 8 10-12h-8z"],
    ["slowest","Najwolniejszy przelot","slow_kt",1.852,"km/h","#c4a4ff","M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v5l-3 2"],
    ["closest","Najbliższy przelot","distance_km",1,"km","#ff9f91","M12 4v16M4 12h16M8 8h8v8H8z"]
];
function recordValue(row,field,factor,unit){return row&&unit==="km"?row[field].toLocaleString("pl-PL",{maximumFractionDigits:2})+" km":value(row?.[field],factor,unit);}
const qualityLabel={suspect:"Podejrzana pozycja",consistent:"Spójny ślad",unknown:"Bez weryfikacji"};
function recordCard(host,def,rows,signal,root){
    const [,label,field,factor,unit,accent,path]=def;
    const card=el(host,"article",undefined,"panel record-card");
    card.style.setProperty("--record-accent",accent);
    const first=rows[0];
    const top=el(card,"div",undefined,"record-heading");
    const icon=svg(top,"svg",{class:"icon",viewBox:"0 0 24 24","aria-hidden":true});
    svg(icon,"path",{d:path,stroke:"currentColor",fill:"none","stroke-width":1.5,"stroke-linejoin":"round","stroke-linecap":"round"});
    el(top,"h2",label);
    el(card,"strong",recordValue(first,field,factor,unit),"record-value");
    if(!first){subtitle(card,"Brak wyniku w tym okresie.");return;}
    if(first.evidence){
        const {quality,lat,lon,alt_ft,source,nic,nac_p,sil,rssi}=first.evidence;
        const evidence=el(card,"p",qualityLabel[quality],"cc-range-quality");evidence.dataset.quality=quality;
        if(Number.isFinite(lat))evidence.title=[lat.toFixed(5)+", "+lon.toFixed(5),value(alt_ft,.3048,"m"),
            source||"Źródło pozycji niedostępne",nic==null?"":("NIC "+nic),nac_p==null?"":("NACp "+nac_p),
            sil==null?"":("SIL "+sil),rssi==null?"":(rssi+" dBFS")].filter(Boolean).join(" · ");
    }
    const summary=el(card,"div",undefined,"record-airframe");
    airframe(summary,first,{lazy:true,signal});
    button(card,"Szczegóły rekordzisty",()=>details(root,{...first,favorite:state.favorites.has(first.hex)},signal),"plain-link");
    const ranking=el(card,"ol",undefined,"record-ranking");
    function list(items){
        for(const row of items){
            const line=el(ranking,"li");
            const id=identify(row);
            button(line,id.call,()=>details(root,{...row,favorite:state.favorites.has(row.hex)},signal),"plain-link");
            const reading=el(line,"span",recordValue(row,field,factor,unit),"mono");
            if(row.evidence)reading.title=qualityLabel[row.evidence.quality];
        }
    }
    list(rows.slice(0,5));
    if(rows.length>5)button(card,"Rozwiń ranking",event=>{
        const button=event.currentTarget;
        const expanded=button.getAttribute("aria-expanded")==="true";
        ranking.replaceChildren();list(expanded?rows.slice(0,5):rows);
        button.setAttribute("aria-expanded",!expanded);
        button.textContent=expanded?"Rozwiń ranking":"Zwiń do TOP 5";
    },"quiet-button").setAttribute("aria-expanded",false);
}
export function records(root,signal){
    const tools=el(root,"div",undefined,"controls panel visual-filters");
    let selectedRequest, stage=el(root,"div",undefined,"record-gallery"), insights=el(root,"div",undefined,"record-insights");
    insights.hidden=true;
    const control=select(tools,"Okres",[["today","Dzisiaj"],["7d","7 dni"],["30d","30 dni"],["all","Cała historia"]],"all",load);
    button(tools,"Godziny, kierunki i trasy · 7 dni",async()=>{
        insights.hidden=!insights.hidden;
        if(insights.hidden||insights.children.length)return;
        try{
            const data=await get("/api/summaries",signal);
            const panel=section(insights,"Zestawienie wykryć");
            select(panel,"Grupuj",[["hour","Godzina"],["heading","Kierunek"],["airline","Operator"],["route","Trasa"]],"hour",render);
            const rows=el(panel,"div");
            function render(key){rows.replaceChildren();if(data[key].length)table(rows,["Zestawienie","Obserwacje"],data[key].slice(0,12).map(row=>[row.label,row.count]));else subtitle(rows,"Brak danych.");}
            render("hour");
        }catch{if(!signal.aborted)fail(insights);}
    });
    let view;
    signal.addEventListener("abort",()=>{selectedRequest?.abort();view?.abort();},{once:true});
    async function load(period){
        selectedRequest?.abort();selectedRequest=new AbortController();
        const current=AbortSignal.any([signal,selectedRequest.signal]);
        stage.setAttribute("aria-busy","true");
        try{
            const data=await get("/api/records?period="+period,current);
            current.throwIfAborted();
            view?.abort();view=new AbortController();
            const render=AbortSignal.any([view.signal,signal]);
            stage.replaceChildren();
            for(const def of categories)recordCard(stage,def,data[def[0]]||[],render,root);
            if(data.range_history?.length){
                const panel=section(stage,"Historia rekordów zasięgu");
                table(panel,["Data","ICAO","Zasięg"],data.range_history.map(row=>[
                    row.observed?date(row.observed):row.day,row.hex.toUpperCase(),recordValue(row,"distance_km",1,"km")
                ]));
            }
        }catch{if(!current.aborted){stage.replaceChildren();fail(stage);}}
        finally{if(!current.aborted)stage.setAttribute("aria-busy","false");}
    }
    void load(control.value);
}

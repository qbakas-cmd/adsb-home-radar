import {getLanguage,setLanguage,message} from "./i18n.js";
import {el,button,section,link,table,control,select,value,date,get,post,chart,state,settings,set,applyTheme} from "./ui.js";
import {sky,approach,geometry,svg} from "./plots.js";
import {voices,preview,demo,reconcileQuiet} from "./audio-alerts.js";
import {installationPanel,wizard} from "./setup-wizard.js";
export {radar} from "./command-center.js";
export {spot,records} from "./visual-views.js";
export {heatmap} from "./history-map.js";
export {dashboard,replay,antenna} from "./intelligence-views.js";
const time=new Intl.DateTimeFormat("pl-PL",{timeStyle:"medium"});

const callsign=p=>p.flight||p.callsign||p.hex.toUpperCase();
const small=(root,text)=>el(root,"p",text,"muted");
const fail=(root,text="Nie udało się odczytać danych.")=>el(root,"p",text,"error");

export function skyview(root,signal){
    const panel=section(root,"Geometria widoku");
    const tools=el(panel,"div",undefined,"controls");
    let heading=0,fov=120,light="auto",drag=null;
    select(tools,"Niebo",[["auto","Automatyczne"],["day","Dzień"],["twilight","Zmierzch"],["night","Noc"]],light,v=>{light=v;update();});
    const azimuth=control(tools,"Azymut °",{value:heading,min:0,max:359,step:1,action:n=>{heading=n;update();}});
    control(tools,"Pole widzenia °",{value:fov,min:30,max:180,step:1,action:n=>{fov=n;update();}});
    const instruments=el(panel,"div",undefined,"sky-instruments");
    const readings=["Azymut centralny","Pole widzenia","Widoczne samoloty","Najwyższa elewacja"].map(label=>{
        const column=el(instruments,"div");el(column,"span",label);return el(column,"strong","—");
    });
    const track=control(tools,"Śledź samolot wybrany na radarze",{type:"checkbox",value:false,action:()=>update()});
    const drawing=chart(panel,"0 0 840 440","Azymut i kąt wzniesienia widocznych samolotów");
    drawing.style.touchAction="pan-y";
    drawing.addEventListener("pointerdown",e=>{drag=[e.pointerId,e.clientX,heading];drawing.setPointerCapture(e.pointerId);});
    drawing.addEventListener("pointermove",e=>{if(!drag||drag[0]!==e.pointerId)return;track.checked=false;heading=Math.round((drag[2]+(drag[1]-e.clientX)*fov/drawing.clientWidth+360)%360);azimuth.value=heading;update();});
    drawing.addEventListener("lostpointercapture",()=>drag=null);
    const timer=setInterval(()=>update(),60000);
    signal.addEventListener("abort",()=>clearInterval(timer),{once:true});
    const update=()=>{
        const followed=track.checked&&state.aircraft.find(p=>p.hex===state.selected);
        if(followed){heading=Math.round(geometry(state.site,followed).bearing)%360;azimuth.value=heading;}
        const {visible,maximum}=sky(drawing,state.aircraft,state.site,heading,fov,light);
        const metrics=[heading+"°",fov+"°",String(visible),maximum===null?"—":maximum.toFixed(1)+"°"];
        readings.forEach((element,i)=>element.textContent=metrics[i]);
    };
    update();
    small(panel,"Panorama jest ilustracją Beskidów. Pozycje samolotów wynikają z geometrii odbioru. Model nie uwzględnia przesłaniania przez teren.");
    return update;
}
async function identificationPanel(root,signal){
    const panel=section(root,"Jakość identyfikacji");
    small(panel,"Cała kolekcja aktywnego źródła. Procenty dotyczą wszystkich wykrytych adresów ICAO.");
    const body=el(panel,"div");
    const descriptions={conflict:"Sprzeczne dane",operator:"Brak operatora",
        type:"Brak typu ICAO",operator_and_type:"Brak operatora i typu ICAO"};
    async function load(page){
        const report=await get("/api/identification?page="+page,signal);
        signal.throwIfAborted();body.replaceChildren();
        const labels=[
            ["Unikalne ICAO",report.airframes],["Z callsignem",report.callsigns],
            ["Z operatorem",report.known_airline+" · "+report.airline_pct+"%"],
            ["Unikalni operatorzy",report.airlines],["Typy ICAO",report.types],
            ["Z rozpoznanym typem",report.known_model+" · "+report.model_pct+"%"],
            ["Oczekujące identyfikacje",report.pending],["Konflikty danych",report.conflicts],
            ["Nieudane ostatnie próby",report.failed]
        ];
        table(body,["Metryka","Wartość"],labels);
        const detail=el(body,"details");detail.open=page>1;
        el(detail,"summary","Braki i konflikty identyfikacji");
        table(detail,["ICAO HEX","Callsign","Rejestracja","Typ z odbioru","Ostatnia obserwacja","Źródło","Przyczyna","Kolejna próba"],
            report.rows.map(row=>[row.hex,row.callsign||"—",row.registration||"—",row.received_type||"—",
                date(row.last),report.source,message(descriptions[row.reason]),
                !report.enrichment?message("Wyłączona"):row.due>Date.now()/1000?date(row.due):message("W kolejce")]));
        if(page>1||report.more){
            button(detail,"Poprzednia",()=>load(page-1).catch(()=>fail(panel))).disabled=page===1;
            button(detail,"Następna",()=>load(page+1).catch(()=>fail(panel))).disabled=!report.more;
        }
    }
    await load(1);
}
export async function diagnostics(root,signal){
    const [health,audio]=await Promise.all([get("/api/station",signal),get("/api/audio",signal)]);signal.throwIfAborted();
    const internet=state.mode==="INTERNET";
    const grid=el(root,"div",undefined,"dashboard-split");
    const mb=v=>v==null?"Niedostępne":(v/1048576).toFixed(1)+" MiB";
    for(const [title,rows] of [
        [internet?"Dostawca i kolektor":"Odbiornik i kolektor",
         [["Stan",health.error||"Połączony"],["Z pozycją",health.positioned],
          ...(!internet?[["Wiadomości/s",health.message_rate??"Niedostępne"]]:[]),
          [internet?"Ostatnia migawka":"Zapis",date(health.last_success)]]],
        ["Proces i SQLite",[["Baza",mb(health.db_bytes)],["SQLite",health.sqlite],["RSS",mb(health.rss_bytes)],["Czas procesora",health.cpu_seconds+" s"],["Czas pracy",Math.floor(health.uptime/60)+" min"]]],
        ["Usługi",[["MQTT Discovery",health.mqtt],["MP3",audio.length+" / 9"],["Źródło",internet?(state.provider?.name||"INTERNET")+" · ODbL 1.0":"LOCAL · własny odbiornik"]]]
    ]){
        const panel=section(grid,title);
        for(const [key,value] of rows){
            const row=el(panel,"div",undefined,"cc-record");el(row,"span","·");el(row,"span",key);el(row,"strong",String(value??"Niedostępne"));
        }
    }
    const panel=section(grid,"Kopie i eksport");
    link(panel,"Eksport historii (JSON)","/api/export");
    small(panel,"Kopia aktywnej bazy: python maintenance.py "+(internet?"--internet ":"")+"/tmp/flight-center.sqlite");
    if(!internet){
        const report=await get("/api/radar-summary",signal).catch(()=>null);
        if(report?.recorded_range_quality==="suspect"){
            small(panel,"Podejrzany rekord zachowany w historii · "+report.recorded_range.toFixed(1)+" km");
            link(panel,"Otwórz rekordy","#records","");
        }
    }
    const logs=section(root,"Zdarzenia od otwarcia aplikacji");logs.parentElement.style.marginTop="12px";
    if(state.alerts.length)table(logs,["Czas","Kategoria","Zdarzenie"],state.alerts.map(a=>[time.format(a.now),voices[a.key],a.label]));
    else small(logs,"Brak zarejestrowanych alertów.");
    const demoButtons=el(logs,"div",undefined,"controls");
    for(const key of ["military","rare","rescue","emergency","favorite"])button(demoButtons,"DEMO · "+voices[key],()=>demo(key));
    button(demoButtons,"DEMO · Przelot na radarze",()=>state.startDemo?.());
    await identificationPanel(root,signal).catch(()=>{if(!signal.aborted)fail(root);});
    if(internet)return;
    const cpa=section(root,"Prognozowane zbliżenia · 15 minut");
    cpa.parentElement.style.marginTop="12px";
    const approaches=state.aircraft.map(p=>({p,result:approach(state.site,p)})).filter(item=>item.result)
        .sort((a,b)=>a.result.minutes-b.result.minutes).slice(0,12);
    if(approaches.length)table(cpa,["Samolot","Za min","Odległość pozioma"],approaches.map(({p,result})=>
        [callsign(p),result.minutes.toFixed(1),result.nearest.toFixed(2)+" km"]));
    else small(cpa,"Brak przewidywanych przelotów w promieniu 5 km.");
    small(cpa,"Prognoza geometryczna zakłada stały kurs i prędkość.");
}
export function options(root,signal){
    const grid=el(root,"div",undefined,"settings-center");
    const navigation=el(grid,"nav",undefined,"settings-nav");navigation.setAttribute("aria-label","Kategorie ustawień");
    const content=el(grid,"div",undefined,"settings-content");
    const categories=[];
    const icons=["M2 14h20M12 3v18M6 9a6 6 0 1 1 12 0","M12 12 20 4M3 12a9 9 0 1 0 9-9","M12 3a9 9 0 1 0 0 18z","M3 9h4l5-4v14l-5-4H3z M16 9a4 4 0 0 1 0 6","M3 5h18v13H3z M8 21h8","m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z","M3 8h18m-4-4 4 4-4 4M21 16H3m4-4-4 4 4 4","M4 5h16v15H4z M4 10h16","M4 6h16M4 12h16M4 18h16"];
    function category(label){
        const pane=section(content,label);const panel=pane.parentElement;
        const tab=button(navigation,undefined,()=>show(panel));
        const icon=svg(tab,"svg",{viewBox:"0 0 24 24",class:"settings-icon","aria-hidden":"true"});
        svg(icon,"path",{d:icons[categories.length],fill:"none",stroke:"currentColor","stroke-width":1.6});
        el(tab,"span",label);
        categories.push({panel,tab});return pane;
    }
    function show(panel){for(const item of categories){const active=item.panel===panel;item.panel.hidden=!active;item.tab.setAttribute("aria-pressed",active);}}
    const receiver=category("Stacja i źródła","◉");
    small(receiver,(state.mode||"LOCAL")+" · "+(state.mode==="INTERNET"?(state.provider?.name||"")+" · "+state.radius+" km":"Własny odbiornik")+" · "+(state.timezone||"UTC"));
    button(receiver,"Zmień tryb pracy lub źródło",async()=>{try{wizard(await get("/api/setup",signal),{editing:true});}catch{}},"primary");
    small(receiver,"HYBRID · planowany");
    const sourceStatus=small(receiver,"Odczyt stanu połączenia…");
    get("/health",signal).then(report=>sourceStatus.textContent=report.error||"Źródło połączone").catch(()=>sourceStatus.textContent="Stan niedostępny.");
    const groupsStation=el(receiver,"div",undefined,"settings-groups station-groups");
    const modeCard=el(groupsStation,"section",undefined,"settings-group");el(modeCard,"h3","Tryb pracy i status");
    for(const node of [...receiver.children])if(node!==groupsStation)modeCard.append(node);
    const infoCard=el(groupsStation,"section",undefined,"settings-group");el(infoCard,"h3","Dane stacji");
    const station=control(infoCard,"Nazwa stacji",{type:"text",value:settings.stationName,action:v=>{set("stationName",v.trim()||"Stacja ADS-B");document.getElementById("command-station-name").textContent=settings.stationName;}});station.maxLength=28;
    if(state.mode!=="INTERNET")control(infoCard,"Model odbiornika",{type:"text",value:settings.receiverLabel,action:v=>set("receiverLabel",v.trim()||"Odbiornik ADS-B")}).maxLength=28;
    const coordinates=el(groupsStation,"section",undefined,"settings-group station-coordinates");el(coordinates,"h3","Położenie odbiornika");
    const coords=el(coordinates,"form",undefined,"flow");
    if(state.mode==="INTERNET"){coords.hidden=true;small(receiver,"Lokalizację, dostawcę i obszar zmienisz przez „Zmień tryb pracy lub źródło”.");}
    const lat=control(coords,"Szerokość geograficzna",{value:state.site.lat,min:-90,max:90,step:"any"});
    const lon=control(coords,"Długość geograficzna",{value:state.site.lon,min:-180,max:180,step:"any"});
    const alt=control(coords,"Wysokość odbiornika (m n.p.m.)",{value:state.site.alt,min:-500,max:9000,step:"any"});
    for(const input of [lat,lon,alt])input.required=true;
    const save=el(coords,"button","Zapisz lokalizację","primary");save.type="submit";
    const siteResult=el(coords,"p",undefined,"muted");siteResult.setAttribute("role","status");
    coords.onsubmit=async e=>{
        e.preventDefault();save.disabled=true;
        try{state.site=await post("/api/site",{lat:Number(lat.value),lon:Number(lon.value),alt:Number(alt.value)});siteResult.textContent="Zapisano lokalizację odbiornika.";}
        catch{siteResult.textContent="Błąd zapisu lokalizacji.";}finally{save.disabled=false;}
    };
    const number=(node,label,key,min,max,type)=>control(node,label,{type,value:settings[key],min,max,step:1,action:v=>{set(key,v);applyTheme();reconcileQuiet();}});
    const toggle=(node,label,key)=>control(node,label,{type:"checkbox",value:settings[key],action:v=>{set(key,v);applyTheme();reconcileQuiet();}});
    const radar=category("Radar");
    const groups=el(radar,"div",undefined,"settings-groups");
    const group=(title,copy)=>{
        const card=el(groups,"section",undefined,"settings-group");el(card,"h3",title);small(card,copy);return card;
    };
    const movement=group("Ruch samolotów","Odczyty rzeczywistych pozycji i wizualizacja predykcji.");
    for(const [label,key] of [["Płynny ruch samolotów","smoothRadar"],["Punkty rzeczywistych pozycji","radarPoints"],["Oznaczenie ostatniego odczytu","radarLast"],["Przewidywany odcinek","radarForecast"]])toggle(movement,label,key);
    const trails=group("Ślady i etykiety","Widoczność śladów oraz opisów samolotów.");
    toggle(trails,"Ślady samolotów","radarTrails");
    number(trails,"Długość śladu (punkty)","trailLength",2,18);
    select(trails,"Etykiety samolotów",[["auto","Automatyczne"],["all","Wszystkie, gdy jest miejsce"],["selected","Tylko wybrany"]],settings.radarLabels,v=>set("radarLabels",v));
    toggle(trails,"Automatyczna prezentacja","radarCycle");
    const sweep=group("Wiązka radaru","Dekoracyjna poświata niezależna od danych ADS-B.");
    const previewRadar=el(sweep,"div",undefined,"sweep-preview");
    el(previewRadar,"div",undefined,"soft-sweep");
    toggle(sweep,"Animacja wiązki","sweepEnabled");
    for(const [label,key,min,max,unit] of [["Intensywność","sweepIntensity",0,100,"%"],["Czas obrotu","sweepPeriod",5,40," s"]]){
        const slider=control(sweep,label,{type:"range",value:settings[key],min,max,step:1});
        const reading=el(slider.parentElement,"output",slider.value+unit);
        slider.oninput=()=>{set(key,Number(slider.value));reading.textContent=slider.value+unit;applyTheme();};
    }
    const map=group("Mapa i orientacja","Skala dostępna jest bezpośrednio na radarze.");
    number(map,"Obrót radaru °","rotation",0,359);
    toggle(map,"Etykiety miejscowości","cities");
    toggle(map,"Podkład OpenStreetMap","radarTiles");

    const style=category("Wygląd i język","◐");
    const themes=[["control","Centrum kontroli"],["beskidy","Beskidy Dynamic"],["night","Night Vision"],["daylight","Daylight"]];
    const tiles=el(style,"div",undefined,"theme-tiles");
    for(const [id,label] of themes){
        const tile=button(tiles,label,()=>{
            set("theme",id);set("themeSchedule","manual");schedule.value="manual";applyTheme();
            for(const b of tiles.children)b.setAttribute("aria-pressed",b.dataset.preview===id);
        });tile.dataset.preview=id;tile.setAttribute("aria-pressed",settings.theme===id);
    }
    const change=(key,v)=>{set(key,v);applyTheme();};
    const schedule=select(style,"Harmonogram",[["legacy","Ustawienie poprzedniej wersji"],["manual","Ręczny"],["hours","Własne godziny"],["solar","Wschód i zachód słońca"]],settings.themeSchedule,v=>change("themeSchedule",v));
    select(style,"Motyw dzienny",themes,settings.dayTheme,v=>change("dayTheme",v));
    select(style,"Motyw nocny",themes,settings.nightTheme,v=>change("nightTheme",v));
    const region=el(style,"section",undefined,"settings-group");el(region,"h3","Język i region");
    select(region,"Język interfejsu",[["pl","Polski"],["en","English"]],getLanguage(),v=>{setLanguage(v);location.reload();});
    select(region,"Jednostki",[["metric","Metryczne"],["aviation","Lotnicze"]],state.units,v=>{set("unitsOverride",v);state.units=v;});
    select(region,"Format zegara",[["24","24 h"],["12","12 h"]],settings.clockFormat,v=>set("clockFormat",v));
    toggle(region,"Pokazuj UTC zamiast czasu stacji","clockUtc");
    number(style,"Początek trybu nocnego","nightFrom",0,23);
    number(style,"Koniec trybu nocnego","nightTo",0,23);
    const brightness=control(style,"Jasność nocna",{type:"range",value:settings.nightBrightness,min:20,max:100,step:1});
    const brightnessValue=el(brightness.parentElement,"output",brightness.value+"%");
    brightness.oninput=()=>{
        set("nightBrightness",Number(brightness.value));
        brightnessValue.textContent=brightness.value+"%";
        applyTheme();
    };
    const audio=category("Dźwięki i alerty","♪");
    const audioCards=el(audio,"div",undefined,"settings-groups");
    function audioCard(name){
        const pane=el(audioCards,"section",undefined,"settings-group");el(pane,"h3",name);return pane;
    }
    const playback=audioCard("Odtwarzanie i cisza"),alerts=audioCard("Kategorie alertów"), recordings=audioCard("Nagrania MP3");
    const sound=document.getElementById("sound");
    const enable=button(playback,sound.textContent,()=>sound.click());
    const syncAudio=()=>{enable.textContent=sound.textContent;enable.setAttribute("aria-pressed",sound.getAttribute("aria-pressed")==="true");};
    const audioObserver=new MutationObserver(syncAudio);audioObserver.observe(sound,{attributes:true,childList:true});
    signal.addEventListener("abort",()=>audioObserver.disconnect(),{once:true});syncAudio();
    small(playback,"Chromium może wymagać kliknięcia po otwarciu strony lub przejściu do kiosku.");
    number(playback,"Promień alertów (km)","alertsRange",5,400);
    number(playback,"Głośność %","volume",0,100,"range");
    toggle(playback,"Wycisz komunikaty","quiet");
    toggle(playback,"Wycisz według harmonogramu","quietSchedule");
    number(playback,"Początek godzin ciszy","quietFrom",0,23);
    number(playback,"Koniec godzin ciszy","quietTo",0,23);
    for(const key of ["military","rare","rescue","emergency","favorite"])toggle(alerts,voices[key],key);
    const result=small(recordings,"");result.setAttribute("role","status");
    const samples=el(recordings,"div",undefined,"audio-manager");
    const tr=(pl,en)=>getLanguage()==="en"?en:pl;
    let generation=0, busy=false;
    const rows=new Map();
    function lock(value){
        busy=value;
        for(const row of rows.values()){
            row.play.disabled=value||row.source==="missing";
            row.upload.disabled=value;
            row.remove.disabled=value||row.source!=="custom";
        }
    }
    function encode(buffer){
        const bytes=new Uint8Array(buffer);let binary="";
        for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
        return btoa(binary);
    }
    async function changeRecording(key,action,file){
        if(busy||signal.aborted)return;
        const lang=settings.audioLanguage;
        lock(true);
        try{
            const payload={lang,name:key,action};
            if(action==="upload"){
                if(!file||file.size<1||file.size>4*1024*1024)throw Error(tr("Limit 4 MiB","4 MiB limit"));
                payload.data=encode(await file.arrayBuffer());
            }
            await post("/api/audio-manager",payload);
            result.textContent=tr("Zapisano","Saved");
        }catch(error){result.textContent=tr("Nie zapisano: ","Not saved: ")+error.message;}
        finally{lock(false);await loadAudio();}
    }
    for(const [key,name] of Object.entries(voices)){
        const line=el(samples,"div",undefined,"audio-manager-row");
        const label=el(line,"div");el(label,"strong",name);
        const source=el(label,"small",tr("Sprawdzanie…","Checking…"),"muted");
        const controls=el(line,"div",undefined,"audio-manager-controls");
        const play=button(controls,tr("Odsłuch","Play"),async()=>{
            if(busy)return;lock(true);
            try{await preview(key);result.textContent=tr("Odtworzono","Played");}
            catch(error){result.textContent=error.message;}finally{lock(false);}
        });
        const input=el(controls,"input");input.type="file";input.accept=".mp3,audio/mpeg";input.hidden=true;
        const upload=button(controls,tr("Wgraj MP3","Upload MP3"),()=>input.click());
        input.onchange=()=>{const file=input.files[0];input.value="";if(file)void changeRecording(key,"upload",file);};
        const remove=button(controls,tr("Usuń własne","Remove custom"),()=>{if(confirm(tr("Usunąć własne nagranie? Plik z katalogu /audio pozostanie.","Remove custom recording? The /audio file is preserved.")))void changeRecording(key,"delete");});
        rows.set(key,{source:"missing",label:source,play,upload,remove});
    }
    select(recordings,"Język nagrań",[["pl","Polski"],["en","English"]],settings.audioLanguage,v=>{set("audioLanguage",v);loadAudio();});
    async function loadAudio(){
        const current=++generation,lang=settings.audioLanguage;
        try{
            const found=await get("/api/audio-manager?lang="+lang,signal);
            if(current!==generation||signal.aborted)return;
            for(const [key,row] of rows){
                row.source=found[key]||"missing";
                row.label.textContent=row.source==="custom"?tr("Własne nagranie","Custom recording"):row.source==="compatibility"?tr("Katalog /audio","Mounted /audio"):tr("Brak nagrania","No recording");
            }
            lock(busy);
            if(!result.textContent)result.textContent=Object.values(found).filter(x=>x!=="missing").length+" / 9";
        }catch(error){if(!signal.aborted)result.textContent=tr("Nie można odczytać MP3","Cannot load recordings");}
    }
    lock(false);loadAudio();
    const kiosk=category("Kiosk i wygaszacz","▣");
    button(kiosk,"Włącz wygaszacz teraz",()=>state.previewSaver?.());
    button(kiosk,"Pełny ekran",()=>document.getElementById("fullscreen").click());
    button(kiosk,"Tryb kioskowy",()=>document.getElementById("kiosk").click());
    small(kiosk,"Wygaszacz pokazuje zegar i pogodę dla współrzędnych stacji. Panorama pochodzi z katalogu branding.");
    number(kiosk,"Wygaszacz po minutach (0 wyłącza)","idle",0,120);
    toggle(kiosk,"Automatyczny wybór ciekawych samolotów w kiosku","kioskSpotlight");
    const collection=category("Kolekcja i osiągnięcia","☆");
    link(collection,"Profil, XP, odznaki i reguły kolekcji","#profile");
    link(collection,"PlaneSpotter i ulubione","#spot");
    small(collection,"LOCAL i INTERNET mają oddzielne kolekcje, XP i odznaki.");
    const integrations=category("Integracje","↔");
    small(integrations,"MQTT Discovery wymaga ustawień RADAR_MQTT_* w .env i ponownego uruchomienia kontenera.");
    const transfer=category("Dane i kopie","▤");
    const retentionStatus=small(transfer,"Odczyt konfiguracji…");
    const mqttStatus=small(integrations,"Odczyt MQTT Discovery…");
    get("/api/station",signal).then(report=>{
        retentionStatus.textContent=(state.mode||"LOCAL")+" · "+(report.db_bytes?(report.db_bytes/1048576).toFixed(1)+" MiB · ":"")+(report.retention_days?report.retention_days+" dni":"Bez automatycznego kasowania pozycji")+" · limit "+report.max_db_mib+" MiB"+
            (report.positions_paused?" · zapis pozycji wstrzymany":"");
        mqttStatus.textContent="MQTT Discovery · "+report.mqtt;
    }).catch(()=>{retentionStatus.textContent=mqttStatus.textContent="Stan niedostępny."});
    const system=category("System");
    link(system,"Wersja, kopie i konfiguracja","#settings").onclick=e=>{e.preventDefault();show(transfer.parentElement);};
    installationPanel(transfer,signal,{sourceAction:false});
    link(system,"Diagnostyka procesu","#health");
    show(categories[0].panel);
    link(transfer,"Eksport historii (JSON)","/api/export");
    if(state.mode==="INTERNET")return;
    small(transfer,"Zaimportuj eksport LAB JSON albo pakiet z kolekcją i archiwum. Możesz powtórzyć import tego samego pliku.");
    const file=control(transfer,"Plik JSON",{type:"file",value:""});file.accept=".json,application/json";
    const summary=small(transfer,"");summary.setAttribute("role","status");
    async function importData(read){
        try{
            const counts=await post("/api/import",await read());
            state.favorites=new Set(await get("/api/favorites",signal));
            summary.textContent="Odczytano: "+counts.aircraft+" maszyn, "+counts.favorites+" ulubionych, "+counts.sectors+" sektorów, "+counts.records+" rekordów.";
        }catch{summary.textContent="Import nie powiódł się. Sprawdź format i limit 8 MiB.";}
    }
    button(transfer,"Importuj plik",()=>importData(async()=>{
        if(!file.files[0]||file.files[0].size>8388608)throw Error();
        return JSON.parse(await file.files[0].text());
    }),"primary");
    button(transfer,"Importuj dane z tej przeglądarki",()=>importData(()=>({
        lab:JSON.parse(localStorage.getItem("adsbHomeLabV1")||"{}"),
        history:JSON.parse(localStorage.getItem("adsbHistoryV2")||"{}")
    })));
}

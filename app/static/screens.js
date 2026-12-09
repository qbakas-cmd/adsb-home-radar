import {el,button,section,link,table,control,select,value,date,get,post,chart,state,settings,set,applyTheme} from "./ui.js";
import {sky,approach,geometry} from "./plots.js";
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
    function category(label,icon){
        const pane=section(content,label);const panel=pane.parentElement;
        const tab=button(navigation,icon+"  "+label,()=>show(panel));
        categories.push({panel,tab});return pane;
    }
    function show(panel){for(const item of categories){const active=item.panel===panel;item.panel.hidden=!active;item.tab.setAttribute("aria-pressed",active);}}
    const receiver=category("Stacja i źródła","◉");
    small(receiver,(state.mode||"LOCAL")+" · "+(state.mode==="INTERNET"?(state.provider?.name||"")+" · "+state.radius+" km":"Własny odbiornik")+" · "+(state.timezone||"UTC"));
    button(receiver,"Zmień tryb pracy lub źródło",async()=>{try{wizard(await get("/api/setup",signal),{editing:true});}catch{}},"primary");
    small(receiver,"HYBRID · planowany");
    const sourceStatus=small(receiver,"Odczyt stanu połączenia…");
    get("/health",signal).then(report=>sourceStatus.textContent=report.error||"Źródło połączone").catch(()=>sourceStatus.textContent="Stan niedostępny.");
    const station=control(receiver,"Nazwa stacji",{type:"text",value:settings.stationName,action:v=>{set("stationName",v.trim()||"Stacja ADS-B");document.getElementById("command-station-name").textContent=settings.stationName;}});station.maxLength=28;
    if(state.mode!=="INTERNET")control(receiver,"Model odbiornika",{type:"text",value:settings.receiverLabel,action:v=>set("receiverLabel",v.trim()||"Odbiornik ADS-B")}).maxLength=28;
    const coords=el(receiver,"form",undefined,"flow");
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
    const radar=category("Radar","◎");
    for(const [label,key] of [["Płynny ruch samolotów","smoothRadar"],["Punkty rzeczywistych pozycji","radarPoints"],["Oznaczenie ostatniego odczytu","radarLast"],["Przewidywany odcinek","radarForecast"],["Animacja wiązki","sweepEnabled"]])toggle(radar,label,key);
    number(radar,"Długość śladu (punkty)","trailLength",2,18);
    number(radar,"Intensywność wiązki (%)","sweepIntensity",0,100);
    number(radar,"Czas obrotu wiązki (s)","sweepPeriod",5,40);
    number(radar,"Obrót radaru °","rotation",0,359);
    toggle(radar,"Etykiety miejscowości","cities");
    toggle(radar,"Ślady samolotów","radarTrails");
    select(radar,"Etykiety samolotów",[["auto","Automatyczne"],["all","Wszystkie, gdy jest miejsce"],["selected","Tylko wybrany"]],settings.radarLabels,v=>set("radarLabels",v));

    toggle(radar,"Automatycznie prezentuj samoloty na radarze","radarCycle");
    toggle(radar,"Podkład OpenStreetMap na radarze","radarTiles");
    const style=category("Wygląd","◐");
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
    toggle(style,"Pokazuj UTC zamiast czasu stacji","clockUtc");
    number(style,"Początek trybu nocnego","nightFrom",0,23);
    number(style,"Koniec trybu nocnego","nightTo",0,23);
    const brightness=control(style,"Jasność nocna",{type:"range",value:settings.nightBrightness,min:20,max:100,step:1});
    const brightnessValue=el(brightness.parentElement,"output",brightness.value+"%");
    brightness.oninput=()=>{
        set("nightBrightness",Number(brightness.value));
        brightnessValue.textContent=brightness.value+"%";
        applyTheme();
    };
    const kiosk=category("Kiosk i wygaszacz","▣");
    button(kiosk,"Pełny ekran",()=>document.getElementById("fullscreen").click());
    button(kiosk,"Tryb kioskowy",()=>document.getElementById("kiosk").click());
    small(kiosk,"Wygaszacz pokazuje zegar i pogodę dla współrzędnych stacji. Panorama pochodzi z katalogu branding.");
    number(kiosk,"Wygaszacz po minutach (0 wyłącza)","idle",0,120);
    toggle(kiosk,"Automatyczny wybór ciekawych samolotów w kiosku","kioskSpotlight");
    const audio=category("Dźwięki i alerty","♪");
    button(audio,"Włącz lub wyłącz dźwięk",()=>document.getElementById("sound")?.click());
    number(audio,"Promień alertów (km)","alertsRange",5,400);
    number(audio,"Głośność %","volume",0,100,"range");
    toggle(audio,"Wycisz komunikaty","quiet");
    toggle(audio,"Wycisz według harmonogramu","quietSchedule");
    number(audio,"Początek godzin ciszy","quietFrom",0,23);
    number(audio,"Koniec godzin ciszy","quietTo",0,23);
    for(const key of ["military","rare","rescue","emergency","favorite"])toggle(audio,voices[key],key);
    const result=small(audio,"");result.setAttribute("role","status");
    const samples=el(audio,"div",undefined,"audio-grid");
    for(const [key,name] of Object.entries(voices)){
        const b=button(samples,name,async()=>{
            b.disabled=true;result.textContent="Odtwarzanie · "+name;
            try{await preview(key);result.textContent="Odtworzono · "+name;}
            catch(error){result.textContent=error.message;}finally{b.disabled=false;}
        });
        b.dataset.voice=key;
    }
    get("/api/audio",signal).then(found=>{
        for(const item of samples.children){item.disabled=!found.includes(item.dataset.voice);item.title=item.disabled?"Plik niedostępny":"Nagranie lokalne";}
        if(!found.length)small(audio,"Dodaj prywatne pliki MP3 do katalogu audio określonego przez RADAR_AUDIO_HOST, np. test.mp3.");
        result.textContent=found.length+" / 9 dostępnych nagrań";
    }).catch(()=>{});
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
    installationPanel(transfer,signal,{sourceAction:false});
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

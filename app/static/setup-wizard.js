import {getLanguage,message,setLanguage} from "./i18n.js";
import {el,button,control,select,get,set,settings} from "./ui.js";
import {copy} from "./setup-copy.js";

const stages=["Powitanie","Źródło danych","Adres odbiornika","Test połączenia","Dane stacji","Czas i jednostki","Wygląd","Podsumowanie"];
async function setupPost(path,data,signal){
    const response=await fetch("/api/setup/"+path,{method:"POST",mode:"same-origin",redirect:"error",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(data),signal});
    const result=await response.json();
    if(!response.ok)throw Error(result.error||copy("offline"));
    return result;
}

export function wizard(existing,{editing=false}={}){
    const dlg=el(document.body,"dialog",undefined,"setup-wizard");
    dlg.setAttribute("aria-label","Kreator IKAR1090");
    const cancellation=new AbortController();
    if(!editing)dlg.addEventListener("cancel",event=>event.preventDefault());
    dlg.addEventListener("close",()=>{cancellation.abort();dlg.remove();},{once:true});
    const local=Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC";
    const providers=existing.providers||[];
    const config={mode:existing.mode||"LOCAL",feed:"",name:"",site:existing.site_set?existing.site:{lat:"",lon:"",alt:""},
        timezone:local,units:"metric",theme:"control",night_brightness:55,provider:providers[0]?.id,radius:100};
    const selectedProvider=()=>providers.find(p=>p.id===config.provider);
    const siteData=()=>Object.fromEntries(Object.entries(config.site).map(([key,v])=>[key,Number(v)]));
    let step=0,token="",sample=null;
    const frame=el(dlg,"div",undefined,"setup-frame");
    const brand=el(frame,"header",undefined,"setup-brand");
    const logo=el(brand,"img");logo.src="/static/radar-icon.svg";logo.alt="";logo.width=44;logo.height=44;
    el(brand,"strong","IKAR1090");
    const subtitle=el(brand,"small","Domowa stacja obserwacji lotniczej");subtitle.dataset.i18n="saver.subtitle";
    const progress=el(frame,"progress");progress.max=stages.length;progress.setAttribute("aria-label","Postęp konfiguracji");
    const card=el(frame,"form",undefined,"setup-card flow");
    const instructions=el(frame,"div",undefined,"setup-nav controls");
    const message=el(frame,"p",undefined,"setup-message");message.setAttribute("role","status");

    function field(label,props,change){
        const input=control(card,label,props);input.required=true;
        input.oninput=()=>change(input.value);
        return input;
    }
    async function probe(discover){
        message.textContent=copy("busy");
        for(const b of dlg.querySelectorAll("button"))b.disabled=true;
        try{
            const result=await setupPost("test",discover?{token,discover:true}:{token,mode:config.mode,feed:config.feed,provider:config.provider,radius:config.radius,site:siteData()},cancellation.signal);
            if(!result){message.textContent="Odbiornika nie wykryto. Wpisz jego adres ręcznie.";return;}
            if(config.mode==="LOCAL")config.feed=result.address;
            sample=result;render();
        }catch(error){if(!cancellation.signal.aborted)message.textContent=error.message;}
        finally{for(const b of dlg.querySelectorAll("button"))b.disabled=false;}
    }
    function render(){
        card.replaceChildren();instructions.replaceChildren();message.textContent="";
        progress.value=step+1;
        const title=step===2&&config.mode==="INTERNET"?"Dostawca i obszar obserwacji":stages[step];
        el(card,"small","Krok "+(step+1)+" z "+stages.length+" · "+title,"setup-step");
        el(card,"h1",step===0?copy("welcome"):title);
        if(step===0){
            select(card,"Język interfejsu",[["pl","Polski"],["en","English"]],getLanguage(),v=>{setLanguage(v);render();});
            el(card,"p","Wybierz własny odbiornik lub obserwuj ruch z internetu.");
            const input=field("Klucz konfiguracji",{type:"password",value:token},v=>token=v);
            input.autocomplete="off";
            el(card,"small","Instalator podaje polecenie odczytu klucza na hoście.","muted");
        }else if(step===1){
            select(card,"Tryb pracy",[["LOCAL","LOCAL · własny odbiornik"],["INTERNET","INTERNET · bez odbiornika"]],config.mode,value=>{
                config.mode=value;sample=null;render();
            });
            el(card,"p","HYBRID · planowany w wersji 0.9.7","muted");
        }else if(step===2){
            if(config.mode==="LOCAL"){
                const address=field("Adres aircraft.json",{type:"url",value:config.feed},v=>{config.feed=v.trim();sample=null;});
                address.placeholder="http://odbiornik.local/data/aircraft.json";
                button(card,"Wykryj lokalny odbiornik",()=>probe(true));
            }else{
                select(card,"Dostawca",providers.map(p=>[p.id,p.name]),config.provider,value=>{config.provider=value;sample=null;render();});
                select(card,"Promień obserwacji",(selectedProvider()?.radii||[]).map(r=>[String(r),r+" km"]),String(config.radius),
                    v=>{config.radius=Number(v);sample=null;});
                for(const [key,label,min,max] of [["lat","Szerokość geograficzna",-90,90],["lon","Długość geograficzna",-180,180]])
                    field(label,{value:config.site[key],min,max,step:"any"},v=>{config.site[key]=v;sample=null;});
                const a=el(card,"a","Dane "+(selectedProvider()?.name||"")+" · ODbL 1.0");a.href=selectedProvider()?.license||"#";
                el(card,"p","Punkt obserwacji jest używany w zapytaniu do dostawcy. Bez klucza dane odświeżają się co ok. 200 s.","muted");
            }
        }else if(step===3){
            el(card,"p",config.mode==="LOCAL"?config.feed:selectedProvider()?.name+" · "+config.radius+" km","mono");
            button(card,"Przetestuj połączenie",()=>probe(false),"primary");
            if(sample){
                el(card,"strong","Samoloty w odpowiedzi · "+sample.count);
                if(sample.sample.length){
                    const list=el(card,"ul");
                    for(const plane of sample.sample)el(list,"li",[plane.hex.toUpperCase(),plane.flight].filter(Boolean).join(" · "));
                }else el(card,"p","Połączenie działa. Aktualnie brak samolotów w odpowiedzi.","muted");
            }
        }else if(step===4){
            const name=field("Nazwa stacji",{type:"text",value:config.name},v=>config.name=v);
            name.maxLength=28;
            for(const [key,label,min,max] of [["lat","Szerokość geograficzna", -90,90],["lon","Długość geograficzna",-180,180],["alt","Wysokość anteny (m n.p.m.)",-500,9000]]){
                if(config.mode==="LOCAL")field(label,{value:config.site[key],min,max,step:"any"},v=>config.site[key]=v);
            }
        }else if(step===5){
            field("Strefa czasowa IANA",{type:"text",value:config.timezone},v=>config.timezone=v.trim());
            el(card,"small","Przykłady: Europe/Warsaw, Europe/London, UTC.","muted");
            select(card,"Jednostki Radar Live",[["metric","Metryczne"],["aviation","Lotnicze · stopy, węzły, mile morskie"]],config.units,v=>config.units=v);
        }else if(step===6){
            select(card,"Wygląd",[["control","Centrum kontroli"],["beskidy","Beskidy"],["night","Night Vision"],["daylight","Daylight"]],config.theme,v=>config.theme=v);
            field("Jasność nocna (%)",{type:"range",value:config.night_brightness,min:20,max:100,step:1},v=>config.night_brightness=Number(v));
        }else{
            el(card,"strong",config.name);
            el(card,"p",config.mode+" · "+(config.mode==="LOCAL"?config.feed:selectedProvider()?.name+" · "+config.radius+" km"),"mono");
            el(card,"p",config.site.lat+"°, "+config.site.lon+"°"+(config.mode==="LOCAL"?" · "+config.site.alt+" m n.p.m.":""));
            el(card,"p",config.timezone+" · "+(config.units==="metric"?"Jednostki metryczne":"Jednostki lotnicze"));
        }
        if(editing)button(instructions,"Anuluj",()=>dlg.close());
        if(step>0)button(instructions,copy("back"),()=>{step--;render();});
        const next=button(instructions,step===stages.length-1?copy("launch"):copy("next"),()=>card.requestSubmit(),"primary");
        next.disabled=step===3&&!sample;
        card.onsubmit=async event=>{
            event.preventDefault();
            if(step===3&&!sample)return;
            if(step<stages.length-1){
                if(step===1&&editing){
                    next.disabled=true;
                    try{
                        const prior=await setupPost("export",{token,mode:config.mode},cancellation.signal);
                        if(prior.ready)Object.assign(config,prior);
                    }catch(error){message.textContent=error.message;next.disabled=false;return;}
                }
                step++;render();return;
            }
            next.disabled=true;message.textContent="Zapisywanie konfiguracji…";
            try{
                const site=siteData();
                const saved=await setupPost("save",{token,config:{...config,site}},cancellation.signal);
                set("stationName",saved.name);set("theme",saved.theme);set("nightBrightness",saved.night_brightness);
                location.hash="radar";location.reload();
            }catch(error){message.textContent=error.message;next.disabled=false;}
        };
    }
    render();dlg.showModal();
}

export function installationPanel(root,signal,{sourceAction=true}={}){
    const version=el(root,"p","Odczyt wersji…");
    let installed="";
    get("/api/version",signal).then(report=>{installed=report.version;version.textContent="Zainstalowano "+installed+" · "+report.mode;})
        .catch(()=>version.textContent="Nie udało się odczytać wersji.");
    if(sourceAction)button(root,"Zmień tryb pracy lub źródło",async()=>{
        try{wizard(await get("/api/setup",signal),{editing:true});}catch{}
    });
    const status=el(root,"p",undefined,"muted");status.setAttribute("role","status");
    button(root,"Sprawdź wydania GitHub",async()=>{
        status.textContent="Sprawdzanie opublikowanych wydań…";
        try{
            const endpoint="https://api.github.com/repos/qbakas-cmd/adsb-home-radar/releases/latest";
            const res=await fetch(endpoint,{signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
            if(res.status===404){status.textContent="Repozytorium nie ma opublikowanego stabilnego wydania.";return;}
            if(!res.ok)throw Error();
            const release=await res.json();
            const parts=tag=>tag?.match(/^v?(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?(-[\w.-]+)?$/);
            const available=parts(release.tag_name),local=parts(installed);
            let newer=null;
            if(available&&local){
                const difference=[1,2,3,4].map(i=>Number(available[i]||0)-Number(local[i]||0)).find(n=>n!==0)??0;
                newer=difference>0||difference===0&&Boolean(local[5])&&!available[5];
            }
            status.textContent=(newer===true?"Dostępna aktualizacja":newer===false?"Brak nowszego wydania":"Najnowsze opublikowane wydanie")+
                " · "+release.tag_name;
            const link=el(status,"a"," Zmiany w wydaniu");link.href="https://github.com/qbakas-cmd/adsb-home-radar/releases/latest";
            link.target="_blank";link.rel="noopener noreferrer";
        }catch{if(!signal.aborted)status.textContent="Nie można teraz odczytać wydań GitHub.";}
    });
    const secret=control(root,"Klucz konfiguracji",{type:"password",value:""});
    secret.autocomplete="off";
    button(root,"Eksportuj konfigurację stacji",async()=>{
        try{
            const config=await setupPost("export",{token:secret.value},signal);
            Object.assign(config,{name:settings.stationName,theme:settings.theme,
                night_brightness:settings.nightBrightness,units:config.units??"metric"});
            const url=URL.createObjectURL(new Blob([JSON.stringify({schema:1,config},null,2)],{type:"application/json"}));
            const download=el(null,"a");download.href=url;download.download="IKAR1090-config.json";download.click();
            setTimeout(()=>URL.revokeObjectURL(url),1000);
            status.textContent="Wyeksportowano konfigurację stacji.";
        }catch(error){status.textContent=error.message;}
    });
    const file=control(root,"Import ustawień stacji",{type:"file",value:""});file.accept=".json,application/json";
    button(root,"Wczytaj i sprawdź konfigurację",async()=>{
        try{
            if(!file.files[0]||file.files[0].size>65536)throw Error("Wybierz plik konfiguracji (do 64 KiB).");
            const data=JSON.parse(await file.files[0].text());
            if(data.schema!==1)throw Error("Nieobsługiwana wersja formatu.");
            const saved=await setupPost("save",{token:secret.value,config:data.config},signal);
            set("stationName",saved.name);set("theme",saved.theme);set("nightBrightness",saved.night_brightness);
            location.reload();
        }catch(error){status.textContent=error.message;}
    });
    el(root,"p","Kopia SQLite na hoście: bash app/install.sh backup. Eksport konfiguracji obejmuje adres odbiornika i współrzędne.","muted");
}

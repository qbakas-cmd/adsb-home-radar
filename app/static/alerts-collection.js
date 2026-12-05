var specialFields=["spRare","spMilitary","spRescue","spEmergency","spFavorite","spVoice","spSound","spNight"],specialDefaults={spRare:true,spMilitary:true,spRescue:true,spEmergency:true,spFavorite:true,spVoice:false,spSound:true,spNight:false},specialSeen=Object.create(null),specialQueue=[],specialTimer=null,specialAudioReady=false;
function specialEnabled(k){return typeof USER_CONFIG[k]==="boolean"?USER_CONFIG[k]:specialDefaults[k];}
var voiceKeys=["military","rare","rescue","emergency","favorite","startup","offline","online","test"],voiceAssets={},voiceQueue=[],voiceBusy=false,voiceFeedState=null,voiceFailures=0;
function voiceOptions(form){return {spVolume:form?Number($("spVolume").value):Math.max(0,Math.min(100,Number.isFinite(USER_CONFIG.spVolume)?USER_CONFIG.spVolume:80))};}
function voiceHealth(){var n=voiceKeys.filter(function(k){return voiceAssets[k]&&voiceAssets[k].readyState>=2;}).length;$("spHealth").textContent="Lokalne MP3: "+n+"/"+voiceKeys.length+" gotowych";}
voiceKeys.forEach(function(k){var a=new Audio();voiceAssets[k]=a;a.preload="metadata";a.addEventListener("canplay",voiceHealth);a.addEventListener("error",voiceHealth);a.src="/audio/"+k+".mp3";a.load();});
function specialLoadForm(){specialFields.forEach(function(k){$(k).checked=specialEnabled(k);});$("spVolume").value=voiceOptions(false).spVolume;voiceHealth();}
function playRecording(k,c){return new Promise(function(resolve,reject){if(quietHours()){resolve();return;}var a=voiceAssets[k];if(!a){reject(Error("Brak pliku"));return;}var timer=setTimeout(function(){a.pause();done(Error("Timeout audio"));},15000);function done(err){clearTimeout(timer);a.onended=null;a.onerror=null;err?reject(err):resolve();}a.onended=function(){done();};a.onerror=function(){done(Error("Brak lub błąd MP3"));};a.volume=c.spVolume/100;try{a.currentTime=0;a.play().catch(done);}catch(e){done(e);}});}
async function drainVoice(){if(voiceBusy)return;voiceBusy=true;try{while(voiceQueue.length){var q=voiceQueue.shift();if(quietHours())continue;try{if(q.test)$("spStatus").textContent="Odtwarzanie MP3…";await playRecording(q.key,q.c);if(q.test)$("spStatus").textContent="Test OK · "+q.key+".mp3";}catch(e){if(q.test)$("spStatus").textContent="Błąd: "+e.message;try{chime();}catch(err){}}}}finally{voiceBusy=false;}}
function specialSpeak(key,test){if(quietHours()){if(test)$("spStatus").textContent="Tryb cichy · 19:00–06:00";return;}if(!voiceKeys.includes(key))return;var q={key:key,test:test,c:voiceOptions(test)};if(key==="emergency"){if(voiceQueue.length>=12)voiceQueue.pop();voiceQueue.unshift(q);}else{if(voiceQueue.length>=12)return;voiceQueue.push(q);}drainVoice();}
$("spTest").onclick=function(){specialSpeak($("spSample").value,true);};
function voiceFeed(ok){if(ok){voiceFailures=0;var k=voiceFeedState===null?"startup":voiceFeedState===false?"online":null;voiceFeedState=true;if(k&&specialEnabled("spVoice")&&!quietHours())specialSpeak(k,false);}else if(++voiceFailures>=3&&voiceFeedState!==false){voiceFeedState=false;if(specialEnabled("spVoice")&&!quietHours())specialSpeak("offline",false);}}
function specialShow(){if(specialTimer||!specialQueue.length)return;if(typeof idleWake==="function")idleWake(true);var e=specialQueue.shift(),el=$("specialAlert");el.style.borderColor=e.color;$("specialCategory").style.color=e.color;$("specialCategory").textContent=(e.demo?"DEMO · ":"")+e.label;$("specialTitle").textContent=e.title;$("specialDetails").textContent=e.details;el.style.display="block";
 if(!quietHours()){if(specialEnabled("spVoice"))specialSpeak(e.key,false);else if(specialEnabled("spSound")){try{chime();}catch(err){}}}
 specialTimer=setTimeout(specialDismiss,12000);}
function specialDismiss(){clearTimeout(specialTimer);specialTimer=null;$("specialAlert").style.display="none";specialShow();}
$("specialClose").onclick=specialDismiss;
var specialRare={A388:"Airbus A380",B748:"Boeing 747-8",BLCF:"Boeing Dreamlifter",A337:"Airbus Beluga XL",A3ST:"Airbus Beluga",AN22:"Antonow An-22",A124:"Antonow An-124",C5M:"Lockheed C-5M Galaxy"};
function militaryFlag(a){return (Number(a.dbFlags)&1)!==0;}
var liveMetaCache=new Map(),liveMetaQueue=[],liveMetaActive=0;
function liveMetaPump(){while(liveMetaActive<2&&liveMetaQueue.length){let hex=liveMetaQueue.shift();liveMetaActive++;spotGet("/aircraft-db/aircraft/"+encodeURIComponent(hex)).then(function(m){liveMetaCache.set(hex,{data:m,until:Date.now()+86400000});}).catch(function(){liveMetaCache.set(hex,{until:Date.now()+300000});}).finally(function(){liveMetaActive--;liveMetaPump();});}}
function liveMetaApply(a,hex){var c=liveMetaCache.get(hex);if(c&&c.until>Date.now()){var m=c.data;if(m){a.t=a.t||m.icao_type;a.r=a.r||m.registration;a.desc=a.desc||m.model;if(/^1[01]{1,3}$/.test(String(m.flags)))a.dbFlags=(Number(a.dbFlags)||0)|1;}return;}if(liveMetaQueue.length>=200)return;if(liveMetaCache.size>=20000)liveMetaCache.delete(liveMetaCache.keys().next().value);liveMetaCache.set(hex,{until:Date.now()+60000});liveMetaQueue.push(hex);liveMetaPump();}
var militaryDiag={raw:0,flagged:0,positioned:0,missing:0,last:"—"};
function specialObserve(a,x,p,now){var type=String(a.t||p.type||"").toUpperCase(),cs=p.cs||a.hex,flags=Number(a.dbFlags)||0,cat=null;
 if(specialEnabled("spEmergency")&&["7500","7600","7700"].includes(String(a.squawk)))cat=["emergency","Kod awaryjny "+a.squawk,"#ff5555"];
 else if(specialEnabled("spRescue")&&/^(LPR|RATOWNIK)[0-9]+$/i.test(cs))cat=["rescue","Prawdopodobny lot ratunkowy","#91dc83"];
 else if(specialEnabled("spMilitary")&&militaryFlag(a))cat=["military","Samolot oznaczony jako wojskowy","#ff9e55"];
 else if(specialEnabled("spRare")&&specialRare[type])cat=["rare","Nietypowy samolot","#e9b74e"];
 else if(specialEnabled("spFavorite")&&lab.favorites.includes(String(a.hex).toLowerCase()))cat=["favorite","Ulubiony samolot","#c99aff"];
 if(!cat)return;var key=String(a.hex)+":"+cat[0]+(cat[0]==="emergency"?a.squawk:"");if(specialSeen[key]&&now-specialSeen[key]<3600000)return;specialSeen[key]=now;
 var title=specialRare[type]||[type,cs].filter(Boolean).join(" "),h=labAlt(a),details=[cs,p.reg,p.airline,x.d.toFixed(1)+" km",h===null?"":Math.round(h)+" m",Number.isFinite(a.gs)?Math.round(a.gs*1.852)+" km/h":""].filter(Boolean).join(" · ");
 labEvent("special:"+key,cat[1]+" · "+title,now);if(specialQueue.length<12){var event={key:cat[0],label:cat[1],title:title,details:details,color:cat[2]};if(cat[0]==="emergency")specialQueue.unshift(event);else specialQueue.push(event);specialShow();}
}
var LAB_KEY="adsbHomeLabV1", lab={sites:{},planes:{},events:[],favorites:[],skyDir:0,skyFov:120},labTab="alerts",labLast=0,labLive={},labSeen=Object.create(null),labError="",labFilter="";
try{var oldLab=JSON.parse(localStorage.getItem(LAB_KEY)||"null");if(oldLab&&oldLab.sites&&oldLab.planes)lab=Object.assign(lab,oldLab);}catch(e){}
var labSiteKey=HOME_LAT.toFixed(5)+","+HOME_LON.toFixed(5),labSite=lab.sites[labSiteKey]||(lab.sites[labSiteKey]={bins:Array.from({length:72},function(){return [0,0,0,0];})});
function labSave(){try{localStorage.setItem(LAB_KEY,JSON.stringify(lab));labError="";}catch(e){labError="Brak miejsca lub dostępu do pamięci lokalnej."}}
function labAlt(a){return typeof a.alt_geom==="number"?a.alt_geom*.3048:typeof a.alt_baro==="number"?a.alt_baro*.3048:null;}
function labEvent(key,msg,now){if(labSeen[key]&&now-labSeen[key]<3600000)return;labSeen[key]=now;lab.events.unshift({time:now,msg:msg});lab.events=lab.events.slice(0,150);}
function labObserve(all,now,data){
 labLive={time:now,count:all.length,messages:data.messages,raw:(data.aircraft||[]).length};
 var raw=data.aircraft||[];raw.forEach(function(a){var hex=String(a.hex||"").toLowerCase();if(/^[0-9a-f]{6}$/.test(hex))liveMetaApply(a,hex);});militaryDiag.raw=raw.length;militaryDiag.flagged=raw.filter(militaryFlag).length;militaryDiag.positioned=all.filter(function(x){return militaryFlag(x.ac);}).length;militaryDiag.missing=raw.filter(function(a){return a.dbFlags==null;}).length;if(militaryDiag.flagged)militaryDiag.last=new Date(now).toLocaleString("pl-PL");
 all.forEach(function(x){var a=x.ac,h=labAlt(a),b=bearing(HOME_LAT,HOME_LON,a.lat,a.lon),idx=Math.floor(((b%360+360)%360)/5),band=h===null?-1:h<3000?0:h<6000?1:h<9000?2:3;
 if(band>=0)labSite.bins[idx][band]=Math.max(labSite.bins[idx][band],x.d);
 var hex=String(a.hex||"").toLowerCase();if(!/^[0-9a-f]{6}$/.test(hex))return;
 var p=lab.planes[hex],fresh=!p;if(!p){if(Object.keys(lab.planes).length>=10000){specialObserve(a,x,{cs:(a.flight||"").trim()||hex,type:a.t||"",reg:a.r||""},now);return;}p=lab.planes[hex]={first:now,last:0,count:0,max:0,min:x.d};}
 if(!p.last||now-p.last>1800000)p.count++;p.last=now;p.max=Math.max(p.max,x.d);p.min=Math.min(p.min,x.d);p.cs=(a.flight||"").trim()||p.cs||hex;p.type=a.t||p.type||"";if(a.desc&&!p.model)p.model=String(a.desc);p.reg=a.r||p.reg||"";p.airline=airlineName(p.cs)||p.airline||"";p.military=!!(a.dbFlags&1)||p.military||false;if(h!==null)p.low=Number.isFinite(p.low)?Math.min(p.low,h):h;if(Number.isFinite(a.gs))p.speed=Math.max(p.speed||0,a.gs*1.852);
 specialObserve(a,x,p,now);
 if(fresh&&/^(A388|B748|BLCF|A337)$/.test(p.type))labEvent(hex+"rare","Ciekawy typ: "+p.type+" · "+p.cs,now);
 if(["7500","7600","7700"].indexOf(String(a.squawk))>=0)labEvent(hex+a.squawk,"Kod transpondera "+a.squawk+" · "+p.cs,now);
 if(lab.favorites.indexOf(hex)>=0)labEvent(hex+"fav","Ulubiony samolot: "+p.cs,now);
 });
 if(now-labLast>60000){labLast=now;labSave();}if($("labPanel").style.display==="block"&&labTab!=="spot"&&labTab!=="demo"&&(labTab!=="sky"||!$("labBody").contains(document.activeElement)))labRender();
}
function labNode(tag,txt,parent){var e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(parent)parent.appendChild(e);return e;}
function labTable(root,heads,rows){var t=labNode("table",undefined,root),tr=t.insertRow();heads.forEach(function(h){labNode("th",h,tr);});rows.forEach(function(row){var tr=t.insertRow();row.forEach(function(v){labNode("td",String(v),tr);});});return t;}
function labSvg(root,view){var s=document.createElementNS("http://www.w3.org/2000/svg","svg");s.setAttribute("viewBox",view);root.appendChild(s);return s;}
function labShape(s,tag,attrs,txt){var e=document.createElementNS("http://www.w3.org/2000/svg",tag);Object.keys(attrs).forEach(function(k){e.setAttribute(k,attrs[k]);});if(txt!==undefined)e.textContent=txt;s.appendChild(e);return e;}


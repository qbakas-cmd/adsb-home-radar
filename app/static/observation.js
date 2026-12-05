function labRender(){var root=$("labBody");root.textContent="";
 if(labError)labNode("p",labError,root);
 if(labTab==="demo"){demoPanel(root);}
 else if(labTab==="range"){
 labNode("h3","Rzeczywisty zasięg anteny · sektory 5°",root);
 var max=Math.max(0,...labSite.bins.map(function(b){return Math.max(...b);})),scale=Math.max(50,Math.ceil(max/50)*50);
 var layout=labNode("div",undefined,root);layout.className="coverageLayout";
 var svg=labSvg(layout,"-120 -120 240 240"),panel=labNode("div",undefined,layout);panel.className="coverageStats";
 var colors=["#56d8e4","#91dc83","#f6c85f","#e68bbd"],names=["< 3 km","3–6 km","6–9 km","≥ 9 km"];
 labShape(svg,"circle",{cx:0,cy:0,r:100,fill:"#071d28",opacity:.75});
 for(var deg=0;deg<360;deg+=30){var a=deg*Math.PI/180;labShape(svg,"line",{x1:0,y1:0,x2:100*Math.sin(a),y2:-100*Math.cos(a),stroke:"#28505d","stroke-width":.4});}
 colors.forEach(function(c,j){var d="";labSite.bins.forEach(function(b,i){var r=(b[j]||0)/scale*100;if(!r)return;var a=i*5*Math.PI/180,z=(i+1)*5*Math.PI/180;d+="M0 0 L"+r*Math.sin(a)+" "+(-r*Math.cos(a))+" A"+r+" "+r+" 0 0 1 "+r*Math.sin(z)+" "+(-r*Math.cos(z))+" Z ";});if(d)labShape(svg,"path",{d:d,fill:c,"fill-opacity":.18,stroke:c,"stroke-width":.3,"stroke-opacity":.55});});
 [25,50,75,100].forEach(function(v){labShape(svg,"circle",{cx:0,cy:0,r:v,fill:"none",stroke:"#54848d","stroke-width":.5});labShape(svg,"text",{x:3,y:-v+5,fill:"#a3c8ce","font-size":4.5},Math.round(v*scale/100)+" km");});
 ["N","E","S","W"].forEach(function(t,i){var a=i*Math.PI/2;labShape(svg,"text",{x:110*Math.sin(a),y:-110*Math.cos(a)+2,fill:"#bce4e5","font-size":7,"text-anchor":"middle"},t);});
 labShape(svg,"circle",{cx:0,cy:0,r:2,fill:"#ffd24d"});
 labNode("h3","Maksymalny zasięg",panel);labNode("strong",max.toFixed(1)+" km",panel);
 colors.forEach(function(c,j){var p=labNode("p",undefined,panel);p.style.color=c;var vals=labSite.bins.map(function(b){return b[j]||0;});labNode("span","● "+names[j]+" n.p.m.",p);labNode("strong",Math.max(...vals)>0?Math.max(...vals).toFixed(1)+" km":"Brak danych",p);});
 labNode("small","Sektory z odbiorem: "+labSite.bins.filter(function(b){return b.some(function(v){return v>0;});}).length+" / 72",panel);
 labNode("p","Dane zbierane tylko przy otwartej stronie. Każdy sektor pokazuje rzeczywisty maksymalny zasięg, nie gwarantowane pokrycie.",root);
 }else if(labTab==="spot"){
 spotRender(root);
 }else if(labTab==="sky"){
 labNode("h3","SkyView · azymut i elewacja",root);
 var controls=labNode("div",undefined,root);[["Kierunek °","skyDir",0,359],["Pole widzenia °","skyFov",30,180]].forEach(function(a){var l=labNode("label",a[0]+" ",controls),i=labNode("input",undefined,l);i.type="number";i.min=a[2];i.max=a[3];i.value=lab[a[1]];i.onchange=function(){if(i.checkValidity()&&i.value!==""){lab[a[1]]=Number(i.value);labSave();labRender();}};});
 var svg=labSvg(root,"0 0 600 300");svg.classList.add("skyPanorama");var defs=labShape(svg,"defs",{}),g=labShape(defs,"linearGradient",{id:"skyGradient",x1:"0",y1:"0",x2:"0",y2:"1"});[["0%","#08172f"],["65%","#184965"],["100%","#d09b72"]].forEach(function(a){labShape(g,"stop",{offset:a[0],"stop-color":a[1]});});labShape(svg,"rect",{width:600,height:300,fill:"url(#skyGradient)"});labShape(svg,"path",{d:"M0 270 L0 259 40 253 72 261 125 247 160 257 211 244 249 257 301 251 350 260 404 242 450 253 490 245 540 257 600 250 600 300 0 300 Z",fill:"#203e4d"});labShape(svg,"path",{d:"M0 279 L50 269 100 275 154 264 210 279 270 269 330 276 390 265 450 277 510 267 560 275 600 269 600 300 0 300 Z",fill:"#0b2430"});labShape(svg,"text",{x:590,y:294,fill:"#a5c8d7","font-size":9,"text-anchor":"end"},"PANORAMA ILUSTRACYJNA");
 [0,30,60,90].forEach(function(v){var y=270-v*2.8;labShape(svg,"line",{x1:0,x2:600,y1:y,y2:y,stroke:"#42677e"});labShape(svg,"text",{x:4,y:y-3,fill:"#9ec5e8","font-size":11},v+"°");});
 lastAll.forEach(function(x){var a=x.ac,h=labAlt(a);if(h===null)return;var b=bearing(HOME_LAT,HOME_LON,a.lat,a.lon),d=((b-lab.skyDir+540)%360)-180,el=Math.atan2(h-HOME_ALT_M-x.d*x.d*1000/(2*6371),x.d*1000)*180/Math.PI;if(Math.abs(d)>lab.skyFov/2||el<0)return;var px=300+d/lab.skyFov*600,py=270-el*2.8;labShape(svg,"path",{d:"M-12 0 L-3 -1 -1 -7 1 -7 3 -1 12 0 12 2 3 2 2 6 -2 6 -3 2 -12 2 Z",transform:"translate("+px+" "+py+")",fill:"#64dce8",stroke:"#081725","stroke-width":.7});labShape(svg,"text",{x:px+6,y:py-5,fill:"#fff","font-size":10},(a.flight||a.hex).trim());});
 labNode("p","Widok geometryczny, bez przeszkód terenowych i refrakcji. Kierunek 0° = północ.",root);
 }else if(labTab==="alerts"){
 labNode("h3","Prognozowane zbliżenia w ciągu 15 minut",root);var rows=[];
 lastAll.forEach(function(x){var a=x.ac;if(!(a.gs>0)||!Number.isFinite(a.track))return;var b=bearing(HOME_LAT,HOME_LON,a.lat,a.lon)*Math.PI/180,t=a.track*Math.PI/180,v=a.gs*1.852/60,px=x.d*Math.sin(b),py=x.d*Math.cos(b),vx=v*Math.sin(t),vy=v*Math.cos(t),m=-(px*vx+py*vy)/(v*v);if(m>=0&&m<=15){var dist=Math.hypot(px+vx*m,py+vy*m);if(dist<=5)rows.push([(a.flight||a.hex).trim(),m.toFixed(1),dist.toFixed(2)]);}});rows.sort(function(a,b){return Number(a[1])-Number(b[1]);});labTable(root,["Samolot","Za min","Odległość pozioma km"],rows);labNode("p","Prognoza zakłada stały kurs i prędkość; nie jest informacją operacyjną.",root);
 labNode("h3","Zdarzenia",root);labTable(root,["Czas","Zdarzenie"],lab.events.slice(0,50).map(function(e){return [new Date(e.time).toLocaleString(),e.msg];}));
 }else{
 labNode("h3","Diagnostyka wojskowych",root);labTable(root,["Parametr","Wartość"],[["Alert wojskowy",specialEnabled("spMilitary")?"Włączony":"Wyłączony"],["Tryb cichy",quietHours()?"Tak (tylko wizualnie)":"Nie"],["Samoloty w feedzie",militaryDiag.raw],["Wojskowe (feed + lokalna baza)",militaryDiag.flagged],["Wojskowe z pozycją",militaryDiag.positioned],["Brak pola dbFlags",militaryDiag.missing],["Ostatnia flaga wojskowa w tej sesji",militaryDiag.last],["Cache lokalnych metadanych",liveMetaCache.size],["Kolejka zapytań",liveMetaQueue.length]]);labNode("h3","Diagnostyka odbioru",root);labTable(root,["Parametr","Wartość"],[["Ostatnia poprawna odpowiedź",labLive.time?new Date(labLive.time).toLocaleString():"Brak"],["Wiek danych",labLive.time?Math.round((Date.now()-labLive.time)/1000)+" s":"—"],["Samoloty z pozycją",labLive.count||0],["Wszystkie rekordy odbiornika",labLive.raw||0],["Licznik wiadomości",labLive.messages===undefined?"Brak pola":labLive.messages],["Kolekcja",Object.keys(lab.planes).length]]);
 var b=labNode("button","Eksport LAB JSON",root);b.onclick=function(){var u=URL.createObjectURL(new Blob([JSON.stringify(lab,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="adsb-lab.json";a.click();setTimeout(function(){URL.revokeObjectURL(u);},1000);};
 }}
function openLabView(tab){labTab=tab;var standalone=["range","spot","sky"].includes(tab);$("labTitle").textContent=({range:"Zasięgi anteny",spot:"PlaneSpotter",sky:"SkyView"})[tab]||"Laboratorium ADS-B";$("labNav").style.display=standalone?"none":"flex";$("labPanel").style.display="block";labRender();} $("rangebtn").onclick=function(){openLabView("range");};$("spotbtn").onclick=function(){openLabView("spot");};$("skybtn").onclick=function(){openLabView("sky");};$("labbtn").onclick=function(){openLabView("alerts");};$("labClose").onclick=function(){$("labPanel").style.display="none";labSave();};$("labNav").onclick=function(e){if(e.target.dataset.lab){labTab=e.target.dataset.lab;labRender();}};window.addEventListener("pagehide",labSave);
var demoTimer=null,demoStartTime=0,demoEntered=false,demoActiveAlert=false;
var demoCases=[["Nietypowy samolot","Airbus A380","#e9b74e"],["Samolot oznaczony jako wojskowy","Boeing C-17","#ff9e55"],["Prawdopodobny lot ratunkowy","Eurocopter EC135","#91dc83"],["Kod awaryjny 7700","Boeing 737","#ff5555"],["Ulubiony samolot","Antonow An-124","#c99aff"]];
function demoAlert(i){var c=demoCases[i];if(specialQueue.length>=12)return;specialQueue.push({key:["rare","military","rescue","emergency","favorite"][i],demo:true,label:c[0],title:c[1],details:"18 km · 2500 m · 450 km/h",color:c[2]});specialShow();}
function demoOpen(){ $("labPanel").style.display="none";setView("radar");$("demoBanner").style.display="block";}
function demoPanel(root){labNode("h3","Symulator DEMO",root);labNode("p","Fikcyjne alerty i ruch na radarze. Bez zapisu do historii, kolekcji i statystyk. Dźwięk respektuje ustawienia głosu i tryb nocny.",root);
demoCases.forEach(function(c,i){var b=labNode("button",c[0]+" · "+c[1],root);b.onclick=function(){demoOpen();$("demoInfo").textContent="Test alertu";demoAlert(i);};});
var b=labNode("button","Test kolejki wszystkich alertów",root);b.onclick=function(){demoOpen();$("demoInfo").textContent="Test kolejki";demoCases.forEach(function(c,i){demoAlert(i);});};
var f=labNode("button","Symulacja przelotu i wejścia w strefę",root);f.onclick=demoStart;
}
function demoStart(){if(demoTimer)clearInterval(demoTimer);demoStartTime=Date.now();demoEntered=false;demoOpen();demoTimer=setInterval(function(){if(Date.now()-demoStartTime>=60000){demoStop();return;}renderBigRadar();},250);renderBigRadar();}
function demoDraw(svg){if(!demoTimer)return;var t=Math.min(1,(Date.now()-demoStartTime)/60000),start=Math.max(bigKm*.85,RADIUS_KM*1.2),end=-start,x=start*(1-2*t),y=Math.min(RADIUS_KM*.25,bigKm*.15),d=Math.hypot(x,y),b=(Math.atan2(x,y)*180/Math.PI+360)%360;
$("demoInfo").textContent="A380 · "+d.toFixed(1)+" km · CPA "+y.toFixed(1)+" km za "+Math.max(0,30-t*60).toFixed(0)+" s";
if(!demoEntered&&d<=RADIUS_KM){demoEntered=true;demoAlert(0);}
if(d>bigKm)return;var p=polarB(b,d),hd=270-RADAR_UP_DEG;
svg.appendChild(svgEl("polygon",{points:"0,-6 4,6 0,3 -4,6",transform:"translate("+p.x+","+p.y+") rotate("+hd+")",fill:"#e68bbd",stroke:"#fff","stroke-width":.6}));
svg.appendChild(svgText("DEMO A380",{x:p.x+5,y:p.y-5,fill:"#e68bbd","font-size":5,"font-weight":"bold",stroke:"#07121c","stroke-width":.7,"paint-order":"stroke"}));}
function demoStop(){if(demoTimer)clearInterval(demoTimer);demoTimer=null;specialQueue=specialQueue.filter(function(e){return !e.demo;});if($("specialCategory").textContent.indexOf("DEMO · ")===0)specialDismiss();$("demoBanner").style.display="none";renderBigRadar();}
$("demoStop").onclick=demoStop;
enrichArchive();persistHistory();
setView("radar");

setInterval(tick, POLL_MS);
tick();

themeApply();setInterval(themeApply,60000);
var idleLast=Date.now(),idleActive=false,idleSuppressUntil=0;
function idleMinutes(){var n=Number(USER_CONFIG.idleMinutes);return USER_CONFIG.idleMinutes!=null&&[0,1,3,5,10,15,30].includes(n)?n:5;}
function idleTick(){var now=new Date();$("idleClock").textContent=now.toLocaleTimeString("pl-PL",{hour:"2-digit",minute:"2-digit",hour12:false});var d=now.toLocaleDateString("pl-PL",{weekday:"long",day:"numeric",month:"long",year:"numeric"});$("idleDate").textContent=d.charAt(0).toUpperCase()+d.slice(1);var phase=Math.floor(now.getTime()/60000)%9;$("idleClockGroup").style.transform="translate("+((phase%3)-1)*2+"vw,"+(Math.floor(phase/3)-1)*2+"vh)";}
function idleShow(){idleTick();idleActive=true;$("idleScreen").style.display="flex";$("idleScreen").focus({preventScroll:true});}
function idleWake(alert){idleLast=Date.now();if(idleActive){idleActive=false;$("idleScreen").style.display="none";if(alert){photoClose();["radarSettings","history","labPanel"].forEach(function(id){var el=$(id);if(el)el.style.display="none";});}}}
function photoOpen(src,credit){if(!/^https:\/\//i.test(src))return;$("photoViewerImg").src=src;$("photoViewerCredit").textContent=credit||"";$("photoViewer").style.display="flex";$("photoViewerClose").focus();}
function photoClose(){$("photoViewer").style.display="none";$("photoViewerImg").removeAttribute("src");}
$("photolink").onclick=function(e){e.preventDefault();var src=$("photo").getAttribute("src");if(src)photoOpen(src,$("credit").textContent);};
$("photolink").onkeydown=function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();this.click();}};
$("photoViewerClose").onclick=photoClose;
$("photoViewer").onclick=function(e){if(e.target===this)photoClose();};
$("idlePreview").onclick=idleShow;
function idleInput(e){if(idleActive){e.preventDefault();e.stopImmediatePropagation();idleWake(false);idleSuppressUntil=Date.now()+500;return;}if(e.type==="click"&&Date.now()<idleSuppressUntil){e.preventDefault();e.stopImmediatePropagation();return;}idleLast=Date.now();if(e.type==="keydown"&&e.key==="Escape")photoClose();}
["pointerdown","click","keydown","wheel","touchstart"].forEach(function(k){document.addEventListener(k,idleInput,{capture:true,passive:false});});
document.addEventListener("pointermove",function(){if(!idleActive)idleLast=Date.now();},{passive:true});
function quietRefresh(){var q=quietHours();$("quietRadar").style.display=q?"flex":"none";$("quietClock").style.display=q?"block":"none";if(q){voiceQueue.length=0;Object.values(voiceAssets).forEach(function(a){if(!a.paused){a.pause();if(a.onended)a.onended();}});}}
quietRefresh();

setInterval(function(){quietRefresh();if(idleActive)idleTick();else if(!$("betaPanel").open&&idleMinutes()>0&&!specialTimer&&Date.now()-idleLast>=idleMinutes()*60000)idleShow();},1000);

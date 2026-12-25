const assert=require("node:assert/strict");
const {spawn}=require("node:child_process");
const {chromium}=require("playwright");
const cp=spawn(process.env.PY||"python3",["-B","-u","-c",`
from test_community import *
x=CommunityTests()
x.setUp()
try:
 x.test_setup_probe_save_and_restart_without_internet()
 print(x.run_server(server.Server,server.Handler),flush=True)
 input()
finally:
 x.doCleanups()
`],{stdio:["pipe","pipe","inherit"]});
(async()=>{
 let b;
 try{
  const url=await new Promise((resolve,reject)=>{cp.stdout.once("data",d=>resolve(d.toString().trim()));cp.once("error",reject);cp.once("exit",()=>reject(Error("Fixture exited")));});
  b=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM,args:["--no-sandbox"]}:{});
  const p=await b.newPage({viewport:{width:1366,height:768},serviceWorkers:"block"});
  await p.route("**/*",r=>new URL(r.request().url()).origin===url?r.continue():r.abort());
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(()=>localStorage.setItem("adsbConsole",JSON.stringify({quiet:false,quietSchedule:false})));
  await p.goto(url+"/#settings");
  await p.getByRole("button",{name:"Dźwięki i alerty"}).click();
  const row=p.locator(".audio-manager-row").filter({hasText:"Komunikat testowy"});
  await row.getByText("Brak nagrania").waitFor();
  await row.locator("input[type=file]").setInputFiles(process.env.MP3);
  await p.locator("dialog input[type=password]").fill("fixture-token");
  await p.locator("dialog button[value=save]").click();
  await row.getByText("Własne nagranie").waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),1366);
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+"/IKAR-Audio-Manager.png",fullPage:true});
  await row.getByRole("button",{name:"Odsłuch"}).click();
  await p.getByText("Odtworzono",{exact:true}).waitFor();
  p.once("dialog",d=>d.accept());
  await row.getByRole("button",{name:"Usuń własne"}).click();
  await p.locator("dialog input[type=password]").fill("fixture-token");
  await p.locator("dialog button[value=save]").click();
  await row.getByText("Brak nagrania").waitFor();
  assert.deepEqual(errors,[]);
  console.log("1366x768 audio upload, playback and remove passed");
 }finally{await b?.close();cp.stdin.end("ok\n");}
})().catch(e=>{console.error(e);process.exitCode=1;cp.kill();});

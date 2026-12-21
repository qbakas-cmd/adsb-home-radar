const {chromium}=require("playwright");
const cp=require("child_process").spawn(process.env.PY||"python3",["-B","-u","-c",`
from test_community import *
x=CommunityTests()
x.setUp()
try:
 x.test_setup_probe_save_and_restart_without_internet()
 print(x.run_server(server.Server,server.Handler),flush=True)
 input()
finally:
 x.doCleanups()
`],{stdio:['pipe','pipe','inherit']});
cp.on('exit',code=>{if(code!==0)process.exitCode=1});
cp.stdout.once('data',async data=>{
let b;
try{
const url=data.toString().trim();console.log(url);b=await chromium.launch({channel:process.env.CHANNEL||undefined});
const p=await b.newPage({hasTouch:true,viewport:{width:1366,height:768},serviceWorkers:'block'});
const external=[];
await p.route('**/*',r=>{
    const target=new URL(r.request().url());
    if(target.origin===url)return r.continue();
    external.push(target.hostname);
    return r.abort();
});
p.on('pageerror',e=>console.log(e.message));
p.setDefaultTimeout(4000);await p.goto(url);await p.locator("#screen").getByText("Radar Live",{exact:true}).first().waitFor();
console.log((await p.locator('#screen').innerText()).slice(0,200));
const assert=require("node:assert/strict");
await p.locator('.command-preferences summary').click();
await p.locator('#kiosk').click();
await p.locator('body.kiosk #exit-kiosk').waitFor();
assert.deepEqual(await p.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight]),[1366,768]);
if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/IKAR-Kiosk.png'});
await p.locator('#exit-kiosk').click();
await p.locator('body:not(.kiosk)').waitFor();
await p.goto(url+'/#settings');
await p.getByRole("button",{name:"Kiosk i wygaszacz"}).click();await p.getByText('Włącz wygaszacz teraz',{exact:true}).click();
await p.locator('#wake').waitFor();
if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/IKAR-Saver.png'});
await p.locator('#wake').tap();
await p.locator('#wake').waitFor({state:'hidden'});
console.log('saver OK');
const write=p.evaluate(async()=>{const ui=await import('/static/ui.js');return ui.post('/api/favorites',{hex:'a0b1c2',enabled:true})});
await p.locator('dialog input[type=password]').fill('fixture-token');
await p.locator('dialog button[value=save]').click();
assert.equal((await write).enabled,true);
assert.equal(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage]).includes('fixture-token')),false);
console.log('write OK');
await p.evaluate(async()=>{
    const ui=await import('/static/airframes.js');
    const root=document.createElement('div');document.body.append(root);
    ui.airlineBadge(root,{code:"ABC",operator:"Test",domain:"example.invalid"});
    ui.photo(root,{hex:"a0b1c2"},{lazy:false});
});
await p.waitForTimeout(300);
assert.deepEqual(external.filter(h=>/planespotters|open-meteo|google[.]com|example[.]invalid/.test(h)),[]);
console.log('external defaults OK');
}finally{await b?.close();cp.stdin.end('ok\n')}
})

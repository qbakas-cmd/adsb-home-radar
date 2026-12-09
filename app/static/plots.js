import {aircraftDistance} from "./units.js";
import {state,settings} from "./ui.js";
import {radarGeography} from "./command-map.js";
const NS = "http://www.w3.org/2000/svg";
export const rad = Math.PI / 180;
export const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const cities = [
    ["Katowice",50.2649,19.0238],["Kraków",50.0647,19.9450],["Wrocław",51.1079,17.0385],
    ["Ostrawa",49.8209,18.2625],["Bielsko-Biała",49.8224,19.0584],["Gliwice",50.2945,18.6714],
    ["Częstochowa",50.8118,19.1203],["Opole",50.6751,17.9213],["Żywiec",49.6853,19.1924],
    ["Rybnik",50.0971,18.5463],["Kielce",50.8661,20.6286],["Brno",49.1951,16.6068],
    ["Łódź",51.7592,19.4560],["Warszawa",52.2297,21.0122],["Rzeszów",50.0412,21.9991],
    ["Poznań",52.4064,16.9252],["Cieszyn",49.7494,18.6325],["Tarnów",50.0121,20.9858],
    ["Nowy Sącz",49.6218,20.6971],["Zakopane",49.2992,19.9496],["Praga",50.0755,14.4378],
    ["Żylina",49.2231,18.7394],["Lublin",51.2465,22.5684],["Białystok",53.1325,23.1688],
    ["Gdańsk",54.3520,18.6466],["Szczecin",53.4285,14.5528],["Bydgoszcz",53.1235,18.0084]
];
export function svg(parent, tag, props={}, content) {
    const node = document.createElementNS(NS, tag);
    for (const [k,v] of Object.entries(props)) node.setAttribute(k,v);
    if (content !== undefined) node.textContent = content;
    parent.append(node);
    return node;
}
export function geometry(site, point) {
    const a=site.lat*rad, b=point.lat*rad, d=(point.lon-site.lon)*rad;
    const h=Math.sin((b-a)/2)**2+Math.cos(a)*Math.cos(b)*Math.sin(d/2)**2;
    const km=12742*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
    const bearing=(Math.atan2(Math.sin(d)*Math.cos(b), Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(d))/rad+360)%360;
    return {km,bearing};
}
export function destination(site, distance, bearing) {
    const angular=distance/6371, direction=bearing*rad, start=site.lat*rad;
    const lat=Math.asin(Math.sin(start)*Math.cos(angular)+Math.cos(start)*Math.sin(angular)*Math.cos(direction));
    const delta=Math.atan2(Math.sin(direction)*Math.sin(angular)*Math.cos(start),
        Math.cos(angular)-Math.sin(start)*Math.sin(lat));
    return {lat:lat/rad,lon:((site.lon+delta/rad+540)%360)-180};
}
export function approach(site, plane) {
    if(!Number.isFinite(plane.track)||!(plane.gs>0))return null;
    const {km,bearing}=geometry(site,plane), relative=(plane.track-bearing)*rad;
    const velocity=plane.gs*1.852/60;
    const minutes=-km*Math.cos(relative)/velocity;
    if(minutes<0||minutes>15)return null;
    const nearest=km*Math.abs(Math.sin(relative));
    return nearest<=5?{minutes,nearest}:null;
}
export function altitude(plane) {
    const value=plane.alt_geom ?? plane.alt_baro;
    return Number.isFinite(value) ? value*.3048 : null;
}
export const planePath="M0 -10 L2 -3 L9 1 V4 L2 2 V7 L4 9 V11 L0 10 L-4 11 V9 L-2 7 V2 L-9 4 V1 L-2 -3 Z";
export function color(plane) {
    if (["7500","7600","7700"].includes(String(plane.squawk))) return "var(--danger)";
    if (plane.observation_source==="internet") return "var(--internet-plane,#9ad9ff)";
    if ((Number(plane.dbFlags)&1) || plane.military) return "#c3a5fa";
    if (/^(FDX|UPS|CLX|GTI|BCS|BOX|ABW)/.test(plane.flight||"")) return "#80b5ff";
    if (/^(EC|H[0-9]|R22|R44|R66|B06|B47|S76|S92|AW|A109|A139)/.test(plane.t||"")) return "#a0dda6";
    if (plane.alt_baro==="ground" || (altitude(plane)??900)>-1000 && (altitude(plane)??900)<650) return "var(--warning)";
    return "var(--local-plane,#ffce68)";
}
function polar(bearing,r) {return [r*Math.sin(bearing*rad),-r*Math.cos(bearing*rad)];}

export function scope(root, site, range, rotate, labels) {
    root.replaceChildren();
    const defs=svg(root,"defs"), gradient=svg(defs,"radialGradient",{id:"scope-fill"});
    svg(gradient,"stop",{offset:"0%","stop-color":"var(--scope-inner,#103942)"});
    svg(gradient,"stop",{offset:"65%","stop-color":"var(--scope-middle,#052631)"});
    svg(gradient,"stop",{offset:"100%","stop-color":"var(--scope-edge,#02131e)"});
    const position=point=>{
        const {km,bearing}=geometry(site,point);
        return [...polar(bearing-rotate,km*240/range),km];
    };
    svg(root,"circle",{r:249,fill:"var(--scope-border,#031721)",stroke:"#075467",class:"scope-outer"});
    svg(root,"circle",{r:240,fill:"url(#scope-fill)",stroke:"#1ad9df","stroke-width":1.05,class:"scope-ring"});
    radarGeography(root,defs,site,range,position,settings.radarTiles);
    const mesh=svg(defs,"pattern",{id:"command-grid",width:19,height:19,patternUnits:"userSpaceOnUse"});
    svg(mesh,"path",{d:"M0 19V0H19",fill:"none",stroke:"#33c2c9","stroke-width":.28,opacity:.22});
    svg(root,"circle",{r:240,fill:"url(#command-grid)",opacity:.43});
    for(let i=0;i<120;i++){
        const [x,y]=polar(i*3-rotate,241),[u,v]=polar(i*3-rotate,i%10===0?250:i%5===0?247:245);
        svg(root,"line",{x1:x,y1:y,x2:u,y2:v,stroke:i%10===0?"#49f5f2":"#1c9da9","stroke-width":i%10===0?.85:.45,opacity:i%10===0?1:.72});
        if(i%5===0&&i%10!==0){const [a,b]=polar(i*3-rotate,232);svg(root,"text",{x:a,y:b+1.5,fill:"#60b6ca","text-anchor":"middle","font-size":4.3,opacity:.75},i*3); }
    }
    for(let i=0;i<12;i++){
        const degree=i*30, [x,y]=polar(degree-rotate,240);
        svg(root,"line",{x1:0,y1:0,x2:x,y2:y,stroke:"#26bcce","stroke-dasharray":i%3===0?"4 3":"2 5",opacity:i%3===0?.54:.38,"stroke-width":.6});
        const [tx,ty]=polar(degree-rotate,263),cardinal=i%3===0;
        svg(root,"text",{x:tx,y:ty+5,"text-anchor":"middle",fill:cardinal?"var(--scope-cardinal,#ffd079)":"var(--scope-text,#c3dce7)",
            "font-size":cardinal?19:12,"font-weight":cardinal?750:500},cardinal?["N","E","S","W"][i/3]:degree);
    }
    for(let i=1;i<=3;i++)
        svg(root,"circle",{r:i*60,fill:"none",stroke:"#269aa8","stroke-width":.72,opacity:.8});
    const sweep=svg(root,"foreignObject",{x:-240,y:-240,width:480,height:480,
        class:"soft-sweep-frame","aria-hidden":"true","pointer-events":"none"});
    const glow=document.createElement("div");glow.className="soft-sweep";sweep.append(glow);
    const obstacles=[];
    for(let i=1;i<=4;i++){
        const y=-i*60+17;obstacles.push([3,y-11,59,y+9]);
        svg(root,"rect",{x:4,y:y-10,width:54,height:18,rx:9,fill:"var(--scope-pill,#031b28)",stroke:"#17a9b5","stroke-width":.6,opacity:.94});
        svg(root,"text",{x:31,y:y+2,fill:"var(--scope-text,#e4faff)","font-size":11,"text-anchor":"middle"},aircraftDistance(i*range/4));
    }
    const used=[];
    if(labels)for(const [name,lat,lon] of cities){
        const [x,y,km]=position({lat,lon});
        if(km>range*.9 || km<range*.03 || used.some(([u,v])=>Math.abs(u-x)<54&&Math.abs(v-y)<14))continue;
        const box=[x+4,y-15,x+Math.min(105,name.length*6+8),y+2];
        if(obstacles.some(o=>box[0]<o[2]&&box[2]>o[0]&&box[1]<o[3]&&box[3]>o[1]))continue;
        used.push([x,y]);obstacles.push(box);
        svg(root,"circle",{cx:x,cy:y,r:2.1,fill:"#b8e4f4",opacity:.78});
        svg(root,"text",{x:x+6,y:y-2,fill:"var(--scope-text,#cfedf6)","font-size":11,stroke:"var(--scope-middle,#052631)","stroke-width":1.5,"paint-order":"stroke"},name);
    }
    svg(root,"circle",{r:15,fill:"none",stroke:"#27ffed","stroke-width":.6,opacity:.24});
    svg(root,"circle",{r:8,fill:"#063b44",stroke:"#1bffea","stroke-width":1.15});
    svg(root,"circle",{r:3.6,fill:"#4dfff0"});
    return {position, obstacles, layer:svg(root,"g"), labelSlots:new Map(), textWidths:new Map()};
}

function traceD(points){
    if(points.length<2)return "";
    let path="M"+points[0][0].toFixed(1)+" "+points[0][1].toFixed(1);
    for(let i=1;i<points.length-1;i++){
        const [x,y]=points[i], [a,b]=points[i+1];
        path+="Q"+x.toFixed(1)+" "+y.toFixed(1)+" "+((x+a)/2).toFixed(1)+" "+((y+b)/2).toFixed(1);
    }
    const [x,y]=points.at(-1);return path+"L"+x.toFixed(1)+" "+y.toFixed(1);
}

export function targets(scope, aircraft, trails, active, rotation, range, select) {
    const {layer,position}=scope;
    layer.replaceChildren();
    const entries=[];
    let selectedMarker;
    const nodes=new Map();
    for(const plane of aircraft){
        const [x,y,km]=position(plane);
        if(km>range)continue;
        const tint=color(plane), selected=active===plane.hex;
        const track=(trails.get(plane.hex)||[]).slice(-settings.trailLength).map(p=>({p,xy:position(p)}))
            .filter(({xy})=>xy[2]<=range);
        if(settings.radarTrails&&track.length>1)svg(layer,"polyline",{points:track.map(({xy})=>xy.slice(0,2).join(",")).join(" "),
            fill:"none",stroke:tint,opacity:selected?.85:.46,"stroke-width":selected?1.4:.85,"pointer-events":"none"});
        if(settings.radarPoints&&(selected||aircraft.length<=35)){
            let previous;
            for(const {p,xy:[px,py]} of track){
                if(previous&&Math.hypot(px-previous[0],py-previous[1])<3)continue;
                previous=[px,py];
                const dot=svg(layer,"circle",{cx:px,cy:py,r:selected?2:1.35,fill:tint,class:"radar-fix"});
                const stamp=p.position_at??p.bucket;
                const precision=p.position_at?"":"okno zapisu · ";
                const description=[stamp?precision+new Date(stamp*1000).toLocaleTimeString("pl-PL",{timeZone:state.timezone}):"Czas niedostępny",
                    Number.isFinite(p.alt_baro)?Math.round(p.alt_baro*.3048)+" m":null,
                    Number.isFinite(p.gs)?Math.round(p.gs*1.852)+" km/h":null,p.type,
                    p.provider||plane.provider||(plane.observation_source==="internet"?"INTERNET":"LOCAL")].filter(Boolean).join(" · ");
                svg(dot,"title",{},description);
                dot.onclick=()=>{
                    const hint=layer.ownerSVGElement.parentElement.querySelector(".radar-fix-hint");
                    if(hint){hint.textContent=description;hint.hidden=false;}
                };
            }
        }
        if(settings.radarLast&&Number.isFinite(plane.position_at)&&(selected||aircraft.length<=35))
            svg(layer,"circle",{cx:x,cy:y,r:6,fill:"none",stroke:tint,opacity:.65,"pointer-events":"none"});
        const forecast=settings.radarForecast?svg(layer,"line",{x1:x,y1:y,x2:x,y2:y,stroke:tint,
            "stroke-width":.8,"stroke-dasharray":"2 3","pointer-events":"none",visibility:"hidden"}):null;
        const marker=svg(layer,"g",{transform:"translate("+x+" "+y+")",role:"button",tabindex:0,"data-aircraft":plane.hex,
            "aria-label":plane.flight||plane.hex,style:"cursor:pointer"});
        svg(marker,"circle",{r:selected?15:10.5,fill:selected?"#04222d":"transparent",stroke:selected?"#ffcd68":"transparent","stroke-width":selected?1.35:0});
        const symbol=svg(marker,"path",{d:planePath,transform:"rotate("+((Number(plane.track)||0)-rotation)+") scale(.88)",fill:tint,class:"command-plane"});
        entries.push({plane,x,y,km,tint,selected});
        nodes.set(plane.hex,{marker,symbol,forecast,plane});
        if(selected)selectedMarker=marker;
        marker.onclick=()=>select(plane.hex);
        marker.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(plane.hex);}};
    }
    if(selectedMarker)layer.append(selectedMarker);
    layer.classList.toggle("dense-targets",entries.length>=100);
    placeLabels(scope,entries);
    return nodes;
}

function placeLabels({layer,labelSlots,textWidths,obstacles},entries){
    if(textWidths.size>512)textWidths.clear();
    const priority=({plane,selected})=>selected?4:
        ["7500","7600","7700"].includes(String(plane.squawk))?3:
        state.favorites.has(plane.hex)?2:plane.military||(Number(plane.dbFlags)&1)?1:0;
    const visible=new Set(entries.map(({plane})=>plane.hex));
    for(const code of labelSlots.keys())if(!visible.has(code))labelSlots.delete(code);
    const ordered=entries.filter(entry=>settings.radarLabels!=="selected"||entry.selected)
        .sort((a,b)=>priority(b)-priority(a)||Number(labelSlots.has(b.plane.hex))-Number(labelSlots.has(a.plane.hex))||a.plane.hex.localeCompare(b.plane.hex));
    const auto=settings.radarLabels!=="all", max=auto?36:ordered.length;
    const occupied=entries.map(({x,y,selected})=>[x-(selected?16:11),y-(selected?16:11),x+(selected?16:11),y+(selected?16:11)]);
    occupied.push(...obstacles);
    const overlaps=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
    let placed=0;
    for(const entry of ordered){
        if(placed>=max)break;
        const {plane,x,y,km,tint,selected}=entry;
        const label=plane.flight||plane.hex.toUpperCase(),distance=aircraftDistance(km);
        const group=svg(layer,"g",{"pointer-events":"none","data-plane-label":plane.hex,visibility:"hidden"});
        const title=svg(group,"text",{fill:selected?"var(--scope-cardinal,#ffd171)":tint,"font-size":12,"font-weight":750},label);
        const detail=svg(group,"text",{fill:"var(--radar-label-text,#edfaff)","font-size":10},distance);
        function width(node,key){
            if(!textWidths.has(key))textWidths.set(key,node.getComputedTextLength());
            return textWidths.get(key);
        }
        const w=Math.ceil(Math.max(width(title,"t:"+label),width(detail,"d:"+distance)))+8,h=29;
        const gap=selected?20:14;
        const sites=[[gap,-h/2],[-gap-w,-h/2],[gap,-h-gap],[-gap-w,-h-gap],[gap,gap],[-gap-w,gap],[-w/2,-h-gap],[-w/2,gap],[gap+22,-h/2],[-gap-w-22,-h/2]];
        if(selected)for(const offset of [45,80,120,165])sites.push([offset,-h/2],[-offset-w,-h/2],[-w/2,-h-offset],[-w/2,offset]);
        const previous=labelSlots.get(plane.hex);
        const order=[...(previous===undefined||previous>=sites.length?[]:[previous]),...sites.keys()];
        const index=order.find(i=>{
            const [dx,dy]=sites[i],b=[x+dx,y+dy,x+dx+w,y+dy+h];
            return b[0]>=-268&&b[1]>=-264&&b[2]<=268&&b[3]<=264&&!occupied.some(other=>overlaps(b,other));
        });
        if(index===undefined){group.remove();continue;}
        labelSlots.set(plane.hex,index);
        const [dx,dy]=sites[index],lx=x+dx,ly=y+dy;
        occupied.push([lx-2,ly-2,lx+w+2,ly+h+2]);
        if(index>=2){
            const line=svg(group,"line",{x1:x,y1:y,x2:Math.min(lx+w,Math.max(lx,x)),y2:Math.min(ly+h,Math.max(ly,y)),stroke:tint,"stroke-width":.6,opacity:.65});
            group.prepend(line);
        }
        const background=svg(group,"rect",{x:lx,y:ly,width:w,height:h,rx:4,fill:"var(--radar-label-bg,#03121b)",opacity:.94});
        group.insertBefore(background,title);
        for(const [text,baseline] of [[title,ly+12],[detail,ly+24]]){text.setAttribute("x",lx+4);text.setAttribute("y",baseline);}
        group.removeAttribute("visibility");
        placed++;
    }
}

export function map(root, points) {
    const W=840,H=440;
    const center=points[0].lon;
    const lon=p=>(p.lon-center+540)%360-180;
    const lats=points.map(p=>p.lat),lons=points.map(lon);
    const lat=(Math.min(...lats)+Math.max(...lats))/2;
    const lng=(Math.min(...lons)+Math.max(...lons))/2;
    const cosine=Math.max(.025,Math.cos(lat*rad));
    const scale=Math.min(740/Math.max(.16,(Math.max(...lons)-Math.min(...lons))*cosine),350/Math.max(.16,Math.max(...lats)-Math.min(...lats)));
    const x=p=>W/2+(lon(p)-lng)*cosine*scale, y=p=>H/2-(p.lat-lat)*scale;
    for(let i=1;i<8;i++){
        const px=i*105, bearing=(center+lng+(px-W/2)/(cosine*scale)+540)%360-180;
        svg(root,"line",{x1:px,y1:14,x2:px,y2:H-24,stroke:"var(--line)"});
        svg(root,"text",{x:px+4,y:H-10,fill:"var(--muted)","font-size":11},bearing.toFixed(2)+"°");
    }
    for(let i=1;i<5;i++){
        const py=i*88, parallel=lat-(py-H/2)/scale;
        svg(root,"line",{x1:22,y1:py,x2:W-15,y2:py,stroke:"var(--line)"});
        svg(root,"text",{x:24,y:py-5,fill:"var(--muted)","font-size":11},parallel.toFixed(2)+"°");
    }
    for(const [name,a,b] of cities){
        const p={lat:a,lon:b},px=x(p),py=y(p);
        if(px<54||px>W-86||py<14||py>H-25)continue;
        svg(root,"circle",{cx:px,cy:py,r:2.4,fill:"var(--muted)"});
        svg(root,"text",{x:px+5,y:py-5,fill:"var(--muted)","font-size":11},name);
    }
    return {x,y};
}

export function reception(root, rows) {
    const colors=["#54e1d0","#84adff","#bf9df0","#efb06b"], max=Math.max(50,Math.ceil(Math.max(0,...rows.map(v=>v.km))/50)*50);
    svg(root,"circle",{r:190,fill:"var(--radar)",stroke:"var(--line)"});
    for(const {sector,band,km} of [...rows].sort((a,b)=>b.km-a.km)){
        const radius=190*km/max;
        if(!radius)continue;
        const [x,y]=polar(sector*5,radius),[a,b]=polar((sector+1)*5,radius);
        const slice=svg(root,"path",{d:"M0 0 L"+x+" "+y+" A"+radius+" "+radius+" 0 0 1 "+a+" "+b+" Z",fill:colors[band],opacity:.58});
        svg(slice,"title",{},sector*5+"° · "+aircraftDistance(km));
    }
    for(let i=1;i<=4;i++){
        svg(root,"circle",{r:i*47.5,fill:"none",stroke:"var(--muted)",opacity:.4});
        svg(root,"text",{x:6,y:-i*47.5+14,fill:"var(--text)","font-size":10},Math.round(max*i/4)+" km");
    }
    directions.forEach((d,i)=>{const [x,y]=polar(i*45,208);svg(root,"text",{x,y:y+4,fill:"var(--muted)","text-anchor":"middle","font-size":12},d);});
    return colors;
}

const skyBackdrops=new WeakMap();

function mountainSky(root){
    root.replaceChildren();
    const defs=svg(root,"defs"), gradient=svg(defs,"linearGradient",{id:"beskidy-light",x1:"0",y1:"0",x2:"0",y2:"1"});
    const stops=[0,48,100].map(offset=>svg(gradient,"stop",{offset:offset+"%"}));
    const cloud=svg(defs,"linearGradient",{id:"beskidy-cloud",x1:"0",y1:"0",x2:"1",y2:"0"});
    [0,45,100].forEach((offset,i)=>svg(cloud,"stop",{offset:offset+"%","stop-color":"#f5e7d0","stop-opacity":[0,.18,0][i]}));
    svg(root,"rect",{width:840,height:440,fill:"url(#beskidy-light)"});
    const atmosphere=svg(root,"g");
    const sun=svg(atmosphere,"circle",{cx:688,cy:100,r:18,fill:"#ffd4a2",opacity:.88});
    const moon=svg(atmosphere,"path",{d:"M696 73a17 17 0 1 0 11 26 18 18 0 0 1-11-26Z",fill:"#d6e8ff"});
    const stars=svg(atmosphere,"g",{fill:"#dbe9ff"});
    for(let i=0;i<38;i++)svg(stars,"circle",{cx:((i*179+31)%791)+25,cy:((i*i*197+19)%226)+15,r:i%7? .66:1.32,opacity:i%6/8+.15});
    const clouds=svg(root,"g",{fill:"url(#beskidy-cloud)"});
    svg(clouds,"path",{d:"M-13 194Q89 174 205 189T411 204Q295 212 184 200T-13 202Z"});
    svg(clouds,"path",{d:"M473 239Q574 219 627 225T846 235Q772 247 688 239T473 243Z"});
    const mountains=[
        "M0 323 Q50 320 79 298 Q105 279 119 277 Q140 277 152 283 L182 291 Q200 292 211 287 L237 271 Q260 253 279 255 L297 258 Q318 265 337 267 L363 277 Q384 280 407 295 Q439 300 461 306 L507 309 Q539 288 560 271 Q582 260 599 263 L620 274 Q643 284 666 292 L695 301 Q737 309 774 297 L804 282 L840 274 V440 H0Z",
        "M0 344 L39 330 Q75 314 102 319 Q121 321 138 335 L179 343 Q219 320 254 319 L287 316 Q312 325 327 326 Q364 324 390 315 Q408 309 429 310 L466 322 L502 331 Q536 336 562 324 L607 303 Q632 292 666 305 Q697 320 722 328 L750 331 Q798 318 840 323 V440 H0Z",
        "M0 367 Q48 342 91 345 L119 354 Q155 369 192 363 L227 350 Q257 339 282 346 L314 357 Q356 368 386 366 L418 350 Q449 341 468 346 L497 356 Q536 371 570 367 L609 351 Q645 334 674 345 L712 360 Q760 370 786 359 Q810 345 840 346 V440 H0Z",
        "M0 400 Q78 375 129 385 Q164 395 195 392 Q242 379 280 389 L319 400 Q359 409 398 393 Q437 371 461 378 L509 398 Q537 406 574 395 Q622 373 650 380 L704 398 Q737 404 776 391 Q809 378 840 387 V440 H0Z"
    ].map(d=>svg(root,"path",{d}));
    const panoramaMask=svg(defs,"mask",{id:"sky-texture-mask"});
    const panoramaFade=svg(defs,"linearGradient",{id:"sky-texture-fade",x1:"0",y1:"0",x2:"0",y2:"1"});
    [[0,0],[.30,0],[.52,.62],[.68,.78],[1,.22]].forEach(([offset,opacity])=>svg(panoramaFade,"stop",{
        offset,"stop-color":"white","stop-opacity":opacity
    }));
    svg(panoramaMask,"rect",{width:840,height:440,fill:"url(#sky-texture-fade)"});
    const terrain=svg(root,"image",{x:0,y:157,width:840,height:283,href:"/static/beskidy-masthead.jpg",
        "preserveAspectRatio":"xMidYMid slice",mask:"url(#sky-texture-mask)","pointer-events":"none"});
    const grid=svg(root,"g",{stroke:"#c8edf6","stroke-opacity":.28,"stroke-width":.7});
    for(let deg=0;deg<=90;deg+=15){
        const y=337-deg*3.23;
        svg(grid,"line",{x1:42,y1:y,x2:798,y2:y,"stroke-dasharray":deg===0?"6 3":"3 6"});
        svg(root,"text",{x:45,y:y-5,fill:"#e5f4ff","font-size":10,opacity:.85},deg+"°");
    }
    const headings=svg(root,"g");
    const traffic=svg(root,"g");
    svg(root,"text",{x:796,y:416,fill:"#acbfc4","text-anchor":"end","font-size":10,"letter-spacing":1.1},"PANORAMA ILUSTRACYJNA · BESKIDY");
    return {stops,sun,moon,stars,clouds,mountains,headings,traffic,terrain};
}

export function sky(root,aircraft,site,heading,fov,light="auto"){
    let backdrop=skyBackdrops.get(root);
    if(!backdrop){backdrop=mountainSky(root);skyBackdrops.set(root,backdrop);}
    const hour=new Date().getHours();
    const now=new Date(),start=Date.UTC(now.getUTCFullYear(),0,1);
    const day=(now.getTime()-start)/86400000;
    const g=2*Math.PI/365*day;
    const equation=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
    const decl=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
    const angleSun=(now.getUTCHours()*60+now.getUTCMinutes()+equation+4*site.lon)/4-180;
    const solar=Math.asin(Math.sin(site.lat*rad)*Math.sin(decl)+Math.cos(site.lat*rad)*Math.cos(decl)*Math.cos(angleSun*rad))/rad;
    const night=light==="night"||light==="auto"&&solar< -6;
    const dusk=light==="twilight"||light==="auto"&&!night&&solar<1;
    const {stops,sun,moon,stars,clouds,mountains,headings,traffic,terrain}=backdrop;
    terrain.setAttribute("opacity",night?.62:.35);
    (night?["#0c122a","#162d50","#725268"]:dusk?["#172541","#6b4c69","#e6a16c"]:["#1b5283","#49859d","#e3aa78"]).forEach((color,i)=>stops[i].setAttribute("stop-color",color));
    (night?["#354461","#263953","#1a2c3b","#11222e"]:["#668b92","#467379","#2b5b59","#224844"]).forEach((color,i)=>mountains[i].setAttribute("fill",color));
    stars.setAttribute("visibility",night?"visible":"hidden");
    moon.setAttribute("visibility",night?"visible":"hidden");
    sun.setAttribute("visibility",night?"hidden":"visible");
    const angle=Math.PI*clampSky((hour+new Date().getMinutes()/60-6)/14,0,1);
    sun.setAttribute("cx",165+510*angle/Math.PI);
    sun.setAttribute("cy",245-152*Math.sin(angle));
    clouds.setAttribute("opacity",night?.22:.78);
    headings.replaceChildren();
    for(let i=-3;i<=3;i++){
        const x=420+i*125,degrees=Math.round((heading+i*fov/6+360)%360);
        const direction=directions[Math.round(degrees/45)%8];
        svg(headings,"line",{x1:x,y1:46,x2:x,y2:337,stroke:"#e5f4ff",opacity:.24,"stroke-dasharray":"2 8"});
        svg(headings,"text",{x,y:31,fill:"#f1fbff","text-anchor":"middle","font-size":12,"font-weight":i===0?750:450},
            direction+" "+degrees+"°");
    }
    traffic.replaceChildren();
    const placed=[];
    let visible=0,maximum=null;
    for(const plane of aircraft.slice(0,200)){
        const alt=altitude(plane);
        if(alt===null)continue;
        const {bearing,km}=geometry(site,plane), angle=(bearing-heading+540)%360-180;
        const elevation=Math.atan2(alt-site.alt-(km*km*1000)/(2*6371),km*1000)/rad;
        if(elevation<0||Math.abs(angle)>fov/2)continue;
        visible++;maximum=Math.max(maximum??0,elevation);
        const x=420+angle*750/fov,y=337-elevation*3.23,tint=color(plane);
        const mark=svg(traffic,"g");
        svg(mark,"path",{d:"M-16 0 -7-1 -3-2 -1-8 1-8 3-2 7-1 16 0 16 2 5 1 3 4 -3 4 -5 1 -16 2Z",
            fill:tint,stroke:"#112136","stroke-width":.8,transform:"translate("+x+" "+y+")"});
        const title=plane.flight||plane.hex.toUpperCase();
        const length=title.length*7+18;
        const lx=clampSky(x+10,47,800-length);
        const py=[y-11,y+19,y-27,y+34].find(n=>n>48&&n<349&& !placed.some(([a,b,w])=>Math.abs(n-b)<15&&lx<a+w&&lx+length>a));
        svg(mark,"title",{},title+" · "+Math.round(elevation)+"° nad horyzontem");
        if(py===undefined)continue;
        placed.push([lx,py,length]);
        svg(mark,"text",{x:lx,y:py,fill:"#fff","font-size":12,"font-weight":650,stroke:"#132132","stroke-width":3,"paint-order":"stroke"},title);
    }
    return {visible,maximum};
}
const clampSky=(value,min,max)=>Math.min(max,Math.max(min,value));

const NS = "http://www.w3.org/2000/svg";
export const rad = Math.PI / 180;
export const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
const cities = [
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
    if ((Number(plane.dbFlags)&1) || plane.military) return "#c3a5fa";
    if (/^(FDX|UPS|CLX|GTI|BCS|BOX|ABW)/.test(plane.flight||"")) return "#80b5ff";
    if (/^(EC|H[0-9]|R22|R44|R66|B06|B47|S76|S92|AW|A109|A139)/.test(plane.t||"")) return "#a0dda6";
    if (plane.alt_baro==="ground" || (altitude(plane)??900)>-1000 && (altitude(plane)??900)<650) return "var(--warning)";
    return "var(--accent)";
}
function polar(bearing,r) {return [r*Math.sin(bearing*rad),-r*Math.cos(bearing*rad)];}

export function scope(root, site, range, rotate, labels) {
    root.replaceChildren();
    const defs=svg(root,"defs"), gradient=svg(defs,"radialGradient",{id:"scope-fill"});
    svg(gradient,"stop",{offset:"0%","stop-color":"var(--surface2)"});
    svg(gradient,"stop",{offset:"100%","stop-color":"var(--radar)"});
    const beam=svg(defs,"linearGradient",{id:"beam",x1:"0",y1:"1",x2:"1",y2:"0"});
    svg(beam,"stop",{offset:"0%","stop-color":"var(--accent)","stop-opacity":.18});
    svg(beam,"stop",{offset:"100%","stop-color":"var(--accent)","stop-opacity":.015});
    svg(root,"circle",{r:243,fill:"url(#scope-fill)",stroke:"var(--line)","stroke-width":1.4});
    for(let i=0;i<72;i++){
        const [x,y]=polar(i*5,243),[u,v]=polar(i*5,i%6===0?250:246);
        svg(root,"line",{x1:x,y1:y,x2:u,y2:v,stroke:"var(--muted)",opacity:i%6===0?.85:.35});
    }
    for(let i=0;i<12;i++){
        const [x,y]=polar(i*30,243);
        svg(root,"line",{x1:0,y1:0,x2:x,y2:y,stroke:"var(--line)","stroke-dasharray":"3 6"});
    }
    for(let i=1;i<=4;i++){
        svg(root,"circle",{r:i*60,fill:"none",stroke:"var(--line)"});
        svg(root,"text",{x:5,y:-i*60+13,fill:"var(--muted)","font-size":10},Math.round(i*range/4)+" km");
    }
    directions.forEach((name,i)=>{
        const [x,y]=polar(i*45-rotate,262);
        svg(root,"text",{x,y:y+4,"text-anchor":"middle",fill:i===0?"var(--accent)":"var(--muted)","font-size":12,"font-weight":700},name);
    });
    const sweep=svg(root,"g",{class:"sweep"});
    svg(sweep,"path",{d:"M0 0 L0 -241 A241 241 0 0 1 124 -206 Z",fill:"url(#beam)"});
    svg(sweep,"line",{x1:0,y1:0,x2:0,y2:-241,stroke:"var(--accent)",opacity:.4});
    const used=[];
    const position=(p)=>{
        const {km,bearing}=geometry(site,p);
        return [...polar(bearing-rotate,km*240/range),km];
    };
    if(labels)for(const [name,lat,lon] of cities){
        const [x,y,km]=position({lat,lon});
        if(km>range*.91 || used.some(([u,v])=>Math.abs(u-x)<34&&Math.abs(v-y)<12))continue;
        used.push([x,y]);
        svg(root,"circle",{cx:x,cy:y,r:1.9,fill:"var(--muted)",opacity:.65});
        svg(root,"text",{x:x+4,y:y-3,fill:"var(--muted)","font-size":10},name);
    }
    svg(root,"circle",{r:8,fill:"none",stroke:"var(--accent)",opacity:.5});
    svg(root,"circle",{r:3,fill:"var(--accent)"});
    return {position, layer:svg(root,"g")};
}

export function targets(scope, aircraft, trails, active, rotation, range, select) {
    const {layer,position}=scope;
    layer.replaceChildren();
    const lockedLabels=[];
    for(const plane of aircraft){
        const [x,y,km]=position(plane);
        if(km>range)continue;
        const tint=color(plane);
        const track=(trails.get(plane.hex)||[]).map(position).filter(p=>p[2]<=range);
        if(track.length>1)svg(layer,"polyline",{points:track.map(([a,b])=>a+","+b).join(" "),fill:"none",stroke:tint,opacity:.43});
        const marker=svg(layer,"g",{transform:"translate("+x+" "+y+")",role:"button",tabindex:0,"aria-label":plane.flight||plane.hex,style:"cursor:pointer"});
        svg(marker,"circle",{r:active===plane.hex?15:11,fill:"var(--radar)",stroke:active===plane.hex?tint:"transparent"});
        svg(marker,"path",{d:planePath,transform:"rotate("+((Number(plane.track)||0)-rotation)+") scale(.68)",fill:tint});
        let ty=y-9;
        if(lockedLabels.some(([u,v])=>Math.abs(u-x)<72&&Math.abs(v-ty)<13))ty+=18;
        if(!lockedLabels.some(([u,v])=>Math.abs(u-x)<72&&Math.abs(v-ty)<13)){
            lockedLabels.push([x,ty]);
            svg(layer,"text",{x:x+14,y:ty,fill:tint,"font-size":11,"font-weight":650,stroke:"var(--radar)","stroke-width":3,"paint-order":"stroke","pointer-events":"none"},plane.flight||plane.hex.toUpperCase());
        }
        marker.onclick=()=>select(plane.hex);
        marker.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(plane.hex);}};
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
        svg(slice,"title",{},sector*5+"° · "+km.toFixed(1)+" km");
    }
    for(let i=1;i<=4;i++){
        svg(root,"circle",{r:i*47.5,fill:"none",stroke:"var(--muted)",opacity:.4});
        svg(root,"text",{x:6,y:-i*47.5+14,fill:"var(--text)","font-size":10},Math.round(max*i/4)+" km");
    }
    directions.forEach((d,i)=>{const [x,y]=polar(i*45,208);svg(root,"text",{x,y:y+4,fill:"var(--muted)","text-anchor":"middle","font-size":12},d);});
    return colors;
}

export function sky(root, aircraft, site, heading, fov) {
    root.replaceChildren();
    const defs=svg(root,"defs"), gradient=svg(defs,"linearGradient",{id:"sky-gradient",x1:"0",y1:"0",x2:"0",y2:"1"});
    svg(gradient,"stop",{offset:"0%","stop-color":"var(--radar)"});
    svg(gradient,"stop",{offset:"100%","stop-color":"var(--surface2)"});
    svg(root,"rect",{width:840,height:440,fill:"url(#sky-gradient)"});
    for(let deg=0;deg<=90;deg+=15){
        const y=380-deg*3.85;
        svg(root,"line",{x1:35,y1:y,x2:805,y2:y,stroke:"var(--line)"});
        svg(root,"text",{x:38,y:y-4,fill:"var(--muted)","font-size":12},deg+"°");
    }
    for(let i=-3;i<=3;i++){
        const x=420+i*125;
        svg(root,"line",{x1:x,y1:27,x2:x,y2:388,stroke:"var(--line)","stroke-dasharray":"3 6"});
        svg(root,"text",{x,y:410,fill:"var(--muted)","text-anchor":"middle","font-size":13},Math.round((heading+i*fov/6+360)%360)+"°");
    }
    for(const plane of aircraft){
        const alt=altitude(plane);
        if(alt===null)continue;
        const {bearing,km}=geometry(site,plane), angle=(bearing-heading+540)%360-180;
        const elevation=Math.atan2(alt-site.alt-(km*km*1000)/(2*6371),km*1000)/rad;
        if(elevation<0||Math.abs(angle)>fov/2)continue;
        const x=420+angle*750/fov,y=380-elevation*3.85, tint=color(plane);
        svg(root,"path",{d:planePath,fill:tint,transform:"translate("+x+" "+y+")"});
        svg(root,"text",{x:x+12,y:y-4,fill:tint,"font-size":13},plane.flight||plane.hex.toUpperCase());
    }
}

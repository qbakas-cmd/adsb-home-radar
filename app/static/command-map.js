import {europe} from "./command-geography.js";

const DEG=Math.PI/180;
function element(parent,tag,attributes){
    const node=document.createElementNS("http://www.w3.org/2000/svg",tag);
    for(const [name,value] of Object.entries(attributes))node.setAttribute(name,value);
    parent.append(node);return node;
}
function mercator(lat,lon,z){
    const w=2**z, t=Math.max(-85,Math.min(85,lat))*DEG;
    return [w*(lon+180)/360,w*(1-Math.asinh(Math.tan(t))/Math.PI)/2];
}
function location(x,y,z){
    const w=2**z;
    return {lon:x/w*360-180,lat:Math.atan(Math.sinh(Math.PI*(1-2*y/w)))/DEG};
}
export function radarGeography(root,defs,site,range,position,wantsTiles){
    const clip=element(defs,"clipPath",{id:"command-geography-clip"});
    element(clip,"circle",{r:240});
    const group=element(root,"g",{"clip-path":"url(#command-geography-clip)","aria-hidden":"true","pointer-events":"none"});
    if(wantsTiles){
        const scale=Math.max(.08,Math.cos(site.lat*DEG));
        const z=Math.max(4,Math.min(12,Math.floor(Math.log2(40075*scale*1.35/range))));
        const [cx,cy]=mercator(site.lat,site.lon,z);
        const base=element(group,"g",{class:"scope-tiles"});
        const w=2**z;
        const radius=Math.min(2,Math.max(1,range*w/(40075*scale)));
        for(let tileY=Math.max(0,Math.floor(cy-radius));tileY<Math.min(w,Math.ceil(cy+radius));tileY++){
            for(let tileX=Math.floor(cx-radius);tileX<Math.ceil(cx+radius);tileX++){
                const [x,y]=position(location(tileX,tileY,z));
                const [ex,ey]=position(location(tileX+1,tileY,z));
                const [sx,sy]=position(location(tileX,tileY+1,z));
                if(Math.min(Math.hypot(x,y),Math.hypot(ex,ey),Math.hypot(sx,sy))>860)continue;
                const image=element(base,"image",{width:257,height:257,visibility:"hidden",
                    transform:"matrix("+[(ex-x)/256,(ey-y)/256,(sx-x)/256,(sy-y)/256,x,y].map(n=>n.toFixed(5)).join(" ")+")"});
                image.addEventListener("load",()=>image.removeAttribute("visibility"),{once:true});
                image.setAttribute("href","https://tile.openstreetmap.org/"+z+"/"+((tileX%w+w)%w)+"/"+tileY+".png");
            }
        }
    }
    const latPad=range/100+.2,lonPad=latPad/Math.max(.15,Math.cos(site.lat*DEG));
    for(const [key,features] of Object.entries(europe)){
        let path="";
        for(const [left,bottom,right,top,line] of features){
            if(right<site.lon-lonPad||left>site.lon+lonPad||top<site.lat-latPad||bottom>site.lat+latPad)continue;
            path+=line.map(([lon,lat],i)=>{
                const [x,y]=position({lat,lon});return (i?"L":"M")+x.toFixed(1)+" "+y.toFixed(1);
            }).join("")+(key==="lakes"?"Z":"");
        }
        if(path)element(group,"path",{d:path,class:"scope-"+key});
    }
}

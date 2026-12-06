import {el} from "./ui.js";
import {svg} from "./plots.js";

const localFlags=new Set("mt pl gb ie de fr us cn tw hk mo cz sk at hu nl be es it ch no se fi dk pt tr ae qa ca au ro gr ua".split(" "));
export function flag(root,code){
    if(!/^[A-Z]{2}$/.test(code??""))return;
    const key=code.toLowerCase();
    if(localFlags.has(key)){
        const graphic=svg(root,"svg",{class:"ranking-flag",viewBox:"0 0 4 3","aria-hidden":"true"});
        svg(graphic,"use",{href:"/static/ranking-flags.svg#"+key,width:4,height:3});
    }else{
        const glyph=el(root,"span",String.fromCodePoint(...[...code].map(c=>127397+c.charCodeAt(0))),"ranking-flag-emoji");
        glyph.setAttribute("aria-hidden","true");
    }
}

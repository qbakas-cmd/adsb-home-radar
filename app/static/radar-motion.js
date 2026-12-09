import {destination,geometry} from "./plots.js";

export function validFix(p) {
    return Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180
        &&Number.isFinite(p.position_at);
}

const turn=(a,b)=>((b-a+540)%360)-180;

export function motion(fix, now, prior, received) {
    const age=Math.max(0,now-fix.position_at);
    const moving=Number.isFinite(fix.gs)&&fix.gs>=5&&fix.gs<=850&&Number.isFinite(fix.track);
    const ground=fix.alt_baro==="ground";
    const horizon=!moving?0:ground?4:(fix.type==="mlat"||fix.nic===0)?5:12;
    const distance=Math.min(age,horizon)*Math.max(0,moving?fix.gs:0)*1.852/3600;
    const target=distance?destination(fix,distance,fix.track):fix;
    const course=Number.isFinite(fix.track)?fix.track:prior?.course??0;
    const progress=Math.max(0,Math.min(1,(now-received)/.85));
    if(prior&&progress<1){
        const correction=geometry(prior,target);
        // Keep small corrections continuous, without visibly flying backwards.
        if(correction.km<4&&(!moving||Math.abs(turn(course,correction.bearing))<100)){
            return {...destination(prior,correction.km*progress,correction.bearing),
                course:(prior.course??course)+turn(prior.course??course,course)*progress,age,
                estimated:distance>0||correction.km>.015,frozen:age>=horizon&&horizon>0};
        }
    }
    return {...target,course,age,estimated:distance>0,frozen:age>=horizon&&horizon>0};
}

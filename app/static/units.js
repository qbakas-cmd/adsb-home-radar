import {locale} from "./i18n.js";
import {state,value} from "./ui.js";

export function aircraftAltitude(feet){
    return state.units==="aviation"?value(feet,1,"ft"):value(feet,.3048,"m");
}
export function aircraftSpeed(knots){
    return state.units==="aviation"?value(knots,1,"kt"):value(knots,1.852,"km/h");
}
export function aircraftDistance(km){
    const aviation=state.units==="aviation";
    return Number.isFinite(km)?(km/(aviation?1.852:1)).toLocaleString(locale(),{maximumFractionDigits:1})+
        (aviation?" NM":" km"):"—";
}

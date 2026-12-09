import {english} from "./ui-locales.js";
import {saverLocales} from "./saver-locales.js";

export const languages={pl:"pl-PL",en:"en-GB"};
const cache=new Map();
const missing=new Set();
export const missingKeys=()=>[...missing].sort();
const languageKey="ikar1090-language";
let language="pl";
try {
    const saved=localStorage.getItem(languageKey);
    if(Object.hasOwn(languages,saved))language=saved;
} catch {}
export function getLanguage(){return language;}
export function locale(){return languages[language];}
export function setLanguage(code){
    if(!Object.hasOwn(languages,code))return;
    language=code;
    try{localStorage.setItem(languageKey,code);}catch{}
    if(typeof document!=="undefined"){
        document.documentElement.lang=code;
        translatePage(document);
    }
}
export function message(text){return language==="en"&&typeof text==="string"?(english[text]??text):text;}
export function plural(count){return formatter(Intl.PluralRules,{}).select(count);}
export function t(key,params={},fallback=key){
    const translated=saverLocales[language][key];
    if(translated===undefined&&missing.size<500)missing.add(language+":"+key);
    const entry=translated??saverLocales.pl[key]??fallback;
    const value=typeof entry==="object"?(entry[plural(params.count)]??entry.other??fallback):entry;
    return value.replace(/\{(\w+)\}/g,(_,name)=>String(params[name]??"{"+name+"}"));
}
function formatter(Type,options){
    const key=Type.name+locale()+JSON.stringify(options);
    if(!cache.has(key))cache.set(key,new Type(locale(),options));
    return cache.get(key);
}
export const number=(value,options)=>formatter(Intl.NumberFormat,options).format(value);
export const date=(value,options)=>formatter(Intl.DateTimeFormat,options).format(value);
export function translatePage(root){
    root.querySelectorAll("[data-i18n]").forEach(node=>{node.textContent=t(node.dataset.i18n);});
}

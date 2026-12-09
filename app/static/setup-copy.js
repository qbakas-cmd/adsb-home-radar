import {getLanguage} from "./i18n.js";
// Add translated keys here as individual screens adopt the shared language layer.
const catalogue={
    pl:{welcome:"Skonfiguruj własną stację ADS-B",next:"Dalej",back:"Wstecz",launch:"Zapisz i uruchom radar",
        planned:"Planowane",busy:"Sprawdzanie…",offline:"Nie udało się połączyć z odbiornikiem"},
    en:{welcome:"Set up your ADS-B station",next:"Next",back:"Back",launch:"Save and open radar",
        planned:"Planned",busy:"Checking…",offline:"Unable to connect to the receiver"}
};
export const copy=(key,language=getLanguage())=>catalogue[language]?.[key]??catalogue.pl[key]??key;

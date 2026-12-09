import test from "node:test";
import assert from "node:assert/strict";
import {getLanguage,locale,setLanguage,t,number,date,plural,missingKeys} from "./static/i18n.js";
import {saverLocales} from "./static/saver-locales.js";
import {aircraftAltitude,aircraftSpeed,aircraftDistance} from "./static/units.js";
import {state} from "./static/ui.js";

test("screensaver dictionaries have equal keys",()=>{
    assert.deepEqual(Object.keys(saverLocales.pl).sort(),Object.keys(saverLocales.en).sort());
    assert.equal(getLanguage(),"pl");
    setLanguage("en");
    assert.equal(locale(),"en-GB");
    assert.equal(t("saver.wake"),"Return to radar");
    assert.equal(t("unknown",{n:2},"{n} aircraft"),"2 aircraft");
    assert(missingKeys().includes("en:unknown"));
    assert.equal(t("saver.aircraft",{count:2}),"2 aircraft");
    assert.equal(number(1234.5),"1,234.5");
    assert.equal(date(new Date("2026-12-09T11:00:00Z"),{month:"long",timeZone:"UTC"}),"December");
    assert.equal(plural(1),"one");assert.equal(plural(2),"other");
    setLanguage("invalid");assert.equal(getLanguage(),"en");
});
test("metric and aviation labels preserve physical values",()=>{
    state.units="metric";
    assert.equal(aircraftAltitude(1000),"305 m");
    assert.equal(aircraftSpeed(100),"185 km/h");
    state.units="aviation";
    assert.equal(aircraftAltitude(1000),"1,000 ft");
    assert.equal(aircraftDistance(18.52),"10 NM");
});

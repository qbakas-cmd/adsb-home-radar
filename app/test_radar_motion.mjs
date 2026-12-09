import test from "node:test";
import assert from "node:assert/strict";
import {motion,validFix} from "./static/radar-motion.js";
import {solarNight} from "./static/ui.js";

const fix={lat:52,lon:21,position_at:100,track:90,gs:450};
test("measured coordinates are kept separate and prediction is bounded",()=>{
    assert(validFix(fix));
    assert(!validFix({...fix,lat:91}));
    assert(!validFix({...fix,lon:NaN}));
    const young=motion(fix,105);
    assert(young.lon>fix.lon&&young.estimated);
    assert.equal(fix.lon,21);
    assert.equal(motion(fix,112).lon,motion(fix,300).lon);
    assert(motion(fix,300).frozen);
    assert.equal(motion({...fix,gs:0},105).lon,fix.lon);
    assert.equal(motion({...fix,track:null},105).lon,fix.lon);
    assert.equal(motion({...fix,alt_baro:"ground"},104).lon,motion({...fix,alt_baro:"ground"},300).lon);
});
test("heading correction crosses north along the short arc",()=>{
    const result=motion({...fix,track:1},100.4,{...fix,lat:51.999,course:359},100);
    assert(result.course>359&&result.course<361);
});
test("solar schedule uses civil sunrise threshold and handles polar days",()=>{
    assert(!solarNight(new Date("2026-03-29T11:00:00Z"),fix));
    assert(solarNight(new Date("2026-10-25T02:00:00Z"),fix));
    assert(!solarNight(new Date("2026-06-22T00:00:00Z"),{lat:89,lon:0}));
    assert(solarNight(new Date("2026-12-22T12:00:00Z"),{lat:89,lon:0}));
});

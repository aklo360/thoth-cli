// Every CLI command in the engine, compared with reference output where a reference exists.
// fixtures/core-reference.json is the Python core (Kerykeion 5.10.0 + pyswisseph 2.10.3.2) run by fixtures/make-core-reference.py;
// fixtures/cli-reference.json is thoth-cli 0.2.27 run by fixtures/make-cli-reference.mjs.
// The Python core has no planet files and falls back to Swiss Ephemeris's built-in Moshier theory; this engine reads DE441.
// Tolerances: positions 0.01°, orbs 0.02° (an orb is the difference of two positions), event times 60 seconds.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createAstrology} from '../src/astrology.ts';
import {createCommands,ENGINE_VERSION} from '../src/commands.ts';
import {createEvents} from '../src/events.ts';
import {drawTarot,tarotCard,tarotDeckList,tarotSpreads} from '../src/tarot.ts';
import {calculateGematria,compareGematria,lookupGematria} from '../src/gematria.ts';
import {calculateNumerology,calculatePersonalCycle} from '../src/numerology.ts';
import {thothKey} from '../src/key.ts';

const DEGREES=0.01,ORB=0.02,SECONDS=60;
const wasm=await WebAssembly.compile(readFileSync('src/vendor/swisseph.wasm'));
const files=Object.fromEntries(['sepl_18.se1','semo_18.se1','seas_18.se1'].map(n=>[n,readFileSync('vendor/swisseph/ephe/'+n)]));
const astro=await createAstrology(wasm,files),cmd=createCommands(astro),events=createEvents(astro);
const core=JSON.parse(readFileSync('tests/fixtures/core-reference.json')),cli=JSON.parse(readFileSync('tests/fixtures/cli-reference.json'));
const ref=name=>core[name].output;

// Walk the reference: numbers within a tolerance, everything else equal. Keys the engine adds are allowed; `skip` names keys checked elsewhere.
function same(actual,expected,path,{skip=[],tolerance=DEGREES}={}){
  if(typeof expected==='number'){assert.equal(typeof actual,'number',path);const limit=/\.orb$/.test(path)?Math.max(ORB,tolerance):tolerance;assert.ok(Math.abs(actual-expected)<=limit+1e-9,`${path}: ${actual} vs ${expected}`);return;}
  if(expected===null||typeof expected!=='object'){assert.equal(actual,expected,path);return;}
  assert.ok(actual&&typeof actual==='object',path);
  if(Array.isArray(expected)){assert.equal(actual.length,expected.length,path+' length');expected.forEach((e,i)=>same(actual[i],e,`${path}[${i}]`,{skip,tolerance}));return;}
  for(const key of Object.keys(expected))if(!skip.includes(key))same(actual[key],expected[key],path+'.'+key,{skip,tolerance});
}
// Aspect lists sorted by rounded orb can order near-ties differently, and an aspect at the very edge of the orb limit can fall either side.
function sameAspects(actual,expected,fields,limit,path){
  const key=a=>fields.map(f=>a[f]).join('|'),mine=new Map(actual.map(a=>[key(a),a.orb])),theirs=new Map(expected.map(a=>[key(a),a.orb]));
  for(const[k,orb]of theirs){if(mine.has(k))assert.ok(Math.abs(mine.get(k)-orb)<=ORB+1e-9,`${path} ${k}: ${mine.get(k)} vs ${orb}`);else assert.ok(orb>limit-ORB,`${path} is missing ${k}`);}
  for(const[k,orb]of mine)if(!theirs.has(k))assert.ok(orb>limit-ORB,`${path} has an extra ${k}`);
}
const seconds=(a,b)=>Math.abs(Date.parse(a)-Date.parse(b))/1000;
const A={natal_date:'1990-06-15',natal_time:'14:30',timezone:'America/New_York',lat:40.7128,lng:-74.006};
const PAIR={date1:'1990-06-15',time1:'14:30',timezone1:'America/New_York',lat1:40.7128,lng1:-74.006,name1:'A',date2:'1988-11-02',time2:'08:15',timezone2:'Europe/London',lat2:51.5074,lng2:-0.1278,name2:'B'};

test('chart matches the Python core, including --full',()=>{
  const birth={date:'1990-06-15',time:'14:30',timezone:'America/New_York',lat:40.7128,lng:-74.006,name:'A'},got=cmd.chart(birth),want=ref('chart');
  same(got,want,'chart',{skip:['location','aspects']});sameAspects(got.aspects,want.aspects,['planet1','planet2','aspect'],8,'chart.aspects');
  assert.deepEqual(got.location,{lat:40.7128,lng:-74.006,city:null});assert.equal(got.full,undefined);
  // --full: unrounded points with speed and declination, and all 70 aspects with their movement.
  const full=cmd.chart({...birth,full:true}).full,theirs=ref('chart_full').full;
  same(full.subject,theirs.subject,'full.subject',{skip:['city','nation']});
  same(full.aspects,theirs.aspects,'full.aspects');same(full.aspect_settings,theirs.aspect_settings,'full.aspect_settings');
  assert.equal(full.engine.swiss_ephemeris,'2.10.03');
});
test('chart before standard time uses the zone\'s exact local mean time',()=>{
  // pytz rounds Ulm's local mean time (+0:53:28) to +0:53, so the Python core casts this chart 28 seconds late.
  // Given the same instant, the two agree; given the clock time, the engine keeps the 28 seconds.
  const want=ref('chart_1879'),got=cmd.chart({utc:'1879-03-14T11:30:00+00:53',timezone:'Europe/Berlin',lat:48.4011,lng:9.9876});
  same(got,want,'chart_1879',{skip:['location','aspects','datetime']});sameAspects(got.aspects,want.aspects,['planet1','planet2','aspect'],8,'chart_1879.aspects');
  const clock=cmd.chart({date:'1879-03-14',time:'11:30',timezone:'Europe/Berlin',lat:48.4011,lng:9.9876,full:true});
  // Given as a clock time, the chart runs on Ulm's own local mean time (9.9876 degrees east is +0:39:57), as thoth-cli 0.2.28 does.
  assert.equal(clock.full.subject.iso_formatted_local_datetime,'1879-03-14T11:30:00+00:39:57');assert.equal(clock.full.subject.iso_formatted_utc_datetime,'1879-03-14T10:50:03+00:00');assert.deepEqual(clock.datetime,{year:1879,month:3,day:14,hour:11,minute:30});
  assert.equal(clock.planets.sun.sign,'Pis');assert.equal(clock.planets.moon.sign,'Sag');assert.equal(clock.ascendant.sign,'Can');
});
test('transit matches the Python core',()=>{
  const got=cmd.transit({...A,transit_date:'2026-03-10',transit_time:'09:30',orb:3}),want=ref('transit');
  same(got,want,'transit',{skip:['city','aspects']});sameAspects(got.aspects,want.aspects,['transit_planet','natal_planet','aspect'],3,'transit.aspects');
  assert.ok(got.aspects.every((a,i)=>i===0||got.aspects[i-1].orb<=a.orb));
  // Without a transit date the sky is read now.
  assert.equal(cmd.transit(A).transit.datetime,new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date()));
});
// A return chart is cast at a searched time. Its planets hold to 0.01°; its angles turn about 1° in 4 minutes, so they are
// allowed 0.01° for every second the two return times differ, on top of the usual 0.01°.
function sameReturn(got,want,name){
  const apart=seconds(got.exact_datetime,want.exact_datetime);assert.ok(apart<=SECONDS,`${name} time: ${got.exact_datetime} vs ${want.exact_datetime}`);
  same(got,want,name,{skip:['exact_datetime','location','houses','ascendant','midheaven']});
  for(const part of ['houses','ascendant','midheaven'])same(got[part],want[part],name+'.'+part,{tolerance:DEGREES+apart*0.01});
  assert.equal(got.exact_datetime.slice(-6),want.exact_datetime.slice(-6));
}
test('solar-return matches the Python core',()=>{
  const got=cmd.solarReturn({...A,year:2026});sameReturn(got,ref('solar_return'),'solar_return');
  assert.deepEqual(got.location,{city:null,lat:40.7128,lng:-74.006});
  // Relocated: the same instant on another clock, with other houses.
  const moved=cmd.solarReturn({...A,year:2026,return_lat:51.5074,return_lng:-0.1278,return_timezone:'Europe/London'});
  assert.equal(seconds(moved.exact_datetime,got.exact_datetime),0);assert.equal(moved.exact_datetime.slice(-6),'+01:00');assert.notEqual(moved.ascendant.sign+moved.ascendant.position,got.ascendant.sign+got.ascendant.position);
  assert.deepEqual(moved.planets.sun.position,got.planets.sun.position);
});
test('lunar-return matches the Python core',()=>sameReturn(cmd.lunarReturn({...A,from:'2026-03-01'}),ref('lunar_return'),'lunar_return'));
test('synastry matches the Python core',()=>{
  const got=cmd.synastry({...PAIR,orb:6}),want=ref('synastry');
  same(got,want,'synastry',{skip:['aspects','aspect_count']});sameAspects(got.aspects,want.aspects,['planet1','planet2','aspect'],6,'synastry.aspects');
  assert.equal(got.aspect_count,got.aspects.length);assert.ok(Math.abs(got.aspect_count-want.aspect_count)<=2);
});
test('composite matches the Python core',()=>same(cmd.composite(PAIR),ref('composite'),'composite'));
test('score matches the Python core',()=>{
  // The CLI reads both births as UTC when no city is given.
  const got=cmd.score({...PAIR,timezone1:undefined,timezone2:undefined});same(got,ref('score'),'score');
  assert.equal(got.score.value,got.breakdown.reduce((sum,b)=>sum+b.points,0));
  assert.deepEqual(cmd.score({date1:'1990-06-15',time1:'14:30',date2:'1988-11-02',time2:'08:15'}).person1.sun,'Gem');
});
test('progressions match the Python core',()=>{
  const got=cmd.progressions({...A,target_date:'2026-03-10'}),want=ref('progressions');
  same(got,want,'progressions',{skip:['progressed_to_natal_aspects']});sameAspects(got.progressed_to_natal_aspects,want.progressed_to_natal_aspects,['progressed','natal','aspect'],2,'progressions.aspects');
});
test('solar-arc matches the Python core',()=>{
  const got=cmd.solarArc({...A,target_date:'2026-03-10'}),want=ref('solar_arc');
  same(got,want,'solar_arc',{skip:['directed_to_natal_aspects']});sameAspects(got.directed_to_natal_aspects,want.directed_to_natal_aspects,['directed','natal','aspect'],1.5,'solar_arc.aspects');
});
test('transit-scan matches the Python core',()=>{
  const got=cmd.transitScan({...A,from:'2026-01-01',to:'2026-02-28',orb:1,step:'day'}),want=ref('transit_scan');
  same(got,want,'transit_scan');assert.equal(got.total_hits,370);   // noon UTC each day, as in thoth-cli 0.2.29
  assert.throws(()=>cmd.transitScan({...A,from:'2000-01-01',to:'2020-01-01'}),/4000 steps/);
});
test('void of course Moon: the solstice of 2026',()=>{
  // Dec 21, 2026, New York. The Moon squares Jupiter exactly near 12:25 pm, then perfects nothing more in Taurus before it enters Gemini
  // near 5:27 pm. So it is applying at noon and void at 3:50 pm, the moment the Sun reaches 0° Capricorn.
  const at=time=>cmd.horary({question:'Launch?',date:'2026-12-21',time,timezone:'America/New_York',lat:40.7128,lng:-74.006}).moon;
  const noon=at('12:00'),solstice=at('15:50');
  assert.equal(noon.void_of_course,false);assert.deepEqual(noon.next_aspect,{planet:'Jupiter',aspect:'square',in_hours:0.4});
  assert.equal(noon.aspects.find(a=>a.planet==='Jupiter').applying,true);
  assert.equal(solstice.void_of_course,true);assert.equal(solstice.next_aspect,null);
  assert.equal(solstice.aspects.find(a=>a.planet==='Jupiter').applying,false);
  assert.ok(cmd.horary({question:'x',date:'2026-12-21',time:'15:50',timezone:'America/New_York',lat:40.7128,lng:-74.006}).strictures.some(s=>/void of course/.test(s)));
  // Electional samples 00:00 UTC. Dec 10 (Moon 28° Sagittarius) and Dec 11 (10° Capricorn) are void: nothing left to the Sun through
  // Saturn in the sign. Dec 21 (16° Taurus, the Jupiter square ahead) and Dec 22 (1° Gemini) are not.
  const day=date=>cmd.electional({start:'2026-12-01',end:'2026-12-31'}).dailyData.find(d=>d.date===date).vocMoon;
  assert.equal(day('2026-12-10'),true);assert.equal(day('2026-12-11'),true);assert.equal(day('2026-12-21'),false);assert.equal(day('2026-12-22'),false);
});
test('horary matches the Python core',()=>{
  const got=cmd.horary({question:'Will the work ship?',date:'2026-03-10',time:'14:45',timezone:'America/New_York',lat:40.7128,lng:-74.006});
  same(got,ref('horary'),'horary',{skip:['city']});
  // With no place the CLI casts for New York; with no time it casts for now.
  const now=cmd.horary({question:'Now?'});assert.equal(now.cast_time.city,'New York');assert.equal(Object.keys(now.houses).length,12);
  assert.throws(()=>cmd.horary({}),/question/);assert.throws(()=>cmd.horary({question:'x',lat:10,lng:10,date:'2026-03-10',time:'10:00'}),/timezone/);
});
test('ephemeris, ephemeris-range and ephemeris-multi match the Python core',()=>{
  same(cmd.ephemeris({body:'saturn',date:'2026-03-10',time:'09:30'}),ref('ephemeris'),'ephemeris');
  // The Python core cuts the end date to the 28th of its month; the engine keeps the date asked for. Weekly steps land on the same days here.
  const range=cmd.ephemerisRange({body:'mercury',from:'2026-01-01',to:'2026-06-30',step:'week'});
  same(range,ref('ephemeris_range'),'ephemeris_range',{skip:['range']});assert.deepEqual(range.range,{start:'2026-01-01',end:'2026-06-30',step:'week'});
  assert.deepEqual(range.retrograde_stations.map(s=>s.station),['retrograde','direct']);
  // The true node's speed swings through zero twice a month, so Moshier and DE441 can disagree on its direction near a station
  // (0.002°/day against -0.001°/day on 2026-03-01). Its position still agrees.
  const multi=cmd.ephemerisMulti({bodies:'sun,moon,mercury,venus,mars,jupiter,saturn,chiron,mean_lilith,true_north_lunar_node',from:'2026-03-01',to:'2026-03-10',step:'day'});
  same(multi,ref('ephemeris_multi'),'ephemeris_multi',{skip:['retrograde']});
  for(const[i,row]of ref('ephemeris_multi').positions.entries())for(const[body,p]of Object.entries(row))if(body!=='datetime'&&body!=='true_north_lunar_node')assert.equal(multi.positions[i][body].retrograde,p.retrograde,body);
  same(cmd.ephemerisMulti({bodies:['moon'],from:'2026-03-01',to:'2026-03-02',step:'hour'}),ref('ephemeris_multi_hour'),'ephemeris_multi_hour');
  assert.throws(()=>cmd.ephemeris({body:'vulcan'}),/Unknown body/);assert.throws(()=>cmd.ephemerisMulti({from:'2020-01-01',to:'2026-01-01'}),/Too many days/);
  assert.equal(cmd.ephemeris({body:'south_node',date:'2026-03-10',time:'09:30'}).sign,'Vir');
});
test('moon matches the Python core',()=>{
  const got=cmd.moon({date:'2026-03-10',time:'09:30',timezone:'America/New_York',lat:40.7128,lng:-74.006});same(got,ref('moon'),'moon');
  // The CLI's illumination figure runs backwards; the engine keeps it for parity and adds the true lit share.
  assert.equal(got.phase.illumination,44.9);assert.equal(got.phase.illuminated_fraction,57.9);
});
test('moon --extended matches the Python core on times, phases to come and eclipses',()=>{
  for(const[name,input]of [['moon_extended',{date:'2026-03-10',time:'09:30',tz:'America/New_York',lat:40.7128,lng:-74.006}],['moon_extended_utc',{date:'2027-07-01',time:'09:30',tz:'UTC',lat:51.5074,lng:-0.1278}]]){
    const got=cmd.moon({...input,extended:true}),want=ref(name),minutes=t=>+t.split(':')[0]*60+ +t.split(':')[1];
    same(got,want,name,{skip:['sun','moon','upcoming_phases']});
    for(const key of ['sunrise','sunset','solar_noon','day_length'])assert.ok(Math.abs(minutes(got.sun[key])-minutes(want.sun[key]))<=1,`${name} ${key}: ${got.sun[key]} vs ${want.sun[key]}`);
    for(const[mine,theirs]of [[got.sun.next_solar_eclipse,want.sun.next_solar_eclipse],[got.moon.next_lunar_eclipse,want.moon.next_lunar_eclipse]]){assert.equal(mine.type,theirs.type);assert.ok(seconds(mine.date,theirs.date)<=SECONDS,name+' eclipse');}
    same(got.moon,want.moon,name+'.moon',{skip:['next_lunar_eclipse','age_days']});
    const order=['new_moon','first_quarter','full_moon','last_quarter'];
    for(const[i,phase]of order.entries()){
      assert.ok(seconds(got.upcoming_phases[phase].next,want.upcoming_phases[phase].next)<=SECONDS,`${name} next ${phase}`);assert.equal(got.upcoming_phases[phase].days_until_next,want.upcoming_phases[phase].days_until_next);
      // Kerykeion's backward search goes wrong when the last occurrence is more than 15 days back: it lands on the opposite phase
      // (it reports the total lunar eclipse of 3 March 2026 as the last new moon). The engine's last full moon is that same moment.
      const theirs=want.upcoming_phases[phase].last,opposite=want.upcoming_phases[order[(i+2)%4]].last;
      assert.ok(seconds(got.upcoming_phases[phase].last,theirs)<=SECONDS||seconds(got.upcoming_phases[phase].last,opposite)<=SECONDS,`${name} last ${phase}`);
      assert.ok(Date.parse(got.upcoming_phases[phase].last)<Date.parse(got.upcoming_phases[phase].next));
      assert.ok(Math.abs((Date.parse(got.upcoming_phases[phase].next)-Date.parse(got.upcoming_phases[phase].last))/86400000-29.53)<0.4,'one synodic month apart');
    }
  }
  // Not compared with the Python core, whose figure inherits the bug above: the Moon's age on 10 March 2026, from the new moon of 17 February.
  assert.equal(cmd.moon({extended:true,date:'2026-03-10',time:'09:30',tz:'America/New_York'}).moon.age_days,21);
});
test('eclipse search matches pyswisseph for 2026 to 2029 and for hybrid eclipses',()=>{
  const{start_jd,solar,lunar,hybrid}=core.eclipses;
  for(const[list,next]of [[solar,events.nextSolarEclipse],[lunar,events.nextLunarEclipse]]){
    let jd=start_jd;
    for(const[when,type]of list){const got=next(jd);assert.equal(got.type,type);assert.ok(Math.abs(got.jd-when)*86400<=SECONDS,`${type} at ${when}`);jd=when+1;}
  }
  for(const[start,when,type]of hybrid){const got=events.nextSolarEclipse(start);assert.equal(type,'Hybrid Solar Eclipse');assert.equal(got.type,type);assert.ok(Math.abs(got.jd-when)*86400<=SECONDS);}
});
test('returns and phases land where they should (first principles, not compared)',()=>{
  // A crossing puts the body on the target longitude; a phase puts the Moon the asked angle ahead of the Sun.
  const jd=2461041.5,sun=events.crossing(0,123.456,jd),moon=events.crossing(1,321.5,jd);
  assert.ok(sun>jd&&sun<jd+366);assert.ok(Math.abs(astro.calc(sun,0)[0]-123.456)<1e-6);
  assert.ok(moon>jd&&moon<jd+28);assert.ok(Math.abs(astro.calc(moon,1)[0]-321.5)<1e-6);
  for(const lead of [0,90,180,270])for(const forward of [true,false]){
    const t=events.phase(jd,lead,forward),gap=((astro.calc(t,1)[0]-astro.calc(t,0)[0]-lead)%360+540)%360-180;
    assert.ok(Math.abs(gap)<1e-6);assert.ok(forward?t>=jd&&t<jd+29.6:t<=jd&&t>jd-29.6);
  }
  // Sunrise and sunset at the equator on an equinox are close to twelve hours apart; in polar night there is neither.
  const quito=events.sunRiseSet(2461119.5+5/24,0,-78.5);assert.ok(Math.abs((quito.set-quito.rise)*24-12.1)<0.1);
  assert.deepEqual(events.sunRiseSet(2461395.5,78.2,15.6),{rise:null,set:null});
});
test('electional matches thoth-cli 0.2.27',()=>{
  // Orbs are rounded to a tenth here, so an arcsecond can move one by a whole tenth.
  const got=cmd.electional({start:'2026-03-01',end:'2026-03-14'}),want=cli.electional.output;
  // vocMoon is calculated here and only guessed in 0.27 ("no Moon aspect within 3°"), so it is checked in its own test below.
  same(got,want,'electional',{tolerance:0.1,skip:['vocMoon','vocMoonDays']});
  assert.throws(()=>cmd.electional({start:'2026-03-02',end:'2026-03-02'}),/after start/);
  assert.equal(cmd.electional({start:'2026-03-01',end:'2026-03-03',lat:40.7,lng:-74}).range.location,'40.7°, -74°');
});
test('tarot-card, tarot-deck, tarot-spreads and custom draws match the Python core',()=>{
  assert.deepEqual(tarotCard('0'),ref('tarot_card_number'));assert.deepEqual(tarotCard('tower'),ref('tarot_card_name'));assert.deepEqual(tarotCard(' Queen of Cups ').number,48);
  assert.throws(()=>tarotCard('no such card'),/Card not found/);assert.throws(()=>tarotCard(''),/Card not found/);
  assert.deepEqual(tarotDeckList('cups'),ref('tarot_deck_cups'));assert.equal(tarotDeckList().count,78);assert.equal(tarotDeckList('major').count,22);assert.equal(tarotDeckList('Minor Arcana').count,56);
  assert.deepEqual(tarotSpreads(),ref('tarot_spreads'));
  const custom=drawTarot({spread:'custom',count:5});assert.deepEqual(custom.cards.map(c=>c.position_name),['Card 1','Card 2','Card 3','Card 4','Card 5']);assert.equal(custom.spread_name,'custom');
  assert.throws(()=>drawTarot({spread:'custom'}),/Unknown spread/);assert.throws(()=>drawTarot({spread:'custom',count:79}),/Unknown spread/);
});
test('gematria and numerology match thoth-cli 0.2.27',()=>{
  assert.deepEqual(calculateGematria('Thoth'),cli.gematria.output);assert.deepEqual(compareGematria('Thoth','Hermes','hebrew-standard'),cli.gematria_compare.output);
  assert.deepEqual(JSON.parse(JSON.stringify(lookupGematria(93))),cli.gematria_lookup.output);
  assert.deepEqual(JSON.parse(JSON.stringify(calculateNumerology({name:'Ada Lovelace',date:'1815-12-10'}))),cli.numerology.output);
  assert.deepEqual(calculatePersonalCycle('1990-06-15','2026-03-10'),cli.numerology_year.output);
});
test('key and version describe the engine',()=>{
  const key=thothKey();assert.deepEqual([key.planets.length,key.points.length,key.signs.length,key.houses.length,key.aspects.length,key.elements.length,key.modalities.length,key.dignities.length],[10,4,12,12,7,4,3,4]);
  assert.equal(ENGINE_VERSION,JSON.parse(readFileSync('package.json')).version);
  assert.deepEqual(cmd.version(),{version:ENGINE_VERSION,engine:'thoth-engine',swiss_ephemeris:'2.10.03',data:'DE441',years:'1800-2399',chiron:true,fallback_allowed:false});
});
test('bad input and dates outside 1800-2399 fail with a clear error; nothing falls back',async()=>{
  const born={time:'12:00',timezone:'UTC',lat:0,lng:0};
  assert.throws(()=>cmd.chart({...born,date:'1799-12-31'}),/1800/);assert.throws(()=>cmd.chart({...born,date:'2400-01-01'}),/1800/);
  assert.throws(()=>cmd.solarReturn({...A,year:2400}),RangeError);assert.throws(()=>cmd.lunarReturn({...A,from:'2399-12-25'}),/1800/);
  assert.throws(()=>cmd.ephemerisRange({body:'sun',from:'2399-12-01',to:'2400-02-01',step:'day'}),/1800/);
  assert.throws(()=>cmd.progressions({natal_date:'1800-01-01',natal_time:'00:00',timezone:'UTC',lat:0,lng:0,target_date:'1799-01-01'}),/1800/);
  assert.throws(()=>cmd.chart({date:'1990-06-15',time:'14:30',lat:40,lng:-74}),/timezone/);assert.throws(()=>cmd.chart({date:'1990-06-15',time:'14:30',timezone:'Mars/Olympus',lat:40,lng:-74}),/timezone/);
  assert.throws(()=>cmd.chart({date:'1990-02-30',time:'14:30',timezone:'UTC',lat:40,lng:-74}),RangeError);assert.throws(()=>cmd.chart({date:'1990-06-15',time:'14:30',timezone:'UTC',lat:91,lng:0}),/lat/);
  assert.throws(()=>cmd.chart({date:'1990-06-15',time:'14:30',timezone:'UTC'}),/lat/);assert.throws(()=>cmd.chart({...born,date:'1990-06-15',svg_file:'chart.svg'}),/svg_file/);
  assert.throws(()=>cmd.chart({utc:'yesterday',lat:0,lng:0}),/ISO instant/);
  // Without the asteroid file Chiron is left out of charts and refused by name; the planets still come from Swiss Ephemeris files.
  const bare=createCommands(await createAstrology(wasm,{'sepl_18.se1':files['sepl_18.se1'],'semo_18.se1':files['semo_18.se1']}));
  assert.equal(bare.chart({...born,date:'1990-06-15'}).planets.chiron,undefined);assert.throws(()=>bare.ephemeris({body:'chiron'}),/seas_18/);assert.equal(bare.version().chiron,false);
  // Latitudes beyond the polar circles are cast with the houses of ±66°, as Kerykeion does.
  assert.equal(cmd.chart({...born,date:'1990-06-15',lat:78.2}).location.lat,66);
});

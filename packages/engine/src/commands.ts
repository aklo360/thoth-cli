// One function per Thoth CLI command. Inputs are plain objects named after the CLI flags (dashes become underscores);
// outputs follow the JSON of the Python core (packages/core/thoth_core/cli.py) and of the CLI itself (packages/cli/src/bin.ts).
// The CLI finds places by name online. Nothing here uses the network: give `lat`/`lng` (or `latitude`/`longitude`) and either
// a clock time with an IANA `timezone`, or a UTC instant. Bad input throws RangeError.
import type {createAstrology} from './astrology.ts';
import {createSubjects,moonPhase,norm,SIGNS,type Subject,type Point,type Aspect} from './subject.ts';
import {createEvents} from './events.ts';
import {chartSvg,clip,type WheelInput} from './svg.ts';
import {zonedTimeToUtc,utcToZoned,resolveTimeZone} from './shared/timezone.mjs';

type In=Record<string,any>;
type Astro=Awaited<ReturnType<typeof createAstrology>>;
type Who={utc:Date;zone:string;lat:number;lng:number;local:ReturnType<typeof utcToZoned>};

const PLANETS=['sun','moon','mercury','venus','mars','jupiter','saturn','uranus','neptune','pluto'];
const POINTS=[...PLANETS,'chiron','mean_lilith','true_north_lunar_node','true_south_lunar_node'];
const ANGLES=['ascendant','medium_coeli','descendant','imum_coeli'];
const ALIASES:In={lilith:'mean_lilith',north_node:'true_north_lunar_node',south_node:'true_south_lunar_node',midheaven:'medium_coeli',mc:'medium_coeli',asc:'ascendant'};
// Kept equal to packages/engine/package.json by a test.
export const ENGINE_VERSION='0.1.0';
const NEW_YORK:[number,number]=[40.71427,-74.00597],GREENWICH:[number,number]=[51.4769,0.0005],DAY=86400000;
const RULERS:In={Ari:'Mars',Tau:'Venus',Gem:'Mercury',Can:'Moon',Leo:'Sun',Vir:'Mercury',Lib:'Venus',Sco:'Mars',Sag:'Jupiter',Cap:'Saturn',Aqu:'Saturn',Pis:'Jupiter'};
const HOUSE_TOPICS=['Self, body, the querent','Money, possessions, values','Siblings, short trips, communication','Home, father, real estate, endings','Children, creativity, romance, gambling','Health, work, employees, pets','Partner, marriage, open enemies, others',"Death, inheritance, other's money, transformation",'Travel, education, law, philosophy','Career, mother, reputation, authority','Friends, hopes, groups, social','Hidden enemies, secrets, self-undoing, hospitals'];

const bad=(message:string):never=>{throw new RangeError(message);};
const given=(v:unknown)=>v!==undefined&&v!==null&&v!=='';
const two=(n:number)=>String(n).padStart(2,'0');
// Python's round(): toFixed rounds the exact binary value the same way.
const r=(x:number,places:number)=>Number(x.toFixed(places));
// The Moon's next Ptolemaic aspect (conjunction, sextile, square, trine, opposition) to the Sun, Mercury, Venus, Mars, Jupiter or
// Saturn before it leaves its sign, with motion linear from each body's daily speed. None means the Moon is void of course.
const PTOLEMAIC:[string,number][]=[['conjunction',0],['sextile',60],['square',90],['trine',120],['opposition',180]];
function nextMoonAspect(moon:{lon:number;speed:number},bodies:{name:string;lon:number;speed:number}[]){
  if(!(moon.speed>0))return null;
  const hoursLeft=(30-moon.lon%30)/moon.speed*24;let next:{planet:string;aspect:string;in_hours:number}|null=null;
  for(const b of bodies){
    const closing=moon.speed-b.speed;if(!(closing>0))continue;
    const relative=((moon.lon-b.lon)%360+360)%360;
    for(const[aspect,degree]of PTOLEMAIC)for(const target of new Set([degree%360,(360-degree)%360])){
      const hours=((target-relative)%360+360)%360/closing*24;
      if(hours<=hoursLeft&&(!next||hours<next.in_hours))next={planet:b.name,aspect,in_hours:r(hours,1)};
    }
  }
  return next;
}
const title=(house?:string)=>house?house.replace(/_/g,' '):null;
const capital=(s:string)=>s[0].toUpperCase()+s.slice(1);
const jdOf=(ms:number)=>ms/DAY+2440587.5,msOf=(jd:number)=>(jd-2440587.5)*DAY;
const ymd=(ms:number)=>new Date(ms).toISOString().slice(0,10);
function number(value:unknown,label:string,min:number,max:number,fallback?:number){
  if(!given(value))return fallback??bad(`Give ${label}.`);
  const n=typeof value==='number'?value:typeof value==='string'?Number(value):NaN;
  if(!Number.isFinite(n)||n<min||n>max)bad(`${label} must be a number from ${min} to ${max}.`);
  return n;
}
function text(value:unknown,label:string,max:number,fallback?:string){
  if(!given(value))return fallback??bad(`Give ${label}.`);
  const s=String(value).trim();if(!s||s.length>max)bad(`${label} must be 1 to ${max} characters.`);
  return s;
}
// A calendar date as UTC midnight in milliseconds.
function day(value:unknown,label:string){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof value==='string'?value:'')||bad(`Give ${label} as YYYY-MM-DD.`),ms=Date.UTC(+m[1],+m[2]-1,+m[3]);
  if(ymd(ms)!==m[0])bad(`${label} is not a real date.`);
  return ms;
}
const step=(value:unknown,allowed:string[],fallback:string)=>{const s=given(value)?String(value):fallback;return allowed.includes(s)?s:bad(`step must be one of: ${allowed.join(', ')}.`);};
// `svg` asks for the chart as an image, on the seven commands that draw one in the CLI. `svg_file` names a file for the CLI to write; the engine writes no files.
function wantsSvg(b:In){
  if(given(b.svg_file))bad('svg_file is not available: the engine and the API do not write files. Where a command draws a chart, send svg: true and save the svg field of the result.');
  if([true,'true','1',1].includes(b.svg))return true;
  if(given(b.svg)&&![false,'false','0',0].includes(b.svg))bad('svg must be true or false.');
  return false;
}

// One chart's moment and place. `p` prefixes the date, time and utc fields ("natal_"); `s` suffixes every field ("1").
// Births need a timezone or a UTC instant. Where the CLI falls back on the clock ("today", "now"), `now` allows the same.
// `noon`: a date given without a time means noon UTC on that date, so a dated question has one answer whenever it is asked
// (thoth-cli 0.2.29, SYS.md 4.2). Horary is the exception: its parts left out come from the present moment at its place.
function read(b:In,{p='',s='',zone,place,now=false,noon=false,label='the chart'}:{p?:string;s?:string;zone?:string;place?:[number,number];now?:boolean;noon?:boolean;label?:string}={}):Who{
  const lat=b['lat'+s]??b['latitude'+s],lng=b['lng'+s]??b['longitude'+s],located=given(lat)||given(lng);
  if(!located&&!place)bad(`Give lat${s} and lng${s} for ${label}.`);
  const where:[number,number]=located?[number(lat,'lat'+s,-90,90),number(lng,'lng'+s,-180,180)]:place!;
  const date=b[p+'date'+s],time=b[p+'time'+s],instant=b[p+'utc'+s],named=b['timezone'+s]??b['tz'+s];
  let tz:string|null;
  try{tz=resolveTimeZone(named);}catch{tz=bad(`timezone${s} must be an IANA name such as America/New_York.`);}
  let utc:Date,own:number|undefined;
  if(given(instant)){
    utc=new Date(String(instant));tz??='UTC';
    if(typeof instant!=='string'||!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(instant)||!Number.isFinite(utc.getTime()))bad(`${p}utc${s} must be an ISO instant such as 1990-06-15T18:30:00Z.`);
  }else{
    tz??=zone??bad(`Give timezone${s} (IANA, such as America/New_York) or ${p}utc${s} for ${label}.`);
    if(!now&&(!given(date)||!given(time)))bad(`Give ${p}date${s} (YYYY-MM-DD) and ${p}time${s} (HH:MM) for ${label}.`);
    if(noon&&given(date)&&!given(time)){
      utc=zonedTimeToUtc(String(date),'12:00','UTC');
      return {utc,zone:tz,lat:where[0],lng:where[1],local:utcToZoned(utc,tz)};
    }
    const clock=utcToZoned(new Date(),tz),d=given(date)?date:clock.date,t=given(time)?time:clock.time;
    // Before the zone had standard time the place ran on its own local mean time (thoth-cli 0.2.28): four minutes a degree.
    utc=zonedTimeToUtc(d,t,tz,where[1]);
    if(+utc!==+zonedTimeToUtc(d,t,tz))own=Math.round(where[1]*240);
  }
  return {utc,zone:tz,lat:where[0],lng:where[1],local:utcToZoned(utc,tz,own)};
}

export function createCommands(astro:Astro){
  const S=createSubjects(astro),E=createEvents(astro);
  const cast=(name:string,w:{utc:Date;lat:number;lng:number},full=false)=>S.subject(name,w.utc,w.lat,w.lng,full);
  // extract_planet_data and its shorter variants in cli.py.
  const planet=(p:Point)=>({sign:p.sign,position:r(p.position,4),abs_position:r(p.abs_pos,4),house:title(p.house),retrograde:Boolean(p.retrograde)});
  const brief=(p:Point)=>({sign:p.sign,position:r(p.position,4),house:title(p.house),retrograde:Boolean(p.retrograde)});
  const spot=(p:Point)=>({sign:p.sign,position:r(p.position,4)});
  const table=<T>(s:Subject,names:string[],shape:(p:Point)=>T)=>Object.fromEntries(names.filter(n=>s.points[n]).map(n=>[n,shape(s.points[n])]));
  const cusps=(s:Subject)=>Object.fromEntries(s.houses.map((h,i)=>[String(i+1),spot(h)]));
  const phase=(s:Subject)=>({name:s.lunar_phase.moon_phase_name,emoji:s.lunar_phase.moon_emoji});
  const byOrb=<T extends {orb:number}>(list:T[])=>list.sort((a,b)=>a.orb-b.orb);
  const label=(b:In,key='city')=>given(b[key])?text(b[key],key,100):null;
  // What a wheel shows of a chart: its fourteen points and twelve cusps, with the Ascendant and Midheaven named on the rim.
  // An aspect gets a line when the wheel shows both of its ends. In a bi-wheel the outer chart's angles are not shown;
  // `outer` says which end of each aspect is the outer chart's.
  const wheel=(s:Subject)=>({points:POINTS.filter(n=>s.points[n]).map(n=>s.points[n]),cusps:s.houses.map(h=>h.abs_pos)});
  const shown=(name:string,outer:boolean)=>POINTS.includes(name.toLowerCase())||(!outer&&(name==='Ascendant'||name==='Medium_Coeli'));
  const lines=(list:Aspect[],outer?:'p1_name'|'p2_name')=>list.filter(a=>shown(a.p1_name,outer==='p1_name')&&shown(a.p2_name,outer==='p2_name')).map(a=>({from:a.p1_abs_pos,to:a.p2_abs_pos,aspect:a.aspect}));
  const own=(s:Subject)=>lines(S.single(s).filter(a=>a.orbit<=8));
  const drawn=(wanted:boolean,make:()=>WheelInput)=>wanted?{svg:chartSvg(make())}:{};
  const nick=(name:string)=>clip(name,16);

  // One named body at an instant, without casting a whole chart.
  function bodyAt(jd:number,name:string,place?:[number,number]){
    const key=ALIASES[name]??name,south=key==='true_south_lunar_node';
    let longitude:number,speed=0;
    if(ANGLES.includes(key)){
      if(!place)bad(`Unknown body: ${name}`);
      const h=astro.houses(jd,Math.max(-66,Math.min(66,place![0])),place![1]),base=key==='ascendant'||key==='descendant'?h.ascendant:h.midheaven;
      longitude=key==='descendant'||key==='imum_coeli'?(base+180)%360:base;
    }else{
      const id:In={sun:0,moon:1,mercury:2,venus:3,mars:4,jupiter:5,saturn:6,uranus:7,neptune:8,pluto:9,true_north_lunar_node:11,true_south_lunar_node:11,mean_lilith:12,chiron:15};
      if(!Object.hasOwn(id,key))bad(`Unknown body: ${name}`);
      if(id[key]===15&&!astro.asteroids)bad('Chiron needs the asteroid file seas_18.se1.');
      const x=astro.calc(jd,id[key]);longitude=south?(x[0]+180)%360:x[0];speed=x[3];
    }
    return {sign:SIGNS[Math.floor(longitude/30)],position:r(longitude%30,4),abs_position:r(longitude,4),retrograde:speed<0};
  }
  const bodyName=(value:unknown)=>text(value,'body',40).toLowerCase();

  // thoth chart
  function chart(b:In){
    const image=wantsSvg(b),w=read(b),name=text(b.name,'name',200,'Subject'),s=cast(name,w,Boolean(b.full)),all=S.single(s);
    const elements:In={Fire:0,Earth:0,Air:0,Water:0},modes:In={Cardinal:0,Fixed:0,Mutable:0};
    for(const n of PLANETS.slice(0,7)){elements[s.points[n].element]++;modes[s.points[n].quality]++;}
    const result:In={name,datetime:{year:w.local.year,month:w.local.month,day:w.local.day,hour:w.local.hour,minute:w.local.minute},
      location:{lat:s.lat,lng:s.lng,city:label(b)},planets:table(s,POINTS,planet),houses:cusps(s),
      aspects:all.filter(a=>a.orbit<=8).map(a=>({planet1:a.p1_name,planet2:a.p2_name,aspect:a.aspect,orb:r(a.orbit,2)})),
      elements,modes,lunar_phase:phase(s),ascendant:spot(s.houses[0]),midheaven:spot(s.houses[9]),
      ...drawn(image,()=>({title:name,subtitle:`Natal chart · ${w.local.date} ${w.local.time}`,inner:wheel(s),aspects:lines(all.filter(a=>a.orbit<=8))}))};
    // --full: every point and aspect unrounded, with Kerykeion's field names. Not the whole Kerykeion model.
    if(b.full)result.full={schema_version:1,
      engine:{thoth_engine:ENGINE_VERSION,swiss_ephemeris:astro.version,data:'DE441',fallback_allowed:false},
      subject:{name,city:label(b),nation:label(b,'nation'),lng:s.lng,lat:s.lat,tz_str:w.zone,iso_formatted_local_datetime:w.local.iso,iso_formatted_utc_datetime:w.utc.toISOString().replace(/\.\d+Z$/,'+00:00'),julian_day:s.julian_day,
        day_of_week:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][w.local.weekday],zodiac_type:'Tropical',houses_system_identifier:'P',houses_system_name:'Placidus',perspective_type:'Apparent Geocentric',
        ...s.points,...Object.fromEntries(s.houses.map(h=>[h.name.toLowerCase(),h])),houses_names_list:s.houses.map(h=>h.name),active_points:Object.values(s.points).map(p=>p.name),lunar_phase:s.lunar_phase,
        year:w.local.year,month:w.local.month,day:w.local.day,hour:w.local.hour,minute:w.local.minute,is_diurnal:s.is_diurnal},
      aspects:all,
      aspect_settings:{active_points:['Sun','Moon','Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune','Pluto','True_North_Lunar_Node','True_South_Lunar_Node','Chiron','Mean_Lilith','Ascendant','Medium_Coeli','Descendant','Imum_Coeli'].filter(n=>s.points[n.toLowerCase()]),active_aspects:[['conjunction',10],['opposition',10],['trine',8],['sextile',6],['square',5],['quintile',1]].map(([name,orb])=>({name,orb})),legacy_settings:[],summary_orb_limit:8}};
    return result;
  }
  // thoth transit
  function transit(b:In){
    const image=wantsSvg(b),n=read(b,{p:'natal_',label:'the natal chart'}),natal=cast('Natal',n),orb=number(b.orb,'orb',0,30,3);
    const t=read(b,{p:'transit_',zone:n.zone,now:true,noon:true}),sky=cast('Transit',t);
    const short:In={True_North_Lunar_Node:'NN',True_South_Lunar_Node:'SN',Mean_Lilith:'Lilith',Medium_Coeli:'MC',Imum_Coeli:'IC',Ascendant:'ASC',Descendant:'DSC'};
    const found=S.dual(sky,natal).filter(a=>a.orbit<=orb),aspects=byOrb(found.map(a=>({transit_planet:short[a.p1_name]??a.p1_name,natal_planet:short[a.p2_name]??a.p2_name,aspect:a.aspect,orb:r(a.orbit,2)})));
    return {natal:{datetime:n.local.date,city:label(b)},transit:{datetime:t.local.date,planets:table(sky,PLANETS,planet),lunar_phase:phase(sky)},aspects,
      ...drawn(image,()=>({title:'Transits',subtitle:`Inner: natal ${n.local.date} · Outer: transit ${t.local.date}`,inner:wheel(natal),outer:wheel(sky),aspects:lines(found,'p1_name')}))};
  }
  // The chart for the moment a return is exact. Kerykeion casts it on the whole second.
  function returnChart(b:In,body:0|1,from:number){
    const image=wantsSvg(b),n=read(b,{p:'natal_',label:'the natal chart'}),natal=cast('Natal',n);
    const moved=given(b.return_lat??b.return_latitude)||given(b.return_lng??b.return_longitude);
    const lat=moved?number(b.return_lat??b.return_latitude,'return_lat',-90,90):n.lat,lng=moved?number(b.return_lng??b.return_longitude,'return_lng',-180,180):n.lng;
    let zone:string|null=n.zone;
    if(given(b.return_timezone)){try{zone=resolveTimeZone(b.return_timezone);}catch{bad('return_timezone must be an IANA name such as America/New_York.');}}
    const jd=E.crossing(body,natal.points[body?'moon':'sun'].abs_pos,jdOf(from)),utc=new Date(Math.floor(msOf(jd)/1000)*1000);
    const chart=cast('Return',{utc,lat,lng}),exact_datetime=utcToZoned(utc,zone!).iso;
    return {n,natal,chart,exact_datetime,city:label(b,'return_city')??label(b),picture:(title:string)=>drawn(image,()=>({title,subtitle:`Exact ${exact_datetime} · natal ${n.local.date}`,inner:wheel(chart),aspects:own(chart)}))};
  }
  // thoth solar-return
  function solarReturn(b:In){
    const year=number(b.year??b.return_year,'year',1800,2399);if(!Number.isInteger(year))bad('year must be a whole number.');
    const{n,chart:c,exact_datetime,city,picture}=returnChart(b,0,Date.UTC(year,0,1));
    return {type:'Solar Return',natal_date:n.local.date,return_year:year,exact_datetime,location:{city,lat:c.lat,lng:c.lng},planets:table(c,[...PLANETS,'chiron'],brief),houses:cusps(c),
      ascendant:spot(c.points.ascendant),midheaven:spot(c.points.medium_coeli),lunar_phase:phase(c),...picture(`Solar Return ${year}`)};
  }
  // thoth lunar-return
  function lunarReturn(b:In){
    const from=day(b.from,'from'),{n,natal,chart:c,exact_datetime,city,picture}=returnChart(b,1,from);
    return {type:'Lunar Return',natal_date:n.local.date,natal_moon:spot(natal.points.moon),search_from:ymd(from),exact_datetime,location:{city,lat:c.lat,lng:c.lng},planets:table(c,PLANETS,brief),houses:cusps(c),
      ascendant:spot(c.points.ascendant),midheaven:spot(c.points.medium_coeli),...picture('Lunar Return')};
  }
  const pair=(b:In,births=true)=>[1,2].map(i=>{
    const w=read(b,{s:String(i),label:'person '+i,...(births?{}:{zone:'UTC',place:GREENWICH})}),name=text(b['name'+i],'name'+i,200,'Person '+i);
    return {w,name,chart:cast(name,w)};
  });
  // thoth synastry
  function synastry(b:In){
    const image=wantsSvg(b),[one,other]=pair(b),orb=number(b.orb,'orb',0,30,6);
    const found=S.dual(one.chart,other.chart).filter(a=>a.orbit<=orb),aspects=byOrb(found.map(a=>({planet1:a.p1_name,planet2:a.p2_name,aspect:a.aspect,orb:r(a.orbit,2)})));
    const person=(p:typeof one)=>({name:p.name,date:p.w.local.date,planets:table(p.chart,POINTS,planet)});
    return {type:'Synastry',person1:person(one),person2:person(other),aspects,aspect_count:aspects.length,
      ...drawn(image,()=>({title:'Synastry',subtitle:`Inner: ${nick(one.name)}, ${one.w.local.date} · Outer: ${nick(other.name)}, ${other.w.local.date}`,inner:wheel(one.chart),outer:wheel(other.chart),aspects:lines(found,'p2_name')}))};
  }
  // thoth composite
  function composite(b:In){
    const image=wantsSvg(b),[one,other]=pair(b),name=`${one.name} + ${other.name}`,c=S.composite(one.chart,other.chart,name);
    return {type:'Composite',method:'midpoint',person1:{name:one.name,date:one.w.local.date},person2:{name:other.name,date:other.w.local.date},name,
      planets:table(c,[...PLANETS,'chiron'],p=>({sign:p.sign,position:r(p.position,4),abs_position:r(p.abs_pos,4),house:title(p.house)})),houses:cusps(c),ascendant:spot(c.houses[0]),midheaven:spot(c.houses[9]),
      ...drawn(image,()=>({title:`${nick(one.name)} + ${nick(other.name)}`,subtitle:`Composite chart (midpoints) · ${one.w.local.date} and ${other.w.local.date}`,inner:wheel(c),aspects:own(c)}))};
  }
  // thoth score. Like the CLI without a city, a person with no place or zone is read as UTC at Greenwich.
  function score(b:In){
    const[one,other]=pair(b,false),result=S.score(one.chart,other.chart);
    const person=(p:typeof one)=>({name:p.name,date:p.w.local.date,sun:p.chart.points.sun.sign,moon:p.chart.points.moon.sign,ascendant:p.chart.points.ascendant.sign});
    return {type:'Relationship Score',person1:person(one),person2:person(other),score:{value:result.score_value,description:result.score_description,is_destiny_sign:result.is_destiny_sign},
      breakdown:result.score_breakdown,aspects:result.aspects.map(a=>({planet1:a.p1_name,planet2:a.p2_name,aspect:a.aspect,orb:r(a.orbit,2)}))};
  }
  // The day-for-a-year chart shared by progressions and solar arc: whole days lived, divided by 365.25, added to the birth clock
  // time as days, cut to the minute, and read on the birth zone's clock (cli.py: progressions, solar_arc).
  function progressed(b:In){
    const n=read(b,{p:'natal_',label:'the natal chart'}),natal=cast('Natal',n),target=day(b.target_date,'target_date');
    const born=Date.UTC(n.local.year,n.local.month-1,n.local.day,n.local.hour,n.local.minute),years=Math.floor((target-born)/DAY)/365.25;
    const wall=new Date(Math.floor((born+Math.round(years*DAY*1000)/1000)/60000)*60000).toISOString();
    const chart=cast('Progressed',{utc:zonedTimeToUtc(wall.slice(0,10),wall.slice(11,16),n.zone,n.lng),lat:n.lat,lng:n.lng});
    return {n,natal,chart,target:ymd(target),years,progressed_date:wall.slice(0,10)};
  }
  // thoth progressions
  function progressions(b:In){
    const image=wantsSvg(b),{n,natal,chart:c,target,years,progressed_date}=progressed(b);
    const aspects=byOrb(S.dual(c,natal).filter(a=>a.orbit<=2).map(a=>({progressed:a.p1_name,natal:a.p2_name,aspect:a.aspect,orb:r(a.orbit,2)})));
    // As in the CLI, the picture is the progressed chart on its own, with its own aspects; the natal chart is not in it.
    return {type:'Secondary Progressions',method:'day-for-a-year',natal_date:n.local.date,target_date:target,age_at_target:r(years,2),progressed_date,
      progressed_planets:table(c,POINTS,planet),natal_planets:table(natal,POINTS,planet),progressed_to_natal_aspects:aspects,progressed_ascendant:spot(c.houses[0]),progressed_midheaven:spot(c.houses[9]),
      ...drawn(image,()=>({title:'Secondary Progressions',subtitle:`Natal ${n.local.date} · progressed to ${target}`,inner:wheel(c),aspects:own(c)}))};
  }
  // thoth solar-arc: every natal point moved by the progressed Sun's distance from the natal Sun.
  function solarArc(b:In){
    const{n,natal,chart:c,target,years}=progressed(b);
    let arc=norm(c.points.sun.abs_pos-natal.points.sun.abs_pos);if(arc>180)arc-=360;
    const direct=(p:Point)=>{const moved=norm(p.abs_pos+arc);return {sign:SIGNS[Math.floor(moved/30)],position:r(moved%30,4),abs_position:r(moved,4),natal_sign:p.sign,natal_position:r(p.position,4)};};
    const directed=table(natal,[...PLANETS,'chiron'],direct),aspects:{directed:string;natal:string;aspect:string;orb:number}[]=[];
    for(const d of PLANETS)for(const fixed of PLANETS){
      let apart=Math.abs(directed[d].abs_position-natal.points[fixed].abs_pos);if(apart>180)apart=360-apart;
      for(const[aspect,degree,orb]of [['conjunction',0,2],['opposition',180,2],['trine',120,2],['square',90,2],['sextile',60,1.5]] as [string,number,number][]){
        const off=Math.abs(apart-degree);if(off<=orb)aspects.push({directed:capital(d),natal:capital(fixed),aspect,orb:r(off,2)});
      }
    }
    return {type:'Solar Arc Directions',method:'Naibod (1°/year)',natal_date:n.local.date,target_date:target,age_at_target:r(years,2),solar_arc:r(arc,4),directed_planets:directed,
      directed_ascendant:direct(natal.houses[0]),directed_midheaven:direct(natal.houses[9]),directed_to_natal_aspects:byOrb(aspects).slice(0,20)};
  }
  // thoth transit-scan: noon UTC each day or week, as in thoth-cli 0.2.29; an aspect is listed the first time it comes within orb.
  function transitScan(b:In){
    const n=read(b,{p:'natal_',label:'the natal chart'}),natal=cast('Natal',n),from=day(b.from,'from'),to=day(b.to,'to'),orb=number(b.orb,'orb',0,30,1),by=step(b.step,['day','week'],'day'),stride=by==='week'?7:1;
    if((to-from)/DAY/stride>4000)bad('Scan at most 4000 steps at a time.');
    const hits=[],seen=new Set<string>();
    for(let at=from;at<=to;at+=stride*DAY){
      const date=ymd(at),sky=cast('Transit',{utc:zonedTimeToUtc(date,'12:00','UTC'),lat:n.lat,lng:n.lng});
      for(const a of S.dual(sky,natal)){
        const key=`${a.p1_name}-${a.aspect}-${a.p2_name}`;
        if(a.orbit<=orb&&!seen.has(key)){hits.push({date,transit_planet:a.p1_name,aspect:a.aspect,natal_planet:a.p2_name,orb:r(a.orbit,3)});seen.add(key);}
      }
      // As in cli.py: once more than 100 aspects have been seen the memory is wiped, which lets long scans report repeat passes.
      if(seen.size>100)seen.clear();
    }
    return {type:'Transit Scan',natal:{date:n.local.date},scan_range:{start:ymd(from),end:ymd(to),step:by,orb},hits,total_hits:hits.length};
  }
  // thoth horary. Planetary hour, applying aspects and void of course are the simplified rules written in cli.py: horary.
  function horary(b:In){
    const question=text(b.question,'question',500),placed=given(b.lat??b.latitude)||given(b.lng??b.longitude);
    const w=placed?read(b,{now:true}):read(b,{now:true,place:NEW_YORK,zone:'America/New_York'}),c=cast('Horary',w),moon=c.points.moon,asc=c.houses[0];
    const sequence=['Saturn','Jupiter','Mars','Sun','Venus','Mercury','Moon'],day_ruler=['Moon','Mars','Mercury','Jupiter','Venus','Saturn','Sun'][(w.local.weekday+6)%7];
    // Moon aspects and void of course, as the Python core: motion is linear over the hours left in the Moon's sign, from each
    // body's daily speed. Applying means the gap to exact is shrinking. Void of course means the Moon perfects no Ptolemaic aspect
    // to the Sun, Mercury, Venus, Mars, Jupiter or Saturn before it leaves its sign.
    const moonAspects:{planet:string;aspect:string;orb:number;applying:boolean}[]=[];
    const moonSpeed=moon.speed??0,traditional=['sun','mercury','venus','mars','jupiter','saturn'];
    const next_aspect=nextMoonAspect({lon:moon.abs_pos,speed:moonSpeed},traditional.map(n=>({name:capital(n),lon:c.points[n].abs_pos,speed:c.points[n].speed??0})));
    for(const name of traditional){
      const p=c.points[name],relative=norm(moon.abs_pos-p.abs_pos),apart=relative<=180?relative:360-relative,closing=moonSpeed-(p.speed??0),widening=relative<=180?closing:-closing;
      for(const[aspect,degree,orb]of [['conjunction',0,8],['sextile',60,6],['square',90,8],['trine',120,8],['opposition',180,8]] as [string,number,number][]){
        const off=Math.abs(apart-degree);
        if(off<=orb)moonAspects.push({planet:capital(name),aspect,orb:r(off,2),applying:(apart-degree)*widening<0});
      }
    }
    byOrb(moonAspects);
    const void_of_course=next_aspect===null,planets=table(c,PLANETS,brief),strictures:string[]=[];
    if(asc.position<3)strictures.push('Early Ascendant (< 3°) — Question may be premature or poorly formulated');
    if(asc.position>27)strictures.push('Late Ascendant (> 27°) — The matter may be already decided or too late');
    if(void_of_course)strictures.push('Moon void of course — Nothing may come of the matter (or: outcome already fated)');
    if(planets.saturn.house==='Seventh House')strictures.push("Saturn in 7th — Difficulty for the astrologer; possible error in judgment");
    if(planets.saturn.house==='First House')strictures.push('Saturn in 1st — The querent may be fearful, depressed, or asking in bad faith');
    if(moon.abs_pos>=195&&moon.abs_pos<=225)strictures.push('Moon in Via Combusta (15° Lib - 15° Sco) — Danger, unpredictability');
    return {type:'Horary Chart',question,cast_time:{datetime:`${w.local.date} ${w.local.time}`,city:label(b)??(placed?null:'New York')},
      planetary_hour:sequence[(sequence.indexOf(day_ruler)+w.local.hour)%7],day_ruler,
      querent:{house:1,sign:asc.sign,ruler:RULERS[asc.sign],ruler_position:planets[RULERS[asc.sign].toLowerCase()]??{}},
      moon:{sign:moon.sign,position:r(moon.position,4),house:title(moon.house),void_of_course,next_aspect,degrees_until_sign_change:r(30-moon.position,2),aspects:moonAspects.slice(0,10)},
      strictures,houses:Object.fromEntries(c.houses.map((h,i)=>[String(i+1),{...spot(h),ruler:RULERS[h.sign],topic:HOUSE_TOPICS[i]}])),planets,ascendant:spot(asc),midheaven:spot(c.houses[9])};
  }
  // thoth ephemeris
  function ephemeris(b:In){
    const body=bodyName(b.body),w=read(b,{now:true,noon:true,zone:'UTC',place:[0,0]});
    return {body,datetime:w.local.date,...bodyAt(jdOf(w.utc.getTime()),body)};
  }
  // thoth ephemeris-range: noon UTC at each step, then the steps where the sign or the direction changed.
  function ephemerisRange(b:In){
    const body=bodyName(b.body),from=day(b.from,'from'),to=day(b.to,'to'),by=step(b.step,['day','week','month'],'month'),stride=by==='day'?1:by==='week'?7:30;
    if((to-from)/DAY/stride>5000)bad('Ask for at most 5000 steps at a time.');
    const positions=[];
    for(let at=from;at<=to;at+=stride*DAY)positions.push({date:ymd(at),...bodyAt(jdOf(at+DAY/2),body)});
    const sign_changes=[],retrograde_stations=[];
    for(let i=1;i<positions.length;i++){
      const now=positions[i],before=positions[i-1];
      if(now.sign!==before.sign)sign_changes.push({date:now.date,from:before.sign,to:now.sign});
      if(now.retrograde!==before.retrograde)retrograde_stations.push({date:now.date,station:now.retrograde?'retrograde':'direct',sign:now.sign,position:now.position});
    }
    return {body,range:{start:ymd(from),end:ymd(to),step:by},positions,sign_changes,retrograde_stations};
  }
  // thoth ephemeris-multi: several bodies from 00:00 UTC on the start date. Limits are Kerykeion's (730 daily points, 8760 hourly).
  function ephemerisMulti(b:In){
    const bodies=(Array.isArray(b.bodies)?b.bodies.map(String):given(b.bodies)?String(b.bodies).split(','):PLANETS.slice(0,7)).map((s:string)=>s.trim().toLowerCase());
    if(!bodies.length||bodies.length>20||bodies.some((s:string)=>!s||s.length>40))bad('bodies must list 1 to 20 names.');
    const from=day(b.from,'from'),to=day(b.to,'to'),by=step(b.step,['hour','day','week','month'],'day'),hourly=by==='hour',stride=hourly?DAY/24:(by==='week'?7:by==='month'?30:1)*DAY;
    const count=Math.floor((to-from)/stride)+1,place:[number,number]=[number(b.lat??b.latitude,'lat',-90,90,GREENWICH[0]),number(b.lng??b.longitude,'lng',-180,180,GREENWICH[1])];
    if(count<1)bad('No dates found. Check the date range and step values.');
    if(count>(hourly?8760:730))bad(`Too many ${hourly?'hours':'days'}: ${count} > ${hourly?8760:730}. Reduce the date range.`);
    const positions=Array.from({length:count},(_,i)=>{
      const at=from+i*stride,row:In={datetime:new Date(at).toISOString().replace('.000Z','+00:00')};
      for(const body of bodies)row[body]=bodyAt(jdOf(at),body,place);
      return row;
    });
    return {type:'Multi-Body Ephemeris',bodies,range:{start:ymd(from),end:ymd(to),step:by},positions,total_points:positions.length};
  }
  // thoth electional, as written in packages/cli/src/bin.ts: daily sky, aspects with fixed orbs, a simple void-of-course test and a score.
  function electional(b:In){
    const from=day(b.start,'start'),to=day(b.end,'end'),by=step(b.step,['hour','day','week','month'],'day');
    if(to<=from)bad('End date must be after start date');
    const lat=b.lat??b.latitude,lng=b.lng??b.longitude,location=given(b.city)?`${text(b.city,'city',100)}, ${text(b.nation,'nation',20,'US')}`:given(lat)&&given(lng)&&Number(lat)&&Number(lng)?`${Number(lat)}°, ${Number(lng)}°`:null;
    const rows=ephemerisMulti({bodies:PLANETS,from:b.start,to:b.end,step:by,lat,lng}).positions;
    const KINDS:[string,string,number,number][]=[['conjunction','☌',0,8],['sextile','⚹',60,4],['square','□',90,6],['trine','△',120,6],['opposition','☍',180,8]];
    const dailyData:In[]=[],keyDates:In[]=[],retrogradeWindows:In={};let previous='';
    for(const row of rows){
      const date=row.datetime.split('T')[0],sun=row.sun,moon=row.moon;
      let lead=moon.abs_position-sun.abs_position;if(lead<0)lead+=360;
      const names=['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'],icons=['🌑','🌒','🌓','🌔','🌕','🌖','🌗','🌘'],slot=lead<22.5||lead>=337.5?0:Math.floor((lead+22.5)/45);
      const off=Math.abs(moon.abs_position-sun.abs_position),apart=off>180?360-off:off;
      if(apart<5)keyDates.push({date,event:`New Moon in ${moon.sign}`,quality:'beginnings'});
      else if(Math.abs(apart-180)<5)keyDates.push({date,event:`Full Moon in ${moon.sign}`,quality:'culmination'});
      if(previous&&previous!==moon.sign)keyDates.push({date,event:`Moon enters ${moon.sign}`,quality:'ingress'});
      previous=moon.sign;
      const planets:In={},bodies=[{name:'moon',at:moon.abs_position}];
      for(const name of PLANETS.slice(2)){
        const p=row[name];planets[name]={sign:p.sign,degree:p.position,retrograde:p.retrograde};bodies.push({name,at:p.abs_position});
        if(p.retrograde){retrogradeWindows[name]??={start:date,sign:p.sign};retrogradeWindows[name].end=date;}
      }
      const aspects=[];
      for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
        const gap=Math.abs(bodies[i].at-bodies[j].at),separation=gap>180?360-gap:gap,kind=KINDS.find(k=>Math.abs(separation-k[2])<=k[3]);
        if(kind)aspects.push({planet1:bodies[i].name,planet2:bodies[j].name,aspect:kind[0],symbol:kind[1],orb:Math.round(Math.abs(separation-kind[2])*10)/10});
      }
      // Void of course at this sample instant, by the same rule as horary. (thoth-cli 0.2.27 guessed it from "no Moon aspect within 3°".)
      const jd=jdOf(Date.parse(row.datetime)),speedOf=(id:number)=>astro.calc(jd,id);
      const lunar=speedOf(1),vocMoon=nextMoonAspect({lon:lunar[0],speed:lunar[3]},[0,2,3,4,5,6].map(id=>{const x=speedOf(id);return {name:String(id),lon:x[0],speed:x[3]};}))===null;
      let points=0;
      for(const a of aspects){
        const soft=a.aspect==='trine'||a.aspect==='sextile',has=(name:string)=>a.planet1===name||a.planet2===name;
        if(soft)points+=1;if(a.aspect==='square')points-=1;if(a.aspect==='opposition')points-=0.5;
        if(has('jupiter')&&soft)points+=1;if(has('venus')&&soft)points+=0.5;
      }
      if(planets.mercury.retrograde)points-=2;
      dailyData.push({date,moon:{sign:moon.sign,degree:moon.position,phase:names[slot],phaseIcon:icons[slot]},planets,aspects,vocMoon,quality:points>=4?'excellent':points>=2?'good':points>=0?'neutral':points>=-2?'challenging':'difficult'});
    }
    const days=(quality:string)=>dailyData.filter(d=>d.quality===quality).map(d=>d.date);
    return {range:{start:ymd(from),end:ymd(to),days:Math.ceil((to-from)/DAY),step:by,location},dailyData,keyDates,retrogradeWindows,
      summary:{excellentDays:days('excellent'),goodDays:days('good'),avoidDays:days('difficult'),vocMoonDays:dailyData.filter(d=>d.vocMoon).map(d=>d.date)}};
  }
  // thoth moon, and with `extended` thoth moon --extended.
  function moon(b:In){
    if(b.extended===true||b.extended==='true'||b.extended==='1')return moonExtended(b);
    const w=read(b,{now:true,noon:true,zone:'UTC',place:NEW_YORK}),jd=jdOf(w.utc.getTime()),sun=astro.calc(jd,0)[0],at=bodyAt(jd,'moon'),lead=norm(astro.calc(jd,1)[0]-sun);
    // `illumination` is the CLI's figure, |180 − angle| / 180, which runs backwards (100 at new moon). `illuminated_fraction` is the lit share of the disc.
    return {datetime:w.local.date,moon:{sign:at.sign,position:at.position,abs_position:at.abs_position},
      phase:{name:['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'][Math.floor(lead/45)],angle:r(lead,2),illumination:r(Math.abs(180-lead)/180*100,1),illuminated_fraction:r((1-Math.cos(lead*Math.PI/180))*50,1)}};
  }
  // Kerykeion's MoonPhaseDetailsFactory as cli.py: moon_extended prints it. Moonrise and moonset are null there too.
  function moonExtended(b:In){
    const w=read(b,{now:true,noon:true,zone:'UTC',place:NEW_YORK}),at=Math.floor(w.utc.getTime()/60000)*60000,jd=jdOf(at),sun=astro.calc(jd,0)[0],moonAt=astro.calc(jd,1)[0],lead=norm(moonAt-sun),lit=0.5*(1-Math.cos(lead*Math.PI/180));
    const lunar=moonPhase(moonAt,sun);
    // strftime('%a, %d %b %Y %H:%M:%S %z') in UTC.
    const stamp=(t:number)=>new Date(Math.floor(msOf(t)/1000)*1000).toUTCString().replace('GMT','+0000');
    const windows=Object.fromEntries([['new_moon',0],['first_quarter',90],['full_moon',180],['last_quarter',270]].map(([name,angle])=>{
      const next=E.phase(jd,angle as number,true),last=E.phase(jd,angle as number,false);
      return [name,{last:stamp(last),next:stamp(next),days_until_next:Math.round((msOf(next)-at)/DAY)}];
    })),age_days=Math.round((at-Math.floor(msOf(E.phase(jd,0,false))/1000)*1000)/DAY);
    // Sunrise and sunset are looked for from local midnight of the chart's own day.
    const midnight=zonedTimeToUtc(w.local.date,'00:00',w.zone).getTime(),{rise,set}=E.sunRiseSet(jdOf(midnight),w.lat,w.lng),up=rise!==null&&set!==null;
    const hm=(ms:number)=>utcToZoned(new Date(ms),w.zone).time,length=up?Math.round((msOf(set!)-msOf(rise!))/60000):0;
    const solar=E.nextSolarEclipse(jd),lunarEclipse=E.nextLunarEclipse(jd),major=['New Moon','First Quarter','Full Moon','Last Quarter'][Math.round(lead/90)%4];
    return {type:'Moon Extended',datetime:w.local.date,location:{lat:w.lat,lng:w.lng,timezone:w.zone},
      sun:{sunrise:up?hm(msOf(rise!)):null,sunset:up?hm(msOf(set!)):null,solar_noon:up?hm((msOf(rise!)+msOf(set!))/2):null,day_length:up?`${Math.floor(length/60)}:${two(length%60)}`:null,next_solar_eclipse:{date:stamp(solar.jd),type:solar.type}},
      moon:{sign:bodyAt(jd,'moon').sign,phase_name:lunar.moon_phase_name,major_phase:major,stage:lead<180?'waxing':'waning',illumination:`${Math.round(lit*100)}%`,age_days,emoji:lunar.moon_emoji,moonrise:null,moonset:null,
        next_lunar_eclipse:{date:stamp(lunarEclipse.jd),type:lunarEclipse.type}},
      upcoming_phases:windows};
  }
  // thoth core-version
  const version=()=>({version:ENGINE_VERSION,engine:'thoth-engine',swiss_ephemeris:astro.version,data:'DE441',years:'1800-2399',chiron:astro.asteroids,fallback_allowed:false});

  // The other commands draw nothing in the CLI either. Asking one of them for an image is refused, never ignored.
  const plain=<T>(run:(b:In)=>T)=>(b:In)=>{if(wantsSvg(b))bad('This command has no SVG output. Only chart, transit, solar-return, lunar-return, synastry, composite and progressions draw a chart.');return run(b);};
  return {chart,transit,solarReturn,lunarReturn,synastry,composite,score:plain(score),progressions,solarArc:plain(solarArc),transitScan:plain(transitScan),horary:plain(horary),
    ephemeris:plain(ephemeris),ephemerisRange:plain(ephemerisRange),ephemerisMulti:plain(ephemerisMulti),electional:plain(electional),moon:plain(moon),version};
}

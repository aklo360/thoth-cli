// Charts, aspects, composites and relationship scores with the rules of the Thoth CLI's Python core.
// The Python core hands these to Kerykeion 5 (AGPL-3.0, Giacomo Battaglia); each function here names the Kerykeion function it ports.
// Positions come from this engine's Swiss Ephemeris files, so they differ from the Python core (which falls back to Moshier) by arcseconds.
import type {createAstrology} from './astrology.ts';
type Swiss=Pick<Awaited<ReturnType<typeof createAstrology>>,'calc'|'houses'|'topocentric'|'asteroids'>;

export const SIGNS=['Ari','Tau','Gem','Can','Leo','Vir','Lib','Sco','Sag','Cap','Aqu','Pis'];
const QUALITIES=['Cardinal','Fixed','Mutable'],ELEMENTS=['Fire','Earth','Air','Water'],SIGN_EMOJI=['♈️','♉️','♊️','♋️','♌️','♍️','♎️','♏️','♐️','♑️','♒️','♓️'];
export const HOUSE_NAMES=['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth','Ninth','Tenth','Eleventh','Twelfth'].map(n=>n+'_House');
// Swiss Ephemeris body numbers. Chiron (15) is read from the asteroid file seas_18.se1.
export const BODY_IDS:Record<string,number>={Sun:0,Moon:1,Mercury:2,Venus:3,Mars:4,Jupiter:5,Saturn:6,Uranus:7,Neptune:8,Pluto:9,True_North_Lunar_Node:11,Mean_Lilith:12,Chiron:15};
// Kerykeion compares points in this order (DEFAULT_CELESTIAL_POINTS_SETTINGS filtered by DEFAULT_ACTIVE_POINTS); the numbers are its point ids.
const ASPECT_ORDER:[string,number][]=[['Sun',0],['Moon',1],['Mercury',2],['Venus',3],['Mars',4],['Jupiter',5],['Saturn',6],['Uranus',7],['Neptune',8],['Pluto',9],['True_North_Lunar_Node',11],['Chiron',12],['Ascendant',13],['Medium_Coeli',14],['Descendant',15],['Imum_Coeli',16],['Mean_Lilith',17],['True_South_Lunar_Node',19]];
const AXES=['Ascendant','Medium_Coeli','Descendant','Imum_Coeli'];
const OPPOSITE:Record<string,string>={Ascendant:'Descendant',Descendant:'Ascendant',Medium_Coeli:'Imum_Coeli',Imum_Coeli:'Medium_Coeli',True_North_Lunar_Node:'True_South_Lunar_Node',True_South_Lunar_Node:'True_North_Lunar_Node'};
// DEFAULT_ACTIVE_ASPECTS orbs, tested in degree order as in DEFAULT_CHART_ASPECTS_SETTINGS.
export const ASPECTS:[string,number,number][]=[['conjunction',0,10],['sextile',60,6],['quintile',72,1],['square',90,5],['trine',120,8],['opposition',180,10]];
const PHASE_NAMES=['New Moon','Waxing Crescent','First Quarter','Waxing Gibbous','Full Moon','Waning Gibbous','Last Quarter','Waning Crescent'],PHASE_EMOJI=['🌑','🌒','🌓','🌔','🌕','🌖','🌗','🌘'];

export type Point={name:string;quality:string;element:string;sign:string;sign_num:number;position:number;abs_pos:number;emoji:string;point_type:string;house?:string;retrograde?:boolean;speed?:number;declination?:number};
export type Phase={degrees_between_s_m:number;moon_phase:number;moon_emoji:string;moon_phase_name:string};
export type Subject={name:string;utc?:Date;julian_day?:number;lat?:number;lng?:number;points:Record<string,Point>;houses:Point[];lunar_phase:Phase;is_diurnal?:boolean};
export type Aspect={p1_name:string;p1_owner:string;p1_abs_pos:number;p2_name:string;p2_owner:string;p2_abs_pos:number;aspect:string;orbit:number;aspect_degrees:number;diff:number;p1:number;p2:number;p1_speed?:number;p2_speed?:number;aspect_movement?:string};

export const norm=(d:number)=>((d%360)+360)%360;
// swe_difdeg2n: the signed shortest arc from b to a, in [-180, 180).
export const arc=(a:number,b:number)=>{const d=norm(a-b);return d>=180?d-360:d;};
const close=(a:number,b:number)=>Math.abs(a-b)<=Math.max(1e-9*Math.max(Math.abs(a),Math.abs(b)),1e-12);

// utilities.get_kerykeion_point_from_degree
export function point(degree:number,name:string,point_type='AstrologicalPoint'):Point{
  const d=degree<0?norm(degree):degree;
  if(!(d<360))throw new Error('Error in calculating positions! Degrees: '+degree);
  const n=Math.floor(d/30);
  return {name,quality:QUALITIES[n%3],element:ELEMENTS[n%4],sign:SIGNS[n],sign_num:n,position:d%30,abs_pos:d,emoji:SIGN_EMOJI[n],point_type};
}
// utilities.is_point_between and get_planet_house: the cusp itself belongs to the house it opens.
export function houseOf(degree:number,cusps:number[]){
  for(let i=0;i<12;i++){
    const start=norm(cusps[i]),end=norm(cusps[(i+1)%12]),target=norm(degree),span=norm(end-start);
    if(span>180)throw new RangeError('House cusps more than 180° apart cannot hold a chart.');
    if(close(target,start)||(!close(target,end)&&norm(target-start)<span))return HOUSE_NAMES[i];
  }
  throw new Error('Error in house calculation, planet: '+degree);
}
// utilities.calculate_moon_phase: 28 equal steps of the Moon's lead over the Sun, grouped into eight names.
export function moonPhase(moon:number,sun:number):Phase{
  const degrees_between_s_m=norm(moon-sun),p=Math.floor(degrees_between_s_m/(360/28))+1;
  const i=p===1?0:p<7?1:p<=9?2:p<14?3:p===14?4:p<20?5:p<=22?6:7;
  return {degrees_between_s_m,moon_phase:p,moon_emoji:PHASE_EMOJI[i],moon_phase_name:PHASE_NAMES[i]};
}
// aspects_utils.get_aspect_from_two_points: the first aspect whose orb holds the separation.
export function aspectOf(a:number,b:number){
  const distance=Math.abs(arc(a,b));
  for(const[name,degree,orb]of ASPECTS)if(degree-orb<=distance&&distance<=degree+orb)return {name,aspect_degrees:degree,orbit:Math.abs(distance-degree),diff:Math.abs(a-b)};
  return null;
}
// aspects_utils.calculate_aspect_movement: step both points 0.001 day and see whether the orb shrinks.
function movement(a:number,b:number,degree:number,speedA:number,speedB:number){
  if(Math.abs(speedA-speedB)<1e-9)return 'Static';
  const orb=(x:number,y:number)=>Math.abs(Math.abs(arc(x,y))-degree),change=orb(norm(a+speedA*.001),norm(b+speedB*.001))-orb(a,b);
  return Math.abs(change)<1e-6?'Static':change<0?'Applying':'Separating';
}
// utilities.circular_mean
const midpoint=(a:number,b:number)=>{const r=Math.PI/180,m=Math.atan2((Math.sin(a*r)+Math.sin(b*r))/2,(Math.cos(a*r)+Math.cos(b*r))/2)/r;return m<0?m+360:m;};
const active=(s:Subject)=>ASPECT_ORDER.filter(([name])=>s.points[name.toLowerCase()]).map(([name,id])=>({...s.points[name.toLowerCase()],id}));

export function createSubjects(swe:Swiss){
  // AstrologicalSubjectFactory.from_birth_data with Kerykeion's defaults: tropical, apparent geocentric, Placidus,
  // true node, mean Lilith, Chiron. Latitude beyond ±66° is held at ±66° for the houses, as Kerykeion does.
  function subject(name:string,utc:Date,latitude:number,longitude:number,withDeclination=false):Subject{
    const julian_day=utc.getTime()/86400000+2440587.5,lat=Math.max(-66,Math.min(66,latitude)),h=swe.houses(julian_day,lat,longitude);
    if(h.status!==0)throw new RangeError('Placidus houses are unavailable at this latitude.');
    const points:Record<string,Point>={},put=(p:Point,speed:number,declination?:number)=>{
      points[p.name.toLowerCase()]=Object.assign(p,{house:houseOf(p.abs_pos,h.cusps),retrograde:speed<0&&!AXES.includes(p.name),speed},declination===undefined?{}:{declination});return p;
    };
    for(const[body,id]of Object.entries(BODY_IDS)){
      if(id===15&&!swe.asteroids)continue;
      const[longitudeOf,,,speed]=swe.calc(julian_day,id),declination=withDeclination?swe.calc(julian_day,id,258|2048)[1]:undefined;
      put(point(longitudeOf,body),speed,declination);
      if(id===11){const south=put(point((longitudeOf+180)%360,'True_South_Lunar_Node'),-speed,declination===undefined?undefined:-declination);south.retrograde=speed<0;}
    }
    // Kerykeion gives the four angles a nominal speed of 360° a day so that they always count as the faster point.
    put(point(h.ascendant,'Ascendant'),360);put(point(h.midheaven,'Medium_Coeli'),360);
    put(point((h.ascendant+180)%360,'Descendant'),360);put(point((h.midheaven+180)%360,'Imum_Coeli'),360);
    const result:Subject={name,utc,julian_day,lat,lng:longitude,points,houses:h.cusps.map((c,i)=>point(c,HOUSE_NAMES[i],'House')),lunar_phase:moonPhase(points.moon.abs_pos,points.sun.abs_pos)};
    if(withDeclination)result.is_diurnal=swe.topocentric(julian_day,0,lat,longitude).altitude>=0;
    return result;
  }
  // AspectsFactory.single_chart_aspects: every pair once, skipping a point against its own opposite.
  function single(s:Subject):Aspect[]{
    const list=active(s),found:Aspect[]=[];
    for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
      const a=list[i],b=list[j];if(OPPOSITE[a.name]===b.name)continue;
      const hit=aspectOf(a.abs_pos,b.abs_pos);if(!hit)continue;
      const p1_speed=a.speed||0,p2_speed=b.speed||0,aspect_movement=AXES.includes(a.name)&&AXES.includes(b.name)?'Static':movement(a.abs_pos,b.abs_pos,hit.aspect_degrees,p1_speed,p2_speed);
      found.push({p1_name:a.name,p1_owner:s.name,p1_abs_pos:a.abs_pos,p2_name:b.name,p2_owner:s.name,p2_abs_pos:b.abs_pos,aspect:hit.name,orbit:hit.orbit,aspect_degrees:hit.aspect_degrees,diff:hit.diff,p1:a.id,p2:b.id,p1_speed,p2_speed,aspect_movement});
    }
    return found;
  }
  // AspectsFactory.dual_chart_aspects: every point of the first chart against every point of the second.
  function dual(first:Subject,second:Subject):Aspect[]{
    const listA=active(first).filter(p=>second.points[p.name.toLowerCase()]),listB=active(second).filter(p=>first.points[p.name.toLowerCase()]),found:Aspect[]=[];
    for(const a of listA)for(const b of listB){
      const hit=aspectOf(a.abs_pos,b.abs_pos);
      if(hit)found.push({p1_name:a.name,p1_owner:first.name,p1_abs_pos:a.abs_pos,p2_name:b.name,p2_owner:second.name,p2_abs_pos:b.abs_pos,aspect:hit.name,orbit:hit.orbit,aspect_degrees:hit.aspect_degrees,diff:hit.diff,p1:a.id,p2:b.id});
    }
    return found;
  }
  // CompositeSubjectFactory.get_midpoint_composite_subject_model: circular midpoints of each pair of points and cusps;
  // the twelve cusp midpoints are then sorted clockwise from the first.
  function composite(first:Subject,second:Subject,name:string):Subject{
    const means=first.houses.map((h,i)=>midpoint(h.abs_pos,second.houses[i].abs_pos)),ahead=(d:number)=>norm(norm(d)-norm(means[0]));
    const cusps=[means[0],...means.slice(1).sort((a,b)=>ahead(a)-ahead(b))],points:Record<string,Point>={};
    for(const key of Object.keys(first.points))if(second.points[key]){
      const p=point(midpoint(first.points[key].abs_pos,second.points[key].abs_pos),first.points[key].name);
      points[key]=Object.assign(p,{house:houseOf(p.abs_pos,cusps)});
    }
    return {name,points,houses:cusps.map((c,i)=>point(c,HOUSE_NAMES[i],'House')),lunar_phase:moonPhase(points.moon.abs_pos,points.sun.abs_pos)};
  }
  // RelationshipScoreFactory.get_relationship_score (Ciro Discepolo's method), major aspects only.
  function score(first:Subject,second:Subject){
    let score_value=0;const breakdown:{rule:string;description:string;points:number;details:string}[]=[],aspects:Aspect[]=[];
    const sun1=first.points.sun,sun2=second.points.sun,is_destiny_sign=sun1.quality===sun2.quality;
    if(is_destiny_sign){score_value+=5;breakdown.push({rule:'destiny_sign',description:`Both Sun signs share ${sun1.quality} quality`,points:5,details:`${sun1.sign} - ${sun2.sign}`});}
    const add=(a:Aspect,points:number,rule:string,description:string)=>{
      if(a.aspect==='quintile')return;
      score_value+=points;aspects.push(a);
      breakdown.push({rule,description,points,details:`${a.p1_name}-${a.p2_name} ${a.aspect} (orbit: ${a.orbit.toFixed(2)}°)`});
    };
    for(const a of dual(first,second)){
      const pair=(x:string,y:string)=>(a.p1_name===x&&a.p2_name===y)||(a.p1_name===y&&a.p2_name===x),hard=['conjunction','opposition','square'].includes(a.aspect);
      const grade=():[number,string]=>a.orbit<=2?[11,'high precision (≤2°)']:[8,'standard'];
      if(pair('Sun','Sun')&&hard){const[p,label]=grade();add(a,p,'sun_sun_major',`Sun-Sun ${a.aspect} (${label})`);}
      if(pair('Sun','Moon')&&a.aspect==='conjunction'){const[p,label]=grade();add(a,p,'sun_moon_conjunction',`Sun-Moon conjunction (${label})`);}
      if(pair('Sun','Moon')&&a.aspect!=='conjunction')add(a,4,'sun_moon_other',`Sun-Moon ${a.aspect}`);
      if(pair('Sun','Sun')&&!hard)add(a,4,'sun_sun_minor',`Sun-Sun ${a.aspect}`);
      if(pair('Sun','Ascendant'))add(a,4,'sun_ascendant',`Sun-Ascendant ${a.aspect}`);
      if(pair('Moon','Ascendant'))add(a,4,'moon_ascendant',`Moon-Ascendant ${a.aspect}`);
      if(pair('Venus','Mars'))add(a,4,'venus_mars',`Venus-Mars ${a.aspect}`);
    }
    const score_description=score_value<5?'Minimal':score_value<10?'Medium':score_value<15?'Important':score_value<20?'Very Important':score_value<30?'Exceptional':'Rare Exceptional';
    return {score_value,score_description,is_destiny_sign,aspects,score_breakdown:breakdown};
  }
  return {subject,single,dual,composite,score};
}

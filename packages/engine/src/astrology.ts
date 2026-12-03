import createModule from './vendor/swisseph.js';

const names=['sun','moon','mercury','venus','mars','jupiter','saturn','uranus','neptune','pluto'] as const;
const signs=['Ari','Tau','Gem','Can','Leo','Vir','Lib','Sco','Sag','Cap','Aqu','Pis'];
type PlanetPosition={sign:string;position:number;abs_position:number;retrograde:boolean};
type SwissModule={
  ccall(name:string,result:string|null,types:string[],args:unknown[]):any;
  _malloc(size:number):number;_free(pointer:number):void;
  getValue(pointer:number,type:string):number;UTF8ToString(pointer:number):string;
  setValue(pointer:number,value:number,type:string):void;
  FS:{mkdir(path:string):void;writeFile(path:string,data:Uint8Array):void};
};

export async function createAstrology(wasm:WebAssembly.Module,files:Record<string,ArrayBuffer|Uint8Array>){
  for(const name of ['sepl_18.se1','semo_18.se1']){
    if(!files?.[name]?.byteLength)throw new Error('Required Swiss Ephemeris data is missing');
  }
  const m:SwissModule=await createModule({instantiateWasm(imports:WebAssembly.Imports,done:(i:WebAssembly.Instance)=>void){
    const instance=new WebAssembly.Instance(wasm,imports);done(instance);return instance.exports;
  }});
  m.FS.mkdir('/ephe');
  for(const[name,bytes]of Object.entries(files))m.FS.writeFile('/ephe/'+name,new Uint8Array(bytes));
  m.ccall('swe_set_ephe_path',null,['string'],['/ephe']);
  const versionBuffer=m._malloc(256);
  let version:string;
  try{version=m.ccall('swe_version','string',['number'],[versionBuffer]);}finally{m._free(versionBuffer);}
  function julianDay(at:Date){
    if(!Number.isFinite(at.getTime()))throw new RangeError('Invalid chart time');
    if(at.getUTCFullYear()<1800||at.getUTCFullYear()>=2400)throw new RangeError('Installed ephemeris covers 1800–2399.');
    return m.ccall('swe_julday','number',Array(5).fill('number'),[at.getUTCFullYear(),at.getUTCMonth()+1,at.getUTCDate(),at.getUTCHours()+at.getUTCMinutes()/60+at.getUTCSeconds()/3600+at.getUTCMilliseconds()/3600000,1]);
  }
  // Low-level access for subject.ts, events.ts and commands.ts. Same rules as sky(): 1800–2399 only, Swiss Ephemeris files only, no fallback.
  // Chiron needs the optional asteroid file seas_18.se1; `asteroids` says whether it was supplied.
  // The window opens at 06:00 UT on 1 January 1800: before that, Pluto's light left it earlier than the data begins.
  const MIN_JD=2378496.75,MAX_JD=2597641.5,asteroids=Boolean(files['seas_18.se1']?.byteLength),scratch=m._malloc(48+256+13*8+10*8+24+24);
  const inRange=(jd:number)=>{if(!(jd>=MIN_JD&&jd<MAX_JD))throw new RangeError('Installed ephemeris covers 1800–2399.');};
  function calc(jd:number,body:number,flags=258){
    inRange(jd);
    const got=m.ccall('swe_calc_ut','number',['number','number','number','number','number'],[jd,body,flags,scratch,scratch+48]);
    if(got<0)throw new Error(m.UTF8ToString(scratch+48));
    if((got&7)!==2)throw new Error('Swiss Ephemeris data unavailable; fallback calculations are disabled');
    return Array.from({length:6},(_,i)=>m.getValue(scratch+i*8,'double'));
  }
  // Placidus cusps, angles and ARMC (sidereal time as an angle). `status` is non-zero where Placidus fails.
  function houses(jd:number,latitude:number,longitude:number){
    inRange(jd);
    const cusps=scratch+304,angles=cusps+13*8;
    const status=m.ccall('swe_houses_ex','number',Array(7).fill('number'),[jd,0,latitude,longitude,'P'.charCodeAt(0),cusps,angles]);
    return {status,cusps:Array.from({length:12},(_,i)=>m.getValue(cusps+(i+1)*8,'double')),ascendant:m.getValue(angles,'double'),midheaven:m.getValue(angles+8,'double'),armc:m.getValue(angles+16,'double')};
  }
  // A body seen from a place on Earth: right ascension, declination, distance (AU), and geometric altitude and azimuth without refraction.
  function topocentric(jd:number,body:number,latitude:number,longitude:number,altitude=0){
    m.ccall('swe_set_topo',null,['number','number','number'],[longitude,latitude,altitude]);
    const [ra,dec,distance]=calc(jd,body,258|2048|32768),geopos=scratch+488,horizontal=geopos+24;
    [longitude,latitude,altitude].forEach((v,i)=>m.setValue(geopos+i*8,v,'double'));
    m.ccall('swe_azalt',null,Array(7).fill('number'),[jd,1,geopos,0,15,scratch,horizontal]);
    return {ra,dec,distance,azimuth:(m.getValue(horizontal,'double')+180)%360,altitude:m.getValue(horizontal+8,'double')};
  }
  function sky(at:Date=new Date()){
    const jd=julianDay(at);
    const planets={} as Record<typeof names[number],PlanetPosition>;
    const out=m._malloc(48),error=m._malloc(256);
    try{
      for(let i=0;i<names.length;i++){
        const flags=m.ccall('swe_calc_ut','number',Array(5).fill('number'),[jd,i,258,out,error]);
        if(flags<0)throw new Error(m.UTF8ToString(error));
        if((flags&7)!==2)throw new Error('Swiss Ephemeris data unavailable; fallback calculations are disabled');
        const longitude=m.getValue(out,'double'),speed=m.getValue(out+24,'double');
        planets[names[i]]={sign:signs[Math.floor(longitude/30)],position:longitude%30,abs_position:longitude,retrograde:speed<0};
      }
    }finally{m._free(out);m._free(error);}
    return {calculated_at:at.toISOString(),planets,source:'Swiss Ephemeris',engine:{version,ephemeris:'Swiss',data:'DE441',zodiac:'Tropical',perspective:'Apparent Geocentric',source_commit:'6c9897279736b76e81f0b0039d05283a9ba59dc5',fallback_allowed:false}};
  }
  function horizon(at:Date,location:{latitude:number;longitude:number;altitude?:number}){
    const {latitude,longitude,altitude=0}=location;
    if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||!Number.isFinite(altitude)||altitude< -500||altitude>10000)throw new RangeError('Invalid location.');
    const jd=julianDay(at),geopos=m._malloc(24),equatorial=m._malloc(48),horizontal=m._malloc(24),error=m._malloc(256);
    // All mutable Swiss settings and calculations run synchronously without an await.
    // Topocentric flags apply only here; the global sky remains geocentric.
    const result={} as Record<string,{azimuth:number;altitude:number;above_horizon:boolean}>;
    try{
      m.ccall('swe_set_topo',null,['number','number','number'],[longitude,latitude,altitude]);
      [longitude,latitude,altitude].forEach((v,i)=>m.setValue(geopos+i*8,v,'double'));
      for(let i=0;i<names.length;i++){
        const flags=m.ccall('swe_calc_ut','number',Array(5).fill('number'),[jd,i,258|2048|32768,equatorial,error]);
        if(flags<0)throw new Error(m.UTF8ToString(error));
        if((flags&7)!==2)throw new Error('Swiss Ephemeris data unavailable; fallback calculations are disabled');
        m.ccall('swe_azalt',null,Array(7).fill('number'),[jd,1,geopos,0,15,equatorial,horizontal]);
        const azimuth=(m.getValue(horizontal,'double')+180)%360,alt=m.getValue(horizontal+8,'double');
        result[names[i]]={azimuth,altitude:alt,above_horizon:alt>=0};
      }
    }finally{for(const p of [geopos,equatorial,horizontal,error])m._free(p);}
    const cusps=m._malloc(13*8),angles=m._malloc(10*8);let houses=null;
    try{
      const status=m.ccall('swe_houses_ex','number',Array(7).fill('number'),[jd,0,latitude,longitude,'P'.charCodeAt(0),cusps,angles]);
      if(status===0)houses={system:'Placidus',cusps:Array.from({length:12},(_,i)=>m.getValue(cusps+(i+1)*8,'double')),ascendant:m.getValue(angles,'double'),midheaven:m.getValue(angles+8,'double')};
    }finally{m._free(cusps);m._free(angles);}
    return {calculated_at:at.toISOString(),planets:result,houses,house_notice:houses?null:'Placidus houses are unavailable at this latitude.',projection:'North up, east right; geometric altitude without refraction or terrain'};
  }
  // Birth charts and transits. Same ephemeris as the live sky; checked against Thoth CLI output for a known chart.
  const SIGN_NAMES=['Aries','Taurus','Gemini','Cancer','Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'];
  const MAJOR=[['conjunction',0],['sextile',60],['square',90],['trine',120],['opposition',180]] as const;
  const place=(longitude:number)=>{const l=((longitude%360)+360)%360,minutes=Math.floor((l%30)*60+1e-9);return {sign:SIGN_NAMES[Math.floor(l/30)],degree:Math.floor(minutes/60),minute:minutes%60,abs_position:l};};
  const gap=(a:number,b:number)=>{const d=Math.abs(a-b)%360;return Math.min(d,360-d);};
  function placidus(jd:number,latitude:number,longitude:number){
    const cusps=m._malloc(13*8),angles=m._malloc(10*8);
    try{
      if(m.ccall('swe_houses_ex','number',Array(7).fill('number'),[jd,0,latitude,longitude,'P'.charCodeAt(0),cusps,angles])!==0)return null;
      return {cusps:Array.from({length:12},(_,i)=>m.getValue(cusps+(i+1)*8,'double')),ascendant:m.getValue(angles,'double'),midheaven:m.getValue(angles+8,'double')};
    }finally{m._free(cusps);m._free(angles);}
  }
  function trueNode(jd:number){
    const out=m._malloc(48),error=m._malloc(256);
    try{if(m.ccall('swe_calc_ut','number',Array(5).fill('number'),[jd,11,258,out,error])<0)throw new Error(m.UTF8ToString(error));return m.getValue(out,'double');}finally{m._free(out);m._free(error);}
  }
  function natal(at:Date,location:{latitude:number;longitude:number}){
    const {latitude,longitude}=location;
    if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180)throw new RangeError('Invalid birthplace.');
    const jd=julianDay(at),positions=sky(at).planets,houses=placidus(jd,latitude,longitude);
    const houseOf=(l:number)=>{if(!houses)return null;for(let i=0;i<12;i++){const start=houses.cusps[i],span=(houses.cusps[(i+1)%12]-start+360)%360;if((l-start+360)%360<span)return i+1;}return null;};
    const points:Record<string,any>={};
    for(const name of names)points[name]={...place(positions[name].abs_position),house:houseOf(positions[name].abs_position),retrograde:positions[name].retrograde};
    const node=trueNode(jd);points.north_node={...place(node),house:houseOf(node),retrograde:true};
    if(houses){points.ascendant={...place(houses.ascendant),house:1,retrograde:false};points.midheaven={...place(houses.midheaven),house:10,retrograde:false};}
    const keys=Object.keys(points),aspects=[];
    for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++){
      if(keys[i]==='ascendant'&&keys[j]==='midheaven')continue;
      const separation=gap(points[keys[i]].abs_position,points[keys[j]].abs_position),found=MAJOR.find(([,angle])=>Math.abs(separation-angle)<=8);
      if(found)aspects.push({first:keys[i],second:keys[j],aspect:found[0],orb:Math.round(Math.abs(separation-found[1])*100)/100});
    }
    aspects.sort((a,b)=>a.orb-b.orb);
    return {birth_utc:at.toISOString(),points,houses:houses?{system:'Placidus',cusps:houses.cusps.map(place)}:null,house_notice:houses?null:'Placidus houses are unavailable at this latitude.',aspects,zodiac:'Tropical',source:'Swiss Ephemeris'};
  }
  function transits(at:Date,location:{latitude:number;longitude:number},now:Date=new Date(),orb=3){
    const chart=natal(at,location),current=sky(now).planets,later=sky(new Date(now.getTime()+6*3600000)).planets,found=[];
    for(const moving of names)for(const fixed of Object.keys(chart.points)){
      const separation=gap(current[moving].abs_position,chart.points[fixed].abs_position),match=MAJOR.find(([,angle])=>Math.abs(separation-angle)<=orb);
      if(!match)continue;
      const distance=Math.abs(separation-match[1]),next=Math.abs(gap(later[moving].abs_position,chart.points[fixed].abs_position)-match[1]);
      found.push({transiting:moving,natal:fixed,aspect:match[0],orb:Math.round(distance*100)/100,applying:next<distance});
    }
    found.sort((a,b)=>a.orb-b.orb);
    const sky_now:Record<string,any>={};for(const name of names)sky_now[name]={...place(current[name].abs_position),retrograde:current[name].retrograde};
    return {calculated_at:now.toISOString(),orb_limit:orb,sky_now,natal:chart.points,transits:found,source:'Swiss Ephemeris'};
  }
  return {sky,horizon,natal,transits,version,calc,houses,topocentric,asteroids};
}

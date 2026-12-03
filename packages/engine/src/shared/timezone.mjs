import history from './tz-history.json' with {type:'json'};
// Before 1970 the runtime's own tz data is not trusted: it merges zones that agree since 1970, so Oslo in 1960 would run on Berlin's clock.
// The table holds each zone's own history from the IANA `backzone` file (scripts/build-tz-history.py). Times are seconds.
const SEVENTY=Date.UTC(1970,0,1);
function earlyUtc(names,wall,longitude){
  const id=names.find(name=>typeof name==='string'&&Object.hasOwn(history.zones,name));if(id===undefined)return null;
  // A table is the first offset, then (start, offset) pairs. Walk it for the stretch in which the local clock read `wall`.
  const t=history.tables[history.zones[id]],local=wall/1000;
  for(let k=0;;k++){
    const utc=local-t[2*k],end=2*k+1<t.length?t[2*k+1]:Infinity;if(utc>=end)continue;
    // A table's first stretch is local mean time, but only that of the zone's reference city (Berlin for all of Germany).
    // A birthplace elsewhere ran on its own: four minutes of clock for each degree of longitude. Ulm in 1879 was 13.5 minutes
    // behind Berlin, which moves an Ascendant about 3 degrees. Given the longitude, use the place's own local mean time.
    if(k===0&&t.length>1&&longitude!==undefined)return local-Math.round(longitude*240);
    // A time the clocks skipped over is read as if they had not yet changed. A time that came twice is the first of the two.
    return k&&utc<t[2*k-1]?local-t[2*k-2]:utc;
  }
}
export function resolveTimeZone(value){
  if(value===undefined||value===null||value==='')return null;
  if(typeof value!=='string'||value.length>100)throw new RangeError('Invalid timezone');
  return new Intl.DateTimeFormat('en-US',{timeZone:value}).resolvedOptions().timeZone;
}
export function localTime(date,timeZone){
  return new Intl.DateTimeFormat('en-US',{timeZone,year:'numeric',month:'long',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(date);
}
// A clock time in a named timezone, as a UTC instant. Uses the timezone's own history, so daylight time in 1991 is right,
// and before 1970 each country's own clock rather than the merged one. Pass the birthplace's longitude (degrees, east positive)
// as well and a date before the zone had standard time is read on the place's own local mean time.
export function zonedTimeToUtc(date,time,timeZone,longitude){
  const d=/^(\d{4})-(\d{2})-(\d{2})$/.exec(date||''),t=/^(\d{1,2}):(\d{2})$/.exec(time||'');
  if(!d||!t||+d[2]<1||+d[2]>12||+d[3]<1||+d[3]>31||+t[1]>23||+t[2]>59)throw new RangeError('Give the birth date as YYYY-MM-DD and the time as HH:MM on a 24-hour clock.');
  const zone=resolveTimeZone(timeZone);if(!zone)throw new RangeError('Give the birthplace timezone, such as America/New_York.');
  if(longitude!==undefined&&!(typeof longitude==='number'&&longitude>=-180&&longitude<=180))throw new RangeError('Give the longitude in degrees, from -180 to 180.');
  const wall=Date.UTC(+d[1],+d[2]-1,+d[3],+t[1],+t[2]);
  if(new Date(wall).getUTCDate()!==+d[3])throw new RangeError('That date does not exist.');
  if(wall<SEVENTY){const early=earlyUtc([timeZone,zone],wall,longitude);if(early!==null)return new Date(early*1000);}
  const format=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
  const offset=at=>{const p=Object.fromEntries(format.formatToParts(new Date(at)).map(x=>[x.type,+x.value]));return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-at;};
  let utc=wall-offset(wall);utc=wall-offset(utc);
  return new Date(utc);
}
// The zone's offset from UTC in seconds at an instant, from the same sources as zonedTimeToUtc.
export function zoneOffset(at,timeZone){
  const zone=resolveTimeZone(timeZone);if(!zone)throw new RangeError('Give a timezone, such as America/New_York.');
  const ms=+at;if(!Number.isFinite(ms))throw new RangeError('Invalid date.');
  if(ms<SEVENTY){
    const id=[timeZone,zone].find(name=>Object.hasOwn(history.zones,name));
    if(id!==undefined){const t=history.tables[history.zones[id]];let offset=t[0];for(let k=1;k<t.length&&ms/1000>=t[k];k+=2)offset=t[k+1];return offset;}
  }
  const format=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
  const p=Object.fromEntries(format.formatToParts(new Date(ms)).map(x=>[x.type,+x.value])),whole=Math.floor(ms/1000)*1000;
  return (Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second)-whole)/1000;
}
// The clock reading in a zone at an instant, with an ISO string that carries the offset (2026-06-15T07:23:26-04:00).
// `fixed` (seconds east of UTC) replaces the zone's offset: a birthplace's own local mean time before standard time.
export function utcToZoned(at,timeZone,fixed){
  const offset=fixed??zoneOffset(at,timeZone),w=new Date(Math.floor(+at/1000)*1000+offset*1000),two=n=>String(n).padStart(2,'0');
  const a=Math.abs(offset),tail=(offset<0?'-':'+')+two(Math.floor(a/3600))+':'+two(Math.floor(a/60)%60)+(a%60?':'+two(a%60):'');
  const date=`${w.getUTCFullYear()}-${two(w.getUTCMonth()+1)}-${two(w.getUTCDate())}`,time=`${two(w.getUTCHours())}:${two(w.getUTCMinutes())}`;
  return {year:w.getUTCFullYear(),month:w.getUTCMonth()+1,day:w.getUTCDate(),hour:w.getUTCHours(),minute:w.getUTCMinutes(),second:w.getUTCSeconds(),weekday:w.getUTCDay(),offset,date,time,iso:`${date}T${time}:${two(w.getUTCSeconds())}${tail}`};
}

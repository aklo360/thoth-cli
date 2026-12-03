// Time searches over swe_calc_ut: returns, lunar phases, sunrise and sunset, eclipses.
// The WebAssembly build exports only positions and houses, so the search loops of the official Swiss Ephemeris
// (sweph.c and swecl.c, AGPL-3.0, Astrodienst) are ported here; each function names the C function it follows.
// All times are Julian days in Universal Time.
import type {createAstrology} from './astrology.ts';
import {norm,arc} from './subject.ts';
type Swiss=Pick<Awaited<ReturnType<typeof createAstrology>>,'calc'|'houses'|'topocentric'>;

const RAD=Math.PI/180,AUNIT=1.495978707e11,DSUN=1392000000/AUNIT,DMOON=3476300/AUNIT,DEARTH=6378140*2/AUNIT,RSUN=DSUN/2,RMOON=DMOON/2,REARTH=DEARTH/2,FLATTENING=1/298.25642;
export const ECLIPSE={CENTRAL:1,NONCENTRAL:2,TOTAL:4,ANNULAR:8,PARTIAL:16,ANNULAR_TOTAL:32,PENUMBRAL:64};
type V=[number,number,number];
const polcart=([l,b,r]:number[]):V=>[r*Math.cos(b)*Math.cos(l),r*Math.cos(b)*Math.sin(l),r*Math.sin(b)];
const cartpol=([x,y,z]:number[]):V=>{const r=Math.hypot(x,y,z);return [Math.atan2(y,x),Math.asin(z/r),r];};
const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],size=(a:number[])=>Math.hypot(a[0],a[1],a[2]);
const angle=(a:number[],b:number[])=>Math.acos(Math.max(-1,Math.min(1,dot(a,b)/size(a)/size(b))))/RAD;
// find_maximum and find_zero: the vertex and the roots of the parabola through three evenly spaced samples.
const vertex=(y0:number,y1:number,y2:number,dx:number)=>{const b=(y2-y0)/2,a=(y2+y0)/2-y1;return (-b/2/a-1)*dx;};
const roots=(y0:number,y1:number,y2:number,dx:number)=>{const b=(y2-y0)/2,a=(y2+y0)/2-y1,d=Math.sqrt(b*b-4*a*y1);return [((-b+d)/2/a-1)*dx,((-b-d)/2/a-1)*dx];};

export function createEvents(swe:Swiss){
  // swe_solcross_ut and swe_mooncross_ut: the next time the Sun (0) or Moon (1) reaches a longitude, to a thousandth of an arcsecond.
  function crossing(body:0|1,longitude:number,jd:number){
    let t=jd+norm(longitude-swe.calc(jd,body)[0])/(body?360/27.32:360/365.24);
    for(let i=0;i<50;i++){const x=swe.calc(t,body),gap=arc(longitude,x[0]);t+=gap/x[3];if(Math.abs(gap)<1/3600000)break;}
    return t;
  }
  // The nearest time before or after `jd` when the Moon leads the Sun by `lead` degrees (0 new, 90 first quarter, 180 full, 270 last quarter).
  // Kerykeion (moon_phase_details.utils.compute_lunar_phase_jd) bisects a 30-day window and can skip a phase that falls
  // within about six hours of `jd`; this search steps on the true relative speed and does not.
  function phase(jd:number,lead:number,forward=true){
    const state=(t:number)=>{const s=swe.calc(t,0),m=swe.calc(t,1);return [norm(m[0]-s[0]),m[3]-s[3]];};
    let t=jd+(forward?1:-1)*norm((forward?1:-1)*(lead-state(jd)[0]))/(360/29.530588853);
    for(let i=0;i<50;i++){const[now,speed]=state(t),gap=arc(lead,now);t+=gap/speed;if(Math.abs(gap)<1e-7)break;}
    return t;
  }
  // Sunrise and sunset of the upper limb with standard refraction (1013.25 hPa, 15 °C), as swe_rise_trans gives by default:
  // the first rising and the first setting after `jd`, or null where the Sun does neither within 25 hours.
  // The crossing is bracketed on a ten-minute grid and bisected, which also holds at polar latitudes.
  function sunRiseSet(jd:number,latitude:number,longitude:number){
    // calc_astronomical_refr at the horizon (Sinclair), scaled for pressure and temperature.
    const refraction=(1013.25-80)/930/(1+0.00008*(34.46+39)*(15-10))*34.46/60;
    const height=(t:number)=>{const sun=swe.topocentric(t,0,latitude,longitude);return sun.altitude+Math.asin(RSUN/sun.distance)/RAD+refraction;};
    const root=(a:number,b:number)=>{const rising=height(a)<0;for(let i=0;i<24;i++){const mid=(a+b)/2;if((height(mid)<0)===rising)a=mid;else b=mid;}return (a+b)/2;};
    let rise:number|null=null,set:number|null=null,before=height(jd);
    for(let k=1;k<=150&&(rise===null||set===null);k++){
      const t=jd+k/144,now=height(t);
      if(before<0&&now>=0&&rise===null)rise=root(t-1/144,t);
      if(before>=0&&now<0&&set===null)set=root(t-1/144,t);
      before=now;
    }
    return {rise,set};
  }
  const ecliptic=(t:number,body:number)=>{const[l,b,r]=swe.calc(t,body);return polcart([l*RAD,b*RAD,r]);};
  const equatorial=(t:number,body:number):V=>{const[l,b,r]=swe.calc(t,body,258|2048);return [l*RAD,b*RAD,r];};
  // Meeus's mean lunation `k` (whole numbers are new moons, halves full moons): can it carry an eclipse, and about when?
  // The same first guess swe_sol_eclipse_when_glob and swe_lun_eclipse_when start from.
  function lunation(k:number){
    const T=k/1236.85,T2=T*T,T3=T2*T,T4=T3*T;
    let F=norm(160.7108+390.67050274*k-0.0016341*T2-0.00000227*T3+0.000000011*T4);if(F>180)F-=180;
    const M=norm(2.5534+29.10535669*k-0.0000218*T2-0.00000011*T3)*RAD,Mm=norm(201.5643+385.81693528*k+0.1017438*T2+0.00001239*T3+0.000000058*T4)*RAD,E=1-0.002516*T-0.0000074*T2;
    return {possible:!(F>21&&F<159),jd:2451550.09765+29.530588853*k+0.0001337*T2-0.000000150*T3+0.00000000073*T4-0.4075*Math.sin(Mm)+0.1721*E*Math.sin(M)};
  }
  // Narrow in on the time when `gap` (degrees) is smallest, with parabolas through three samples and a shrinking step.
  function minimum(gap:(t:number)=>number,jd:number,step:number,floor:number){
    for(let dt=step;dt>floor;dt/=4)jd+=vertex(gap(jd-dt),gap(jd),gap(jd+dt),dt)+dt;
    return jd;
  }
  // eclipse_where: the Moon's shadow against the Earth. Lengths in `core` are kilometres:
  // [0] umbra diameter where the eclipse is greatest, [2] distance of the shadow axis from the Earth's centre,
  // [3] umbra and [4] penumbra diameter on the fundamental plane, [5] and [6] cosines of the two cone angles.
  function solarWhere(jd:number){
    const lm=equatorial(jd,1),ls=equatorial(jd,0),rmt=polcart(lm),rst=polcart(ls),de=6378140/AUNIT,sidereal=swe.houses(jd,0,0).armc*RAD;
    let squash=1-FLATTENING,none=false;
    for(let pass=0;;pass++){
      // The Earth's flattening is applied to the z coordinate of the Sun and Moon instead of to the Earth.
      const rm=polcart(lm),rs=polcart(ls);rm[2]/=squash;rs[2]/=squash;
      const dm=size(rm),e:V=[rm[0]-rs[0],rm[1]-rs[1],rm[2]-rs[2]],dsm=size(e),dsmt=Math.hypot(rmt[0]-rst[0],rmt[1]-rst[1],rmt[2]-rst[2]);
      for(let i=0;i<3;i++)e[i]/=dsm;
      const cosf1=Math.sqrt(1-((RSUN-RMOON)/dsm)**2),cosf2=Math.sqrt(1-((RSUN+RMOON)/dsm)**2),s0=-dot(rm,e),r0=Math.sqrt(dm*dm-s0*s0);
      const d0=(s0/dsm*(DSUN-DMOON)-DMOON)/cosf1,D0=(s0/dsm*(DSUN+DMOON)+DMOON)/cosf2;
      let flags=0;
      if(de*cosf1>=r0)flags=ECLIPSE.CENTRAL;else if(r0<=de*cosf1+Math.abs(d0)/2)flags=ECLIPSE.NONCENTRAL;else if(r0<=de*cosf2+D0/2)flags=ECLIPSE.PARTIAL|ECLIPSE.NONCENTRAL;else none=true;
      const reach=s0*s0+de*de-dm*dm,s=s0-(reach>0?Math.sqrt(reach):0),xs:V=[rm[0]+s*e[0],rm[1]+s*e[1],rm[2]+s*e[2]],spot=cartpol([xs[0],xs[1],xs[2]*squash]);
      if(pass===0){const c=Math.cos(spot[1]),sn=Math.sin(spot[1]);squash=(1-FLATTENING)**2/Math.sqrt(c*c+(1-FLATTENING)**2*sn*sn);continue;}
      const ground=polcart(spot),away=Math.hypot(rmt[0]-ground[0],rmt[1]-ground[1],rmt[2]-ground[2]),where=cartpol(xs),km=AUNIT/1000;
      const umbra=(away/dsmt*(DSUN-DMOON)-DMOON)*cosf1*km;
      if(!(flags&ECLIPSE.PARTIAL)&&!none)flags|=umbra>0?ECLIPSE.ANNULAR:ECLIPSE.TOTAL;
      const east=norm((where[0]-sidereal)/RAD);
      return {flags,longitude:east>180?east-360:east,latitude:where[1]/RAD,core:[umbra,0,r0*km,d0*km,D0*km,cosf1,cosf2]};
    }
  }
  // eclipse_how, reduced to its verdict: is any of the Sun covered as seen from this place?
  function solarSeenFrom(jd:number,latitude:number,longitude:number){
    const sun=swe.topocentric(jd,0,latitude,longitude),moon=swe.topocentric(jd,1,latitude,longitude);
    const apart=angle(polcart([sun.ra*RAD,sun.dec*RAD,1]),polcart([moon.ra*RAD,moon.dec*RAD,1]));
    return apart<(Math.asin(RSUN/sun.distance)+Math.asin(RMOON/moon.distance))/RAD;
  }
  // swe_sol_eclipse_when_glob: the next solar eclipse anywhere on Earth after `start`. `jd` is the time of greatest eclipse.
  function nextSolarEclipse(start:number){
    const edges=(t:number)=>{const s=ecliptic(t,0),m=ecliptic(t,1);return angle(s,m)-(Math.asin(RMOON/size(m))+Math.asin(RSUN/size(s)))/RAD;};
    for(let k=Math.trunc((start-2451545)/365.2425*12.3685)-1;;k++){
      const guess=lunation(k);if(!guess.possible)continue;
      const jd=minimum(edges,guess.jd,1,0.0001);
      let{flags,longitude,latitude}=solarWhere(jd);
      if(!solarSeenFrom(jd,latitude,longitude)||jd<=start+0.0001)continue;
      // Can happen with an extremely small partial eclipse.
      if(flags===0)flags=ECLIPSE.PARTIAL|ECLIPSE.NONCENTRAL;
      if(flags&ECLIPSE.TOTAL){
        // A total eclipse whose umbra changes sign between the start, the peak and the end of totality is annular-total (hybrid).
        const de=6378.14,touch=(t:number)=>{const c=solarWhere(t).core;return Math.abs(c[3])/2+de/c[6]-c[2];},two=2/24;
        const ends=roots(touch(jd-two),touch(jd),touch(jd+two),two).map(d=>{
          let t=jd+d+two;
          for(let m=0,dt=10/1440/3;m<3;m++,dt/=3){const a=touch(t-dt),b=touch(t);t-=b/((b-a)/dt);}
          return t;
        });
        const peak=solarWhere(jd).core[0];
        if(ends.every(Number.isFinite)&&ends.some(t=>peak*solarWhere(t).core[0]<0))flags=(flags|ECLIPSE.ANNULAR_TOTAL)&~ECLIPSE.TOTAL;
      }
      const type=flags&ECLIPSE.TOTAL?'Total':flags&ECLIPSE.ANNULAR_TOTAL?'Hybrid':flags&ECLIPSE.ANNULAR?'Annular':'Partial';
      return {jd,flags,type:type+' Solar Eclipse'};
    }
  }
  // lun_eclipse_how: the Moon against the Earth's umbra and penumbra, seen from the Moon.
  function lunarHow(jd:number){
    const rm=ecliptic(jd,1),rs=ecliptic(jd,0),dm=size(rm),sun:V=[rs[0]-rm[0],rs[1]-rm[1],rs[2]-rm[2]],earth:V=[-rm[0],-rm[1],-rm[2]];
    const e:V=[earth[0]-sun[0],earth[1]-sun[1],earth[2]-sun[2]],dsm=size(e);for(let i=0;i<3;i++)e[i]/=dsm;
    const cosf1=Math.sqrt(1-((RSUN-REARTH)/dsm)**2),cosf2=Math.sqrt(1-((RSUN+REARTH)/dsm)**2),s0=-dot(earth,e),r0=Math.sqrt(dm*dm-s0*s0);
    // One fiftieth is added for the Earth's atmosphere; the last factors bring the result in line with NASA's lists.
    const d0=Math.abs(s0/dsm*(DSUN-DEARTH)-DEARTH)*(1+1/50)/cosf1/cosf1*0.99405,D0=(s0/dsm*(DSUN+DEARTH)+DEARTH)*(1+1/50)/cosf2/cosf2*0.98813;
    return d0/2>=r0+RMOON/cosf1?ECLIPSE.TOTAL:d0/2>=r0-RMOON/cosf1?ECLIPSE.PARTIAL:D0/2>=r0-RMOON/cosf2?ECLIPSE.PENUMBRAL:0;
  }
  // swe_lun_eclipse_when: the next lunar eclipse after `start`. `jd` is the time of greatest eclipse.
  function nextLunarEclipse(start:number){
    const edges=(t:number)=>{const m=ecliptic(t,1),s=ecliptic(t,0),sun=[s[0]-m[0],s[1]-m[1],s[2]-m[2]],earth=[-m[0],-m[1],-m[2]];return angle(sun,earth)-(Math.asin(REARTH/size(earth))+Math.asin(RSUN/size(sun)))/RAD;};
    for(let k=Math.trunc((start-2451545)/365.2425*12.3685)-1;;k++){
      const guess=lunation(k+0.5);if(!guess.possible)continue;
      const jd=minimum(edges,guess.jd,0.1,0.001),flags=lunarHow(jd);
      if(!flags||jd<=start+0.0001)continue;
      return {jd,flags,type:(flags&ECLIPSE.TOTAL?'Total':flags&ECLIPSE.PARTIAL?'Partial':'Penumbral')+' Lunar Eclipse'};
    }
  }
  return {crossing,phase,sunRiseSet,nextSolarEclipse,nextLunarEclipse};
}

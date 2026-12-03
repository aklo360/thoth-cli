// Thoth API: stateless calculations over thoth-engine. No accounts, no storage, no AI.
// Every thoth CLI command has a route here; README.md lists them. The public route is rate-limited.
// Seven chart routes can draw the chart: `svg: true` adds it to the JSON, and `Accept: image/svg+xml` returns the image alone.
import wasm from '../../engine/src/vendor/swisseph.wasm';
import planetsData from '../../engine/vendor/swisseph/ephe/sepl_18.se1';
import moonData from '../../engine/vendor/swisseph/ephe/semo_18.se1';
import asteroidData from '../../engine/vendor/swisseph/ephe/seas_18.se1';
import {createAstrology} from '../../engine/src/astrology.ts';
import {createCommands} from '../../engine/src/commands.ts';
import {drawTarot,tarotCard,tarotDeckList,tarotSpreads} from '../../engine/src/tarot.ts';
import {calculateNumerology,calculatePersonalCycle} from '../../engine/src/numerology.ts';
import {calculateGematria,compareGematria,lookupGematria} from '../../engine/src/gematria.ts';
import {thothCorrespondence} from '../../engine/src/thoth.ts';
import {thothKey} from '../../engine/src/key.ts';
import {tarotStudy} from '../../engine/src/tarot-study.ts';

type Env={LIMITER?:{limit(o:{key:string}):Promise<{success:boolean}>}};
let engine:ReturnType<typeof createAstrology>|undefined;
const astro=()=>engine??=createAstrology(wasm,{'sepl_18.se1':planetsData,'semo_18.se1':moonData,'seas_18.se1':asteroidData}).catch(e=>{engine=undefined;throw e;});
let commands:ReturnType<typeof createCommands>|undefined;
const cmd=async()=>commands??=createCommands(await astro());
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
// The image is text we built and escaped. The extra headers also stop a browser that opens it from running or loading anything.
const image=(svg:string)=>new Response(svg,{headers:{...headers,'Content-Type':'image/svg+xml; charset=utf-8','Content-Security-Policy':"default-src 'none'",'X-Content-Type-Options':'nosniff'}});
const when=(value:unknown)=>{if(value==null)return new Date();const at=new Date(String(value));if(!Number.isFinite(at.getTime()))throw new RangeError('Invalid date.');return at;};
const place=(b:any)=>({latitude:Number(b.latitude),longitude:Number(b.longitude),altitude:b.altitude==null?undefined:Number(b.altitude)});
const text=(value:unknown,max=200)=>{const s=String(value??'').trim();if(!s||s.length>max)throw new RangeError(`Text must be 1 to ${max} characters.`);return s;};
const whole=(value:unknown,label:string,min:number,max:number)=>{const n=typeof value==='number'?value:/^-?\d+$/.test(String(value??''))?Number(value):NaN;if(!Number.isInteger(n)||n<min||n>max)throw new RangeError(`${label} must be a whole number from ${min} to ${max}.`);return n;};
const isoDay=(value:unknown,label:string)=>{const s=String(value??''),at=/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00Z'):NaN;if(!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==s)throw new RangeError(`${label} must be a real date as YYYY-MM-DD.`);return s;};

export const routes:Record<string,(b:any)=>Promise<unknown>|unknown>={
  'GET /v1/health':async()=>({ok:true,engine:(await astro()).version}),
  'GET /v1/sky':async b=>(await astro()).sky(when(b.at)),
  'POST /v1/horizon':async b=>(await astro()).horizon(when(b.at),place(b)),
  'POST /v1/natal':async b=>(await astro()).natal(when(text(b.utc,40)),place(b)),
  'POST /v1/transits':async b=>(await astro()).transits(when(text(b.utc,40)),place(b),when(b.at)),
  // `study: true` adds each drawn card's full study.
  'POST /v1/tarot':b=>{const draw=drawTarot({spread:b.spread||'single',question:b.question?text(b.question,500):null,reversals:b.reversals!==false,count:b.count==null?undefined:whole(b.count,'count',1,78)});return b.study===true?{...draw,cards:draw.cards.map((c:any)=>({...c,study:tarotStudy(c.number,!!c.reversed)}))}:draw;},
  'POST /v1/numerology':b=>calculateNumerology({name:b.name?text(b.name):undefined,date:b.date?text(b.date,10):undefined}),
  'POST /v1/gematria':b=>b.compare?compareGematria(text(b.text),text(b.compare),b.system):calculateGematria(text(b.text),b.system),
  'GET /v1/thoth':b=>thothCorrespondence(text(b.card,80)),
  // One route per thoth CLI command. Fields are the CLI's flags with underscores; places are lat/lng with an IANA timezone or a UTC instant.
  'POST /v1/chart':async b=>(await cmd()).chart(b),
  'POST /v1/transit':async b=>(await cmd()).transit(b),
  'POST /v1/transit-scan':async b=>(await cmd()).transitScan(b),
  'POST /v1/solar-return':async b=>(await cmd()).solarReturn(b),
  'POST /v1/lunar-return':async b=>(await cmd()).lunarReturn(b),
  'POST /v1/synastry':async b=>(await cmd()).synastry(b),
  'POST /v1/composite':async b=>(await cmd()).composite(b),
  'POST /v1/score':async b=>(await cmd()).score(b),
  'POST /v1/progressions':async b=>(await cmd()).progressions(b),
  'POST /v1/solar-arc':async b=>(await cmd()).solarArc(b),
  'POST /v1/horary':async b=>(await cmd()).horary(b),
  'POST /v1/electional':async b=>(await cmd()).electional(b),
  'POST /v1/ephemeris':async b=>(await cmd()).ephemeris(b),
  'POST /v1/ephemeris-range':async b=>(await cmd()).ephemerisRange(b),
  'POST /v1/ephemeris-multi':async b=>(await cmd()).ephemerisMulti(b),
  'POST /v1/moon':async b=>(await cmd()).moon(b),
  // The card with its full study: the image symbol by symbol, its meanings, and its correspondences. `reversed=true` reads it reversed.
  'GET /v1/tarot/card':b=>{const card=tarotCard(text(b.card,80));return {...card,study:tarotStudy(card.number,b.reversed===true||b.reversed==='true'||b.reversed==='1')};},
  'GET /v1/tarot/deck':b=>tarotDeckList(b.filter),
  'GET /v1/tarot/spreads':()=>tarotSpreads(),
  'GET /v1/gematria/lookup':b=>lookupGematria(whole(b.number,'number',0,1000000),b.system?text(b.system,20):undefined,b.limit==null?undefined:whole(b.limit,'limit',1,100)),
  'POST /v1/numerology/year':b=>calculatePersonalCycle(isoDay(b.date,'date'),b.target_date==null?undefined:isoDay(b.target_date,'target_date')),
  'GET /v1/key':()=>thothKey(),
  'GET /v1/version':async()=>(await cmd()).version(),
};

export default {
  async fetch(request:Request,env:Env):Promise<Response>{
    if(request.method==='OPTIONS')return new Response(null,{headers});
    const url=new URL(request.url),route=routes[`${request.method} ${url.pathname}`];
    if(!route)return json({error:'Not found.'},404);
    if(env.LIMITER&&!(await env.LIMITER.limit({key:request.headers.get('CF-Connecting-IP')||'binding'})).success)return json({error:'Too many requests.'},429);
    try{
      const body=request.method==='GET'?Object.fromEntries(url.searchParams):await request.json().catch(()=>{throw new RangeError('Send a JSON body.');});
      if(!body||typeof body!=='object'||Array.isArray(body))throw new RangeError('Send a JSON object.');
      const picture=(request.headers.get('Accept')||'').toLowerCase().includes('image/svg+xml');
      if(picture)body.svg=true;
      const result:any=await route(body);
      if(!picture)return json(result);
      if(typeof result?.svg!=='string')throw new RangeError('This route has no SVG output.');
      return image(result.svg);
    }catch(e:any){
      // A request the caller can fix is a RangeError: 400 with its message. Anything else is ours: 500, no detail.
      const bad=e instanceof RangeError||e?.name==='RangeError';
      return json({error:bad?e.message:'Calculation failed.'},bad?400:500);
    }
  }
};

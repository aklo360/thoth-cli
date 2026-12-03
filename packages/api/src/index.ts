// Thoth API: stateless calculations over thoth-engine. No accounts, no storage, no AI.
// Ask Sophy reaches it through a Cloudflare service binding; the public route is rate-limited.
import wasm from '../../engine/src/vendor/swisseph.wasm';
import planetsData from '../../engine/vendor/swisseph/ephe/sepl_18.se1';
import moonData from '../../engine/vendor/swisseph/ephe/semo_18.se1';
import {createAstrology} from '../../engine/src/astrology.ts';
import {drawTarot} from '../../engine/src/tarot.ts';
import {calculateNumerology} from '../../engine/src/numerology.ts';
import {calculateGematria} from '../../engine/src/gematria.ts';
import {thothCorrespondence} from '../../engine/src/thoth.ts';

type Env={LIMITER?:{limit(o:{key:string}):Promise<{success:boolean}>}};
let engine:ReturnType<typeof createAstrology>|undefined;
const astro=()=>engine??=createAstrology(wasm,{'sepl_18.se1':planetsData,'semo_18.se1':moonData}).catch(e=>{engine=undefined;throw e;});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
const when=(value:unknown)=>{if(value==null)return new Date();const at=new Date(String(value));if(!Number.isFinite(at.getTime()))throw new RangeError('Invalid date.');return at;};
const place=(b:any)=>({latitude:Number(b.latitude),longitude:Number(b.longitude),altitude:b.altitude==null?undefined:Number(b.altitude)});
const text=(value:unknown,max=200)=>{const s=String(value??'').trim();if(!s||s.length>max)throw new RangeError(`Text must be 1 to ${max} characters.`);return s;};

export const routes:Record<string,(b:any)=>Promise<unknown>|unknown>={
  'GET /v1/health':async()=>({ok:true,engine:(await astro()).version}),
  'GET /v1/sky':async b=>(await astro()).sky(when(b.at)),
  'POST /v1/horizon':async b=>(await astro()).horizon(when(b.at),place(b)),
  'POST /v1/natal':async b=>(await astro()).natal(when(text(b.utc,40)),place(b)),
  'POST /v1/transits':async b=>(await astro()).transits(when(text(b.utc,40)),place(b),when(b.at)),
  'POST /v1/tarot':b=>drawTarot({spread:b.spread||'single',question:b.question?text(b.question,500):null,reversals:b.reversals!==false}),
  'POST /v1/numerology':b=>calculateNumerology({name:b.name?text(b.name):undefined,date:b.date?text(b.date,10):undefined}),
  'POST /v1/gematria':b=>calculateGematria(text(b.text),b.system),
  'GET /v1/thoth':b=>thothCorrespondence(text(b.card,80)),
};

export default {
  async fetch(request:Request,env:Env):Promise<Response>{
    if(request.method==='OPTIONS')return new Response(null,{headers});
    const url=new URL(request.url),route=routes[`${request.method} ${url.pathname}`];
    if(!route)return json({error:'Not found.'},404);
    if(env.LIMITER&&!(await env.LIMITER.limit({key:request.headers.get('CF-Connecting-IP')||'binding'})).success)return json({error:'Too many requests.'},429);
    try{
      const body=request.method==='GET'?Object.fromEntries(url.searchParams):await request.json().catch(()=>{throw new RangeError('Send a JSON body.');});
      return json(await route(body));
    }catch(e:any){
      // A request the caller can fix is a RangeError: 400 with its message. Anything else is ours: 500, no detail.
      const bad=e instanceof RangeError||e?.name==='RangeError';
      return json({error:bad?e.message:'Calculation failed.'},bad?400:500);
    }
  }
};

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createAstrology} from '../src/astrology.ts';
import {drawTarot,tarotDeck} from '../src/tarot.ts';
import {calculateNameNumerology} from '../src/numerology.ts';
import {localTime,resolveTimeZone} from '../src/shared/timezone.mjs';

const wasm=await WebAssembly.compile(readFileSync('src/vendor/swisseph.wasm'));
const files=Object.fromEntries(['sepl_18.se1','semo_18.se1'].map(n=>[n,readFileSync('vendor/swisseph/ephe/'+n)]));
const engine=await createAstrology(wasm,files);

test('Official C and WebAssembly agree across 600 years, including station dates',()=>{
  const temp=mkdtempSync(join(tmpdir(),'sophy-reference-'));
  try{
    const sources=['sweph','swephlib','swedate','swejpl','swemmoon','swemplan','swehouse','swecl','swehel'];
    execFileSync(process.env.CC||'cc',['-O2','-Ivendor/swisseph','tests/reference.c',...sources.map(n=>'vendor/swisseph/'+n+'.c'),'-lm','-o',join(temp,'reference')]);
    const dates=['1800-01-01','1900-07-01','2000-01-01','2026-11-13','2026-11-14','2027-01-01','2099-12-31','2399-12-31'];
    for(const date of dates){const at=new Date(date+'T12:34:56.000Z'),jd=at.getTime()/86400000+2440587.5;
      const native=execFileSync(join(temp,'reference'),['vendor/swisseph/ephe',String(jd)],{encoding:'utf8'}).trim().split('\n').map(l=>l.split(' ').map(Number));
      const result=engine.sky(at);assert.equal(result.engine.ephemeris,'Swiss');assert.equal(result.engine.version,'2.10.03');
      Object.values(result.planets).forEach((p,i)=>{assert.ok(Math.abs(p.abs_position-native[i][0])<1e-8,`${date} planet ${i}`);assert.equal(p.retrograde,native[i][1]<0);});
    }
  }finally{rmSync(temp,{recursive:true,force:true});}
});

test('Published 2026 and 2027 tables match at their printed precision',()=>{
  // Independently transcribed January 1 rows. PDFs stay outside this repository.
  // The Sun is printed to seconds; the other planets are printed to minutes.
  const rows={2026:[[280,34,7],[66,43],[268,39],[279,12],[282,41],[111,21],[356,10],[57,57],[359,30],[302,43]],2027:[[280,19,13],[204,37],[279,54],[233,29],[159,52],[146,27],[8,20],[62,18],[1,43],[304,21]]};
  for(const[year,row]of Object.entries(rows))Object.values(engine.sky(new Date(`${year}-01-01T00:00:00Z`)).planets).forEach((p,i)=>{const[d,m,s=0]=row[i],expected=d+m/60+s/3600;assert.ok(Math.abs(p.abs_position-expected)<(i===0?.5/3600:.5/60),`${year} planet ${i}`);});
});

test('Missing data and dates outside the installed ephemeris fail explicitly',async()=>{
  await assert.rejects(createAstrology(wasm,{}),/missing/);
  assert.throws(()=>engine.sky(new Date('2500-01-01')),/1800/);
  const broken=await createAstrology(wasm,{'sepl_18.se1':new Uint8Array([1]),'semo_18.se1':new Uint8Array([1])});
  assert.throws(()=>broken.sky(new Date('2026-01-01')),/fallback|Ephemeris|ephemeris|file/i);
});

test('Tarot uses the original 78-card deck without replacement',()=>{
  assert.equal(tarotDeck.length,78);assert.equal(new Set(tarotDeck.map(c=>c.name)).size,78);
  const spreads=JSON.parse(readFileSync('src/tarot-data.json')).spreads;
  for(const[spread,def]of Object.entries(spreads)){const draw=drawTarot({spread});assert.equal(draw.cards.length,def.positions.length);assert.equal(new Set(draw.cards.map(c=>c.name)).size,draw.cards.length);assert.ok(draw.cards.every(c=>c.glyph&&typeof c.reversed==='boolean'));}
  assert.equal(calculateNameNumerology('Sophy').expression.reduced,11);
});
test('About one card in seven is drawn reversed',()=>{
  // Allow sampling variation around the one-in-seven reversal rate.
  let reversed=0;for(let i=0;i<6000;i++)if(drawTarot().cards[0].reversed)reversed++;
  const share=reversed/6000;assert.ok(Math.abs(share-1/7)<0.025,'reversed share '+share);
  assert.ok(drawTarot({reversals:false}).cards.every(c=>!c.reversed));
});

test('Visitor time respects seasonal offsets and invalid zones are rejected',()=>{
  assert.match(localTime(new Date('2026-07-01T12:00:00Z'),'America/New_York'),/8:00 AM EDT/);
  assert.match(localTime(new Date('2026-12-01T12:00:00Z'),'America/New_York'),/7:00 AM EST/);
  assert.equal(resolveTimeZone(),null);assert.throws(()=>resolveTimeZone('Not/A_Zone'));
});

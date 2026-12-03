// Chart images (src/svg.ts) and the `svg` field of the seven commands that draw one.
// Nothing here compares pixels: the tests read the SVG text and work out where things must be from the chart's own numbers.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createAstrology} from '../src/astrology.ts';
import {createCommands} from '../src/commands.ts';
import {chartSvg,spread,escapeXml,POINT_GLYPHS,SVG_WIDTH,SVG_HEIGHT,SVG_CENTRE} from '../src/svg.ts';

const wasm=await WebAssembly.compile(readFileSync('src/vendor/swisseph.wasm'));
const files=Object.fromEntries(['sepl_18.se1','semo_18.se1','seas_18.se1'].map(n=>[n,readFileSync('vendor/swisseph/ephe/'+n)]));
const cmd=createCommands(await createAstrology(wasm,files));
const BIRTH={date:'1990-06-15',time:'14:30',timezone:'America/New_York',lat:40.7128,lng:-74.006,name:'A'};
const A={natal_date:'1990-06-15',natal_time:'14:30',timezone:'America/New_York',lat:40.7128,lng:-74.006};
const PAIR={date1:'1990-06-15',time1:'14:30',timezone1:'America/New_York',lat1:40.7128,lng1:-74.006,name1:'A',date2:'1988-11-02',time2:'08:15',timezone2:'Europe/London',lat2:51.5074,lng2:-0.1278,name2:'B'};
// The seven commands that take --svg in the CLI: an input for each, and how many wheels it draws.
const DRAWN={chart:[BIRTH,1],transit:[{...A,transit_date:'2026-03-10',transit_time:'09:30'},2],solarReturn:[{...A,year:2026},1],lunarReturn:[{...A,from:'2026-03-01'},1],
  synastry:[PAIR,2],composite:[PAIR,1],progressions:[{...A,target_date:'2026-03-10'},1]};
const draw=name=>cmd[name]({...DRAWN[name][0],svg:true});
const[CX,CY]=SVG_CENTRE,SIGNS=Array.from({length:12},(_,i)=>String.fromCharCode(0x2648+i)+'\uFE0E'),RETROGRADE='℞';
// The Unicode character each point must be drawn with, written out here so that a glyph lost from the drawing is noticed.
const GLYPHS={sun:0x2609,moon:0x263D,mercury:0x263F,venus:0x2640,mars:0x2642,jupiter:0x2643,saturn:0x2644,uranus:0x2645,neptune:0x2646,pluto:0x2647,chiron:0x26B7,mean_lilith:0x26B8,true_north_lunar_node:0x260A,true_south_lunar_node:0x260B};
const glyph=name=>String.fromCharCode(GLYPHS[name],0xFE0E);
const CODES=['Ari','Tau','Gem','Can','Leo','Vir','Lib','Sco','Sag','Cap','Aqu','Pis'],longitude=spot=>CODES.indexOf(spot.sign)*30+spot.position;

// A small XML check: one root, every tag closed in order, attributes quoted and not repeated, no bare `&` or `<`, no forbidden character.
function wellFormed(xml){
  const tag=/<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/y,entity=/&(?!(?:amp|lt|gt|quot|#39);)/,stack=[];
  let i=0,roots=0;
  assert.ok(!/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(xml),'a character XML does not allow');
  while(i<xml.length){
    if(xml[i]==='<'){
      tag.lastIndex=i;const m=tag.exec(xml);assert.ok(m,`not a tag at ${i}: ${xml.slice(i,i+60)}`);
      const[,closing,name,attributes,empty]=m,pairs=[...attributes.matchAll(/\s([\w:-]+)="([^"]*)"/g)];
      for(const[,,value]of pairs)assert.ok(!entity.test(value),`bare & in an attribute of <${name}>`);
      assert.equal(new Set(pairs.map(a=>a[1])).size,pairs.length,`repeated attribute in <${name}>`);
      if(closing){assert.equal(attributes+empty,'');assert.equal(stack.pop(),name,`</${name}> closes the wrong tag`);}
      else{if(!stack.length)roots++;if(!empty)stack.push(name);}
      i=tag.lastIndex;
    }else{
      const next=xml.indexOf('<',i),text=xml.slice(i,next<0?xml.length:next);
      assert.ok(stack.length,'text outside the root');assert.ok(!entity.test(text),'bare & in text: '+text.slice(0,40));i+=text.length;
    }
  }
  assert.deepEqual(stack,[],'unclosed tags');assert.equal(roots,1,'one root element');
}
const count=(text,part)=>text.split(part).length-1;
// Where a longitude must be drawn: the Ascendant at nine o'clock, longitude growing counter-clockwise (y grows downward on screen).
const place=(radius,degrees,ascendant)=>{const t=(180+degrees-ascendant)*Math.PI/180;return [CX+radius*Math.cos(t),CY-radius*Math.sin(t)];};
const near=(got,want,label)=>assert.ok(Math.hypot(got[0]-want[0],got[1]-want[1])<0.02,`${label}: ${got} vs ${want.map(v=>v.toFixed(2))}`);
const starts=d=>[...d.matchAll(/M(-?[\d.]+) (-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
// The ticks of one ring of points: the first light-coloured path in its group. Each point's part of it starts on the point's true longitude.
const ticks=(svg,ring)=>{const from=svg.indexOf(`<g class="points ${ring}"`);assert.ok(from>=0,'no ring '+ring);return starts(/<path fill="none" stroke="#dfe5ea"[^>]* d="([^"]+)"/.exec(svg.slice(from))[1]);};
const angle=(svg,name)=>starts(new RegExp(`data-angle="${name}" d="([^"]+)"`).exec(svg)[1].replace(/L/g,'M'));
const absolute=table=>Object.values(table).map(p=>p.abs_position);

test('wellFormed, the checker these tests lean on, refuses broken XML',()=>{
  wellFormed('<a b="1"><c/>x &amp; y</a>');
  for(const broken of ['<a><b></a></b>','<a>','<a/><a/>','<a b=1/>','<a b="1" b="2"/>','<a>x & y</a>','<a b="<"/>','<a>\u0000</a>','x<a/>','<a><script>1<2</script></a>'])assert.throws(()=>wellFormed(broken),broken);
});
test('every drawing command returns a well-formed, self-contained SVG beside its usual output',()=>{
  for(const[name,[input,wheels]]of Object.entries(DRAWN)){
    const{svg,...rest}=draw(name),plain=cmd[name](input);
    assert.equal(typeof svg,'string',name);wellFormed(svg);
    assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_WIDTH} ${SVG_HEIGHT}"`),name+' viewBox');assert.ok(svg.endsWith('</svg>'));
    // No script, no style sheet, no embedded page, no link, no event handler and nothing loaded from outside.
    assert.ok(!/<script|<style|<foreignObject|<image|<use|<a[\s>]|href|url\(|javascript:|\son\w+=/i.test(svg),name+' is self-contained');
    assert.ok(svg.length<20000,`${name} is ${svg.length} bytes`);
    // The other fields are exactly what the command returns without `svg`.
    assert.deepEqual(rest,plain,name+' keeps its fields');assert.equal(plain.svg,undefined);
    assert.equal(count(svg,'class="points '),wheels,name+' wheels');
    for(const sign of SIGNS)assert.equal(count(svg,sign),1,name+' zodiac');
  }
});
test('a single wheel has one glyph for each point, each on its own longitude, with the Ascendant on the left',()=>{
  const got=draw('chart'),svg=got.svg,ascendant=longitude(got.houses['1']),names=Object.keys(got.planets);
  assert.equal(names.length,14);assert.equal(count(svg,'<text data-point='),14);
  // Each is the point's own character, followed by U+FE0E so that it is drawn as text and not as an emoji.
  assert.deepEqual(names.slice().sort(),Object.keys(GLYPHS).sort());
  for(const name of names)assert.equal(count(svg,`>${glyph(name)}</text>`),1,'one glyph for '+name);
  assert.deepEqual(Object.values(POINT_GLYPHS).sort(),Object.keys(GLYPHS).map(glyph).sort());
  // The Ascendant's line runs level through the centre's height, left of the centre, from the house ring to the zodiac.
  const line=angle(svg,'AC');
  for(const[x,y]of line){assert.ok(Math.abs(y-CY)<0.01,'Ascendant line is level: '+y);assert.ok(x<CX-150,'Ascendant line is on the left: '+x);}
  near(line[0],[CX-192,CY],'Ascendant line start');near(line[1],[CX-298,CY],'Ascendant line end');
  // The Midheaven is above the horizon and the IC below it, each where its longitude puts it.
  const mc=angle(svg,'MC')[0],ic=angle(svg,'IC')[0];
  assert.ok(mc[1]<CY&&ic[1]>CY);near(mc,place(192,longitude(got.houses['10']),ascendant),'Midheaven');near(ic,place(192,longitude(got.houses['4']),ascendant),'IC');
  // Every point's tick starts on the zodiac's inner edge at its own longitude. Positions in the output are rounded to 0.0001°.
  const at=ticks(svg,'inner');assert.equal(at.length,14);
  names.forEach((name,i)=>near(at[i],place(298,got.planets[name].abs_position,ascendant),name));
  // Signs run counter-clockwise: the middle of the sign after the rising sign is below the horizon, on the left.
  const next=new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)">${SIGNS[(Math.floor(ascendant/30)+1)%12]}`).exec(svg);
  assert.ok(+next[1]<CX&&+next[2]>CY,'the next sign is below the Ascendant');
  // Retrograde points are marked, and only they.
  const retrograde=names.filter(n=>got.planets[n].retrograde).length;assert.ok(retrograde>0&&retrograde<14);assert.equal(count(svg,RETROGRADE),retrograde);
  assert.equal(count(svg,'<text'),2+12+4+12+14+14+retrograde,'title, signs, angles, house numbers, glyphs, degrees, retrograde marks');
});
test('a bi-wheel carries both charts: the first inside with its houses, the second outside',()=>{
  const transit=draw('transit'),natal=cmd.chart(BIRTH),svg=transit.svg,rising=longitude(natal.houses['1']);
  assert.equal(count(svg,'<text data-point='),28);
  for(const name of Object.keys(GLYPHS))assert.equal(count(svg,`>${glyph(name)}</text>`),2,'two glyphs for '+name);
  const inner=ticks(svg,'inner'),outer=ticks(svg,'outer');assert.equal(inner.length,14);assert.equal(outer.length,14);
  Object.keys(natal.planets).forEach((name,i)=>near(inner[i],place(234,natal.planets[name].abs_position,rising),'natal '+name));
  Object.keys(transit.transit.planets).forEach((name,i)=>near(outer[i],place(298,transit.transit.planets[name].abs_position,rising),'transit '+name));
  near(angle(svg,'AC')[0],[CX-150,CY],'the natal Ascendant is on the left');
  // Synastry: person 1 inside, person 2 outside, turned to person 1's Ascendant.
  const pair=draw('synastry'),first=ticks(pair.svg,'inner'),second=ticks(pair.svg,'outer');
  absolute(pair.person1.planets).forEach((degrees,i)=>near(first[i],place(234,degrees,rising),'person 1'));
  absolute(pair.person2.planets).forEach((degrees,i)=>near(second[i],place(298,degrees,rising),'person 2'));
  assert.equal(count(pair.svg,'data-angle='),4);assert.ok(pair.svg.includes('Inner: A, 1990-06-15 · Outer: B, 1988-11-02'));
  // Aspect lines are grouped by kind, each kind once, and only kinds the engine knows.
  const kinds=[...svg.matchAll(/data-aspect="(\w+)"/g)].map(m=>m[1]);
  assert.ok(kinds.length>=3&&new Set(kinds).size===kinds.length);assert.ok(kinds.every(k=>['conjunction','sextile','quintile','square','trine','opposition'].includes(k)));
});
test('names are escaped and cut to fit; the image cannot carry markup',()=>{
  const svg=cmd.chart({...BIRTH,name:'<script>&"\'</script>',svg:true}).svg;
  wellFormed(svg);assert.ok(!svg.includes('<script'));assert.equal(count(svg,'&lt;script&gt;&amp;&quot;&#39;&lt;/script&gt;'),2,'in the label and in the title');
  const pair=cmd.synastry({...PAIR,name1:'</text><script>alert(1)</script>',name2:'"><svg onload=x>',svg:true}).svg;
  wellFormed(pair);assert.ok(!pair.includes('<script')&&!pair.includes('<svg onload'));assert.equal(count(pair,'<svg'),1);
  wellFormed(cmd.composite({...PAIR,name1:'<a&b>',name2:'ア'.repeat(200),svg:true}).svg);
  // Characters XML forbids are dropped; long names end in an ellipsis.
  assert.equal(escapeXml('a\u0000b\u0008c\uD800d\uFFFFe<&>"\''),'abcde&lt;&amp;&gt;&quot;&#39;');assert.equal(escapeXml('🜁 é\n'),'🜁 é\n');
  const long=cmd.chart({...BIRTH,name:'N'.repeat(200),svg:true}).svg;wellFormed(long);assert.ok(long.includes('>'+'N'.repeat(35)+'…<'));assert.ok(!long.includes('N'.repeat(37)));
});
test('the same input gives the same image',async()=>{
  const fresh=createCommands(await createAstrology(wasm,files));
  for(const name of Object.keys(DRAWN)){const svg=draw(name).svg;assert.equal(draw(name).svg,svg,name);assert.equal(fresh[name]({...DRAWN[name][0],svg:true}).svg,svg,name+' on a fresh engine');}
  assert.notEqual(draw('chart').svg,cmd.chart({...BIRTH,date:'1990-06-16',svg:true}).svg);
});
test('points that sit together are moved apart, in order, about their shared centre',()=>{
  assert.deepEqual(spread([10,100,200],6),[10,100,200]);assert.deepEqual(spread([],6),[]);assert.deepEqual(spread([350],6),[350]);
  assert.deepEqual(spread([100,101,102],6),[95,101,107]);
  // Input order does not matter, and a group across 0° Aries stays together.
  assert.deepEqual(spread([102,100,101],6),[107,95,101]);assert.deepEqual(spread([359,1],6),[357,3]);
  // A group that grows into its neighbour takes the neighbour in.
  assert.deepEqual(spread([100,101,102,110],6),[94.25,100.25,106.25,112.25]);
  // The January 2020 stellium: afterwards no two glyphs are closer than the gap.
  const crowded=absolute(cmd.chart({date:'2020-01-12',time:'12:00',timezone:'UTC',lat:51.5,lng:0}).planets),moved=spread(crowded,5.5).slice().sort((a,b)=>a-b);
  assert.ok(crowded.slice().sort((a,b)=>a-b).some((v,i,all)=>i&&v-all[i-1]<1),'the test chart has a real crowd');
  moved.forEach((v,i)=>{const gap=i?v-moved[i-1]:v+360-moved.at(-1);assert.ok(gap>=5.5-1e-9,'gap '+gap);});
});
test('a chart without houses is drawn without them, with 0° Aries on the left',()=>{
  const svg=chartSvg({title:'No houses',inner:{points:[{name:'Sun',abs_pos:0},{name:'Moon',abs_pos:90,retrograde:false},{name:'Vesta',abs_pos:180}]}});
  wellFormed(svg);assert.ok(!svg.includes('class="houses"')&&!svg.includes('data-angle')&&!svg.includes('class="aspects"'));
  const at=ticks(svg,'inner');near(at[0],[CX-298,CY],'Sun');near(at[1],[CX,CY+298],'Moon');near(at[2],[CX+298,CY],'third point');
  // A point with no glyph of its own is written with its first two letters.
  assert.ok(svg.includes('>Ve</text>'));assert.equal(count(svg,RETROGRADE),0);
});
test('svg is refused where there is nothing to draw, and svg_file everywhere',()=>{
  const sky={date:'2026-03-10',time:'09:30'};
  const without={score:PAIR,solarArc:{...A,target_date:'2026-03-10'},transitScan:{...A,from:'2026-01-01',to:'2026-01-05'},horary:{question:'Now?'},ephemeris:{body:'saturn',...sky},
    ephemerisRange:{body:'mercury',from:'2026-01-01',to:'2026-02-01'},ephemerisMulti:{from:'2026-03-01',to:'2026-03-02'},electional:{start:'2026-03-01',end:'2026-03-03'},moon:sky};
  for(const[name,input]of Object.entries(without)){
    assert.ok(cmd[name](input),name+' works without svg');assert.equal(cmd[name]({...input,svg:false}).svg,undefined);
    assert.throws(()=>cmd[name]({...input,svg:true}),e=>e instanceof RangeError&&/no SVG output/.test(e.message),name);
    assert.throws(()=>cmd[name]({...input,svg_file:'x.svg'}),e=>e instanceof RangeError&&/svg_file/.test(e.message),name);
  }
  assert.deepEqual(Object.keys(cmd).sort(),[...Object.keys(DRAWN),...Object.keys(without),'version'].sort(),'every command is on one list or the other');
  for(const name of Object.keys(DRAWN))assert.throws(()=>cmd[name]({...DRAWN[name][0],svg_file:'chart.svg'}),e=>e instanceof RangeError&&/svg_file/.test(e.message),name);
  assert.throws(()=>cmd.chart({...BIRTH,svg:'yes'}),e=>e instanceof RangeError&&/true or false/.test(e.message));
  for(const off of [false,'false','0',0,null,undefined,''])assert.equal(cmd.chart({...BIRTH,svg:off}).svg,undefined);
  for(const on of [true,'true','1',1])assert.equal(typeof cmd.chart({...BIRTH,svg:on}).svg,'string');
  // Unlike the CLI, full and svg go together: the image is one more field.
  const both=cmd.chart({...BIRTH,full:true,svg:true});assert.ok(both.full&&both.svg);
});

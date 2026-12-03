// A chart drawn as one standalone SVG string: a wheel for one chart, a bi-wheel for two.
// The Thoth CLI draws its charts with Kerykeion (Python). This is a separate drawing, not a port: plain shapes and Unicode
// astrological characters set as text, so there is no glyph artwork, no script, no style sheet and nothing loaded from outside.
// The Ascendant is on the left and the signs run counter-clockwise. A chart without houses puts 0° Aries on the left.
export type WheelPoint={name:string;abs_pos:number;retrograde?:boolean};
export type Wheel={points:WheelPoint[];cusps?:number[]};
// An aspect line between two longitudes. In a bi-wheel one end belongs to each chart; both ends sit on the centre circle.
export type WheelLine={from:number;to:number;aspect:string};
export type WheelInput={title:string;subtitle?:string;inner:Wheel;outer?:Wheel;aspects?:WheelLine[]};

export const SVG_WIDTH=800,SVG_HEIGHT=840,SVG_CENTRE:[number,number]=[400,440];
const[CX,CY]=SVG_CENTRE,BG='#09090c',INK='#dfe5ea';
// Each character is followed by U+FE0E so that it is drawn as text, never as an emoji.
const TEXT='\uFE0E',SIGN_GLYPHS=Array.from({length:12},(_,i)=>String.fromCharCode(0x2648+i)+TEXT);
export const POINT_GLYPHS:Record<string,string>=Object.fromEntries(Object.entries({Sun:0x2609,Moon:0x263D,Mercury:0x263F,Venus:0x2640,Mars:0x2642,Jupiter:0x2643,Saturn:0x2644,Uranus:0x2645,Neptune:0x2646,Pluto:0x2647,
  Chiron:0x26B7,Mean_Lilith:0x26B8,True_North_Lunar_Node:0x260A,True_South_Lunar_Node:0x260B}).map(([name,code])=>[name,String.fromCharCode(code)+TEXT]));
const RETROGRADE='℞';
export const ASPECT_COLOURS:Record<string,string>={conjunction:INK,sextile:'#7fcfb0',quintile:'#a99bd6',square:'#d9a36a',trine:'#7fb3d9',opposition:'#d98a8a'};
const SYMBOLS=`font-family="'Noto Sans Symbols 2','Apple Symbols','Segoe UI Symbol','DejaVu Sans',sans-serif"`,LETTERS=`font-family="system-ui,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif"`;
// Radii. Zodiac band, then for each ring of points: where its tick starts, its glyph, its degree, its retrograde mark; then the house band.
const ZODIAC_OUT=340,ZODIAC_IN=298;
const ONE={rings:[{edge:ZODIAC_IN,glyph:270,degree:245,retrograde:230,size:24}],houseOut:216,houseIn:192};
const TWO={rings:[{edge:234,glyph:212,degree:193,retrograde:182,size:20},{edge:ZODIAC_IN,glyph:276,degree:256,retrograde:244,size:20}],houseOut:170,houseIn:150};

const norm=(d:number)=>((d%360)+360)%360;
// Two decimals, no trailing zeros, never "-0".
const n=(v:number)=>String(Number(v.toFixed(2))+0);
// Text made safe for XML: the five markup characters, and nothing XML 1.0 forbids (control characters, lone surrogates).
export const escapeXml=(s:string)=>s.replace(/[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]!);
// At most `max` characters, the last an ellipsis when something was cut.
export const clip=(s:string,max:number)=>{const chars=Array.from(s);return chars.length>max?chars.slice(0,max-1).join('')+'…':s;};

// Display angles for a ring of points: any that sit closer than `gap` degrees are spread evenly about their shared centre.
// The circle is cut at its widest empty stretch, the points are walked in order, and neighbours that would touch are merged into one group.
export function spread(longitudes:number[],gap:number):number[]{
  if(!longitudes.length)return [];
  const order=longitudes.map((at,i)=>({at:norm(at),i})).sort((a,b)=>a.at-b.at||a.i-b.i);
  let cut=0,widest=-1;
  order.forEach((p,k)=>{const before=order[(k+order.length-1)%order.length],space=norm(p.at-before.at)||(order.length===1?360:0);if(space>widest){widest=space;cut=k;}});
  const line=[...order.slice(cut),...order.slice(0,cut)].map(p=>({i:p.i,at:p.at<order[cut].at?p.at+360:p.at}));
  const groups:{centre:number;count:number}[]=[];
  for(const p of line){
    groups.push({centre:p.at,count:1});
    for(let g=groups.length-1;g>0&&groups[g].centre-groups[g-1].centre<(groups[g].count+groups[g-1].count)/2*gap;g--){
      const a=groups[g-1],b=groups.pop()!;a.centre=(a.centre*a.count+b.centre*b.count)/(a.count+b.count);a.count+=b.count;
    }
  }
  const shown:number[]=[];let k=0;
  for(const g of groups)for(let j=0;j<g.count;j++)shown[line[k++].i]=norm(g.centre+(j-(g.count-1)/2)*gap);
  return shown;
}

export function chartSvg(input:WheelInput):string{
  const{inner,outer}=input,layout=outer?TWO:ONE,cusps=inner.cusps?.length===12?inner.cusps:null,east=cusps?cusps[0]:0;
  // Screen position of a longitude at a radius: the eastern point at nine o'clock, longitude growing counter-clockwise.
  const at=(radius:number,longitude:number)=>{const t=(180+longitude-east)*Math.PI/180;return `${n(CX+radius*Math.cos(t))} ${n(CY-radius*Math.sin(t))}`;};
  const xy=(radius:number,longitude:number,drop=0)=>{const[x,y]=at(radius,longitude).split(' ');return `x="${x}" y="${n(Number(y)+drop)}"`;};
  const spoke=(from:number,to:number,longitude:number)=>`M${at(from,longitude)}L${at(to,longitude)}`;
  const ring=(radius:number,opacity:number)=>`<circle cx="${CX}" cy="${CY}" r="${radius}" stroke-opacity="${opacity}"/>`;
  // Degree marks as a dashed circle: one dash per step, centred on the degree. A circle's outline starts at three o'clock.
  const marks=(radius:number,length:number,step:number,opacity:number)=>{const each=2*Math.PI*radius*step/360;
    return `<circle cx="${CX}" cy="${CY}" r="${radius}" stroke-width="${length}" stroke-opacity="${opacity}" stroke-dasharray="0.7 ${n(each-0.7)}" stroke-dashoffset="0.35" transform="rotate(${n(norm(east)%step)} ${CX} ${CY})"/>`;};
  const out:string[]=[];
  const label=clip(input.title,36),below=input.subtitle?clip(input.subtitle,96):'';
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SVG_WIDTH} ${SVG_HEIGHT}" width="${SVG_WIDTH}" height="${SVG_HEIGHT}" role="img" aria-label="${escapeXml(below?`${label}, ${below}`:label)}">`,
    `<rect width="${SVG_WIDTH}" height="${SVG_HEIGHT}" fill="${BG}"/>`,
    `<g class="title" fill="${INK}" ${LETTERS}><text x="32" y="40" font-size="22">${escapeXml(label)}</text>${below?`<text x="32" y="62" font-size="13" fill-opacity="0.6">${escapeXml(below)}</text>`:''}</g>`);
  // Zodiac band: two circles, a divider every 30°, a mark every degree and a longer one every five, the twelve signs.
  out.push(`<g class="zodiac" fill="none" stroke="${INK}" stroke-width="1">${ring(ZODIAC_OUT,0.7)}${ring(ZODIAC_IN,0.7)}${marks(ZODIAC_IN-2,4,1,0.45)}${marks(ZODIAC_IN-4,8,5,0.6)}`,
    `<path stroke-opacity="0.45" d="${SIGN_GLYPHS.map((_,i)=>spoke(ZODIAC_IN,ZODIAC_OUT,i*30)).join('')}"/></g>`,
    `<g class="signs" fill="${INK}" fill-opacity="0.85" font-size="22" text-anchor="middle" ${SYMBOLS}>${SIGN_GLYPHS.map((g,i)=>`<text ${xy((ZODIAC_IN+ZODIAC_OUT)/2,i*30+15,8)}>${g}</text>`).join('')}</g>`);
  if(outer)out.push(`<g fill="none" stroke="${INK}" stroke-width="1">${ring(TWO.rings[0].edge,0.3)}</g>`);
  out.push(`<g fill="none" stroke="${INK}" stroke-width="1">${cusps?ring(layout.houseOut,0.3):''}${ring(layout.houseIn,0.5)}</g>`);
  if(cusps){
    // Houses: a faint line for each cusp through the inner chart's ring, a stronger one for the four angles, and the numbers.
    const top=layout.rings[0].edge,angles=[0,3,6,9],names:Record<number,string>={0:'AC',3:'IC',6:'DC',9:'MC'};
    out.push(`<g class="houses" stroke="${INK}" stroke-width="1" stroke-opacity="0.22"><path d="${cusps.map((c,i)=>angles.includes(i)?'':spoke(layout.houseIn,top,c)).join('')}"/></g>`,
      `<g class="angles" stroke="${INK}" stroke-width="1.5" stroke-opacity="0.8">${angles.map(i=>`<path data-angle="${names[i]}" d="${spoke(layout.houseIn,ZODIAC_IN,cusps[i])}${spoke(ZODIAC_OUT,ZODIAC_OUT+6,cusps[i])}"/>`).join('')}</g>`,
      `<g class="angle-names" fill="${INK}" font-size="11" text-anchor="middle" ${LETTERS}>${angles.map(i=>`<text ${xy(ZODIAC_OUT+17,cusps[i],4)}>${names[i]}</text>`).join('')}</g>`,
      `<g class="house-numbers" fill="${INK}" fill-opacity="0.55" font-size="10" text-anchor="middle" ${LETTERS}>${cusps.map((c,i)=>`<text ${xy((layout.houseIn+layout.houseOut)/2,c+norm(cusps[(i+1)%12]-c)/2,3.5)}>${i+1}</text>`).join('')}</g>`);
  }
  // Aspect lines, one path for each kind, drawn before the points so that the points sit on top.
  const kinds=Object.keys(ASPECT_COLOURS).map(kind=>[kind,(input.aspects??[]).filter(a=>a.aspect===kind).map(a=>`M${at(layout.houseIn,a.from)}L${at(layout.houseIn,a.to)}`).join('')]).filter(([,d])=>d);
  if(kinds.length)out.push(`<g class="aspects" fill="none" stroke-width="1" stroke-opacity="0.7">${kinds.map(([kind,d])=>`<path data-aspect="${kind}" stroke="${ASPECT_COLOURS[kind]}" d="${d}"/>`).join('')}</g>`);
  // Points: a tick at the true longitude, a lead from the tick to the glyph (which may have been moved aside), the glyph,
  // the whole degree within the sign, and a mark when retrograde. Under each is a patch of background from the glyph to its last label,
  // so no house line runs through a point or between its glyph and its degree.
  [inner,outer].forEach((wheel,w)=>{
    if(!wheel)return;
    const r=layout.rings[w],shown=spread(wheel.points.map(p=>p.abs_pos),(r.size+2)/r.glyph*180/Math.PI),small=r.size<24?10:11,list=wheel.points;
    out.push(`<g class="points ${w?'outer':'inner'}" fill="${INK}" text-anchor="middle">`,
      `<g fill="none" stroke="${BG}" stroke-linecap="round"><path stroke-width="${r.size+2}" d="${list.map((_,i)=>`M${at(r.glyph,shown[i])}h0.01`).join('')}"/>`,
      `<path stroke-width="${small+7}" d="${list.map((p,i)=>`M${at(r.glyph,shown[i])}L${at((p.retrograde?r.retrograde:r.degree)-2,shown[i])}`).join('')}"/></g>`,
      `<path fill="none" stroke="${INK}" stroke-width="1" stroke-opacity="0.75" d="${list.map((p,i)=>`M${at(r.edge,p.abs_pos)}L${at(r.edge-6,p.abs_pos)}L${at(r.glyph+r.size*0.58,shown[i])}`).join('')}"/>`,
      `<g font-size="${r.size}" ${SYMBOLS}>${list.map((p,i)=>`<text data-point="${escapeXml(p.name)}" ${xy(r.glyph,shown[i],r.size*0.36)}>${POINT_GLYPHS[p.name]??escapeXml(p.name.slice(0,2))}</text>`).join('')}</g>`,
      `<g font-size="${small}" fill-opacity="0.8" ${LETTERS}>${list.map((p,i)=>`<text ${xy(r.degree,shown[i],small*0.36)}>${Math.floor(norm(p.abs_pos)%30)}°</text>`).join('')}</g>`,
      `<g font-size="${small+2}" fill-opacity="0.8" ${SYMBOLS}>${list.map((p,i)=>p.retrograde?`<text ${xy(r.retrograde,shown[i],small*0.4)}>${RETROGRADE}</text>`:'').join('')}</g></g>`);
  });
  out.push('</svg>');
  return out.join('');
}

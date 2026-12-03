import data from './tarot-data.json' with {type:'json'};
import {addTarotGlyphs} from './shared/tarot-glyphs.mjs';

function randomBelow(upper:number){
  // Rejection sampling avoids modulo bias; the model cannot supply a seed.
  const limit=Math.floor(0x100000000/upper)*upper,word=new Uint32Array(1);
  do{crypto.getRandomValues(word);}while(word[0]>=limit);
  return word[0]%upper;
}
const layouts={...data.spreads,clarifier:{name:'Clarifying Card',positions:['Past','Present']}};
type Layout=keyof typeof layouts;
type CardRef={number:number;reversed:boolean};
export type Reading={spread:Layout;cards:CardRef[];question?:string};

export function readingRef(value:any):Reading|null{
  if(!value||typeof value.spread!=='string'||!Object.hasOwn(layouts,value.spread)||!Array.isArray(value.cards))return null;
  const spread=value.spread as Layout;
  if(value.cards.length!==layouts[spread].positions.length)return null;
  const seen=new Set<number>(),cards:CardRef[]=[];
  for(const card of value.cards){
    if(!Number.isInteger(card?.number)||!data.deck[card.number]||seen.has(card.number)||typeof card.reversed!=='boolean')return null;
    seen.add(card.number);cards.push({number:card.number,reversed:card.reversed});
  }
  return {spread,cards,...(typeof value.question==='string'?{question:value.question.slice(0,1500)}:{})};
}

export function displayReading(reading:Reading,layout:{name:string;positions:string[]}=layouts[reading.spread]){
  // Waite, Pictorial Key, part III §7: the first dealt card covers the significator.
  const cards=reading.cards.map((ref,i)=>({...data.deck[ref.number],...ref,position:i+1,
    position_name:reading.spread==='celtic'&&i===0?'Covering (Present)':layout.positions[i]}));
  return addTarotGlyphs({...reading,spread_name:layout.name,cards,total_cards:cards.length});
}

// A continuation reuses the earlier reading as the basis for the cross.
const crossRoles:Record<string,string>={
  Present:'Significator (Present)',Past:'Recent Past',Future:'Outcome',
  'Hidden Influences':'Foundation (Root)',Obstacles:'Crossing (Challenge)',
  'External Influences':'Environment',Advice:'Crown (Potential)',Outcome:'Outcome'
};
export function expandReading(prior:Reading,target:string){
  const allowed:Partial<Record<Layout,string[]>>={single:['clarifier','3-card','celtic'],clarifier:['3-card','celtic'],'3-card':['horseshoe','celtic'],horseshoe:['celtic']};
  if(!allowed[prior.spread]?.includes(target))throw new RangeError('Choose the next spread in this reading.');
  const held=new Map<string,CardRef>();
  prior.cards.forEach((card,i)=>{
    const role=prior.spread==='single'?'Present':layouts[prior.spread].positions[i];
    const nextRole=target==='celtic'?crossRoles[role]:role==='Future'?'Outcome':role;
    held.set(nextRole||role,card);
  });
  return deal(target as Layout,prior.question||null,true,held);
}

export function drawTarot({spread='single',question=null,reversals=true,count}:{spread?:string;question?:string|null;reversals?:boolean;count?:number}={}){
  if(Object.hasOwn(layouts,spread))return deal(spread as Layout,question,reversals,new Map());
  // The CLI's custom draw (thoth tarot --spread <any name> --count n): n cards in positions "Card 1" to "Card n".
  if(typeof spread!=='string'||spread.length>80||!Number.isInteger(count)||count!<1||count!>78)throw new RangeError('Unknown spread');
  return deal(spread as Layout,question,reversals,new Map(),{name:spread,positions:Array.from({length:count!},(_,i)=>`Card ${i+1}`)});
}
function deal(spread:Layout,question:string|null,reversals:boolean,held:Map<string,CardRef>,layout:{name:string;positions:string[]}=layouts[spread]){
  const used=new Set([...held.values()].map(card=>card.number));
  const remaining=data.deck.filter(card=>!used.has(card.number));
  const cards=layout.positions.map(role=>{
    const existing=held.get(role);
    if(existing)return existing;
    const [card]=remaining.splice(randomBelow(remaining.length),1);
    return {number:card.number,reversed:reversals&&randomBelow(7)===0};
  });
  return {...displayReading({spread,cards},layout),type:'Tarot Draw',timestamp:new Date().toISOString(),entropy_source:'Web Crypto getRandomValues; unbiased sampling without replacement',question};
}
export const tarotDeck=data.deck;

// thoth tarot-card: a card by number (0-77) or by name; a partial name finds the first card that contains it (tarot.py: get_card).
export function tarotCard(identifier:string){
  const id=String(identifier??'').trim(),lower=id.toLowerCase();
  if(/^[+-]?\d+$/.test(id)&&+id>=0&&+id<78)return data.deck[+id];
  const card=lower?data.deck.find(c=>c.name.toLowerCase().includes(lower)):undefined;
  if(!card)throw new RangeError('Card not found: '+id.slice(0,80));
  return card;
}
// thoth tarot-deck: all 78 cards, or one arcana or suit. An unknown filter returns the whole deck, as the CLI does (tarot.py: get_deck).
export function tarotDeckList(filter?:string|null){
  const f=filter==null||filter===''?null:String(filter).slice(0,40),key=f?.toLowerCase();
  const cards=['major','majors','major arcana'].includes(key!)?data.deck.filter(c=>c.arcana==='major'):['minor','minors','minor arcana'].includes(key!)?data.deck.filter(c=>c.arcana==='minor')
    :['wands','cups','swords','pentacles'].includes(key!)?data.deck.filter(c=>(c as {suit?:string}).suit===key):data.deck;
  return {type:'Tarot Deck',filter:f,count:cards.length,cards};
}
// thoth tarot-spreads
export const tarotSpreads=()=>({type:'Tarot Spreads',spreads:Object.entries(data.spreads).map(([id,s])=>({id,name:s.name,count:s.count,positions:s.positions,description:s.description}))});

// A full study of one tarot card: what is drawn on it and what each part means (tarot-study.json, written from the
// Rider-Waite-Smith images), and its place in the Hermetic system, computed here from fixed Golden Dawn tables:
// number, element, astrology (a decan for the small cards), Hebrew letter, path or sephira on the Tree of Life,
// Kabbalistic world, and Crowley's Thoth title.
import data from './tarot-data.json' with {type:'json'};
import study from './tarot-study.json' with {type:'json'};
import {thothCorrespondence} from './thoth.ts';

type Card=(typeof data.deck)[number]&{suit?:string;rank?:string;element?:string;sephira?:string;zodiac?:string;planet?:string;hebrew?:string;path?:number};
type Written={number:number;name:string;image:{symbol:string;meaning:string}[];upright:string;reversed:string};

const NUMBERS:Record<number,string>={
  0:'potential before form: the open circle, everything possible and nothing yet chosen',
  1:'will and beginning: a single point of focus, the first act',
  2:'duality: balance, choice and the meeting of two forces',
  3:'growth and expression: the first thing made from two',
  4:'structure: foundation, order and stability',
  5:'conflict and change: the stable form tested and opened',
  6:'harmony: exchange, beauty and balance restored',
  7:'inner work: assessment, testing and the search for meaning',
  8:'movement and mastery: power directed with discipline',
  9:'attainment: a cycle nearly complete, gathered and held',
  10:'completion: the full measure, and the turn into a new cycle'};
const reduce=(n:number):number=>n<10?n:reduce(String(n).split('').reduce((a,d)=>a+ +d,0));

const ELEMENTS:Record<string,string>={Fire:'will, drive, creativity and spirit',Water:'feeling, relationship, intuition and the unconscious',
  Air:'thought, speech, decision and conflict',Earth:'the body, work, money and the material world'};
const SIGNS:Record<string,[string,string]>={Aries:['Fire','initiative, courage and new beginnings'],Taurus:['Earth','steadiness, the senses and lasting value'],
  Gemini:['Air','exchange, curiosity and choice'],Cancer:['Water','protection, home and feeling'],Leo:['Fire','the heart, courage and self-expression'],
  Virgo:['Earth','discernment, craft and service'],Libra:['Air','balance, fairness and partnership'],Scorpio:['Water','depth, endings and renewal'],
  Sagittarius:['Fire','aim, faith and the long view'],Capricorn:['Earth','ambition, structure and time'],Aquarius:['Air','vision, community and the future'],
  Pisces:['Water','dreams, compassion and dissolving boundaries']};
const PLANETS:Record<string,string>={Sun:'vitality, identity and clarity',Moon:'instinct, cycles, memory and dreams',Mercury:'mind, communication and skill',
  Venus:'love, beauty and what we value',Mars:'action, desire and conflict',Jupiter:'growth, wisdom and good fortune',Saturn:'limits, time, structure and endurance'};

// The twenty-two letters: name, meaning, class (three mothers, seven doubles, twelve simples) and standard value.
const LETTERS:Record<string,[string,string,string,number]>={
  'א':['Aleph','ox','mother letter (Air)',1],'ב':['Beth','house','double letter',2],'ג':['Gimel','camel','double letter',3],'ד':['Daleth','door','double letter',4],
  'ה':['Heh','window','simple letter',5],'ו':['Vav','nail','simple letter',6],'ז':['Zayin','sword','simple letter',7],'ח':['Cheth','fence','simple letter',8],
  'ט':['Teth','serpent','simple letter',9],'י':['Yod','hand','simple letter',10],'כ':['Kaph','palm of the hand','double letter',20],'ל':['Lamed','ox-goad','simple letter',30],
  'מ':['Mem','water','mother letter (Water)',40],'נ':['Nun','fish','simple letter',50],'ס':['Samekh','prop','simple letter',60],'ע':['Ayin','eye','simple letter',70],
  'פ':['Peh','mouth','double letter',80],'צ':['Tzaddi','fish-hook','simple letter',90],'ק':['Qoph','back of the head','simple letter',100],'ר':['Resh','head','double letter',200],
  'ש':['Shin','tooth','mother letter (Fire)',300],'ת':['Tav','cross, a mark','double letter',400]};

const SEPHIROTH:Record<string,[number,string,string]>={Kether:[1,'Crown','the source, pure unity'],Chokmah:[2,'Wisdom','the first outpouring of force'],
  Binah:[3,'Understanding','form and the great mother'],Chesed:[4,'Mercy','order, generosity and stable rule'],Geburah:[5,'Severity','strength, judgment and the force that cuts away'],
  Tiphareth:[6,'Beauty','the heart and the balance of the whole Tree'],Netzach:[7,'Victory','desire, feeling and endurance'],Hod:[8,'Splendor','mind, language and analysis'],
  Yesod:[9,'Foundation','the imagination and the hidden machinery of life'],Malkuth:[10,'Kingdom','the physical world where everything lands']};
// The paths of the Tree of Life (Golden Dawn): each trump joins two sephiroth.
const PATHS:Record<number,[string,string]>={11:['Kether','Chokmah'],12:['Kether','Binah'],13:['Kether','Tiphareth'],14:['Chokmah','Binah'],15:['Chokmah','Tiphareth'],
  16:['Chokmah','Chesed'],17:['Binah','Tiphareth'],18:['Binah','Geburah'],19:['Chesed','Geburah'],20:['Chesed','Tiphareth'],21:['Chesed','Netzach'],22:['Geburah','Tiphareth'],
  23:['Geburah','Hod'],24:['Tiphareth','Netzach'],25:['Tiphareth','Yesod'],26:['Tiphareth','Hod'],27:['Netzach','Hod'],28:['Netzach','Yesod'],29:['Netzach','Malkuth'],
  30:['Hod','Yesod'],31:['Hod','Malkuth'],32:['Yesod','Malkuth']};
const WORLDS:Record<string,[string,string,string]>={wands:['Atziluth','the archetypal world, pure will','Yod'],cups:['Briah','the creative world, where form is first conceived','Heh'],
  swords:['Yetzirah','the formative world of thought and pattern','Vav'],pentacles:['Assiah','the world of action and matter','final Heh']};
const RANKS:Record<string,number>={ace:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
// The thirty-six decans of the small cards 2 to 10 (Golden Dawn, Book T).
const DECANS:Record<string,string[]>={
  wands:['Mars in Aries','Sun in Aries','Venus in Aries','Saturn in Leo','Jupiter in Leo','Mars in Leo','Mercury in Sagittarius','Moon in Sagittarius','Saturn in Sagittarius'],
  cups:['Venus in Cancer','Mercury in Cancer','Moon in Cancer','Mars in Scorpio','Sun in Scorpio','Venus in Scorpio','Saturn in Pisces','Jupiter in Pisces','Mars in Pisces'],
  swords:['Moon in Libra','Saturn in Libra','Jupiter in Libra','Venus in Aquarius','Mercury in Aquarius','Moon in Aquarius','Jupiter in Gemini','Mars in Gemini','Sun in Gemini'],
  pentacles:['Jupiter in Capricorn','Mars in Capricorn','Sun in Capricorn','Mercury in Taurus','Moon in Taurus','Saturn in Taurus','Sun in Virgo','Venus in Virgo','Mercury in Virgo']};
// Crowley's titles for the small cards in The Book of Thoth.
const THOTH_SMALL:Record<string,string[]>={
  wands:['Dominion','Virtue','Completion','Strife','Victory','Valour','Swiftness','Strength','Oppression'],
  cups:['Love','Abundance','Luxury','Disappointment','Pleasure','Debauch','Indolence','Happiness','Satiety'],
  swords:['Peace','Sorrow','Truce','Defeat','Science','Futility','Interference','Cruelty','Ruin'],
  pentacles:['Change','Works','Power','Worry','Success','Failure','Prudence','Gain','Wealth']};
const SUIT_ELEMENT:Record<string,string>={wands:'Fire',cups:'Water',swords:'Air',pentacles:'Earth'};
// The court cards: Thoth rank, its element, and its sephira (Golden Dawn).
const COURT:Record<string,[string,string,string]>={king:['Knight','Fire','Chokmah'],queen:['Queen','Water','Binah'],knight:['Prince','Air','Tiphareth'],page:['Princess','Earth','Malkuth']};
const SHORT:Record<string,string>={Kether:'pure unity',Chokmah:'raw force',Binah:'form',Chesed:'mercy',Geburah:'severity',
  Tiphareth:'the heart',Netzach:'desire',Hod:'intellect',Yesod:'imagination',Malkuth:'the physical world'};
const COURT_QUALITY:Record<string,string>={Fire:'drive and command',Water:'receptivity and depth',Air:'movement and intellect',Earth:'patience and grounding'};
const COURT_NAME:Record<string,string>={king:'King (Crowley’s Knight)',queen:'Queen',knight:'Knight (Crowley’s Prince)',page:'Page (Crowley’s Princess)'};
const ROMAN=['0','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];

const written=new Map((study as Written[]).map(w=>[w.number,w]));
const sephira=(name:string)=>{const [number,title,meaning]=SEPHIROTH[name];return {name,number,title,meaning};};

export type TarotStudy=ReturnType<typeof tarotStudy>;
export function tarotStudy(identifier:number|string,reversed=false){
  const card=(typeof identifier==='number'?data.deck[identifier]:data.deck.find(c=>c.name.toLowerCase()===String(identifier).trim().toLowerCase())) as Card|undefined;
  if(!card)throw new RangeError('Use a card number from 0 to 77 or the full card name.');
  const w=written.get(card.number);if(!w||w.name!==card.name)throw new Error('Missing study for '+card.name);
  const correspondences:{label:string;value:string;meaning:string}[]=[];
  const add=(label:string,value:string,meaning:string)=>correspondences.push({label,value,meaning});
  let title='',tree:any=null,hebrew:any=null;
  if(card.arcana==='major'){
    const n=card.number,root=reduce(n),t=thothCorrespondence(card.name);
    title=ROMAN[n];
    add('Number',String(n),n<=10?NUMBERS[n]:`${n} reduces to ${root}, ${NUMBERS[root]}. It pairs this card with ${data.deck[root].name}.`);
    if(card.zodiac){const [el,m]=SIGNS[card.zodiac];add('Astrology',card.zodiac,`${m}; ${/^[AEIOU]/.test(el)?'an':'a'} ${el} sign`);}
    else if(card.planet)add('Astrology',card.planet,PLANETS[card.planet]);
    else if(card.element)add('Element',card.element,ELEMENTS[card.element]);
    const letter=(card.hebrew??'').split(' ')[0],[name,meaning,kind,value]=LETTERS[letter];
    hebrew={letter,name,meaning,kind,value};
    add('Hebrew letter',`${letter} ${name}`,`“${meaning}”, a ${kind}, value ${value}`+(n===4||n===17?`. In the Thoth deck, Crowley gives ${n===4?'Tzaddi to The Emperor and Heh to The Star':'Heh to The Star and Tzaddi to The Emperor'}.`:''));
    const [from,to]=PATHS[card.path!];tree={path:card.path,from:sephira(from),to:sephira(to)};
    add('Tree of Life',`Path ${card.path}`,`joins ${from} (${SEPHIROTH[from][1]}) and ${to} (${SEPHIROTH[to][1]}), bridging ${SHORT[from]} and ${SHORT[to]}`);
    add('Thoth deck',`Atu ${ROMAN[t.atu as number]}, ${t.thoth}`,t.thoth===card.name?'the same title in Crowley’s deck':`Crowley’s title for this card`+(n===8||n===11?'; he swaps the places of Strength (Lust) and Justice (Adjustment)':''));
  }else{
    const suit=card.suit!,element=SUIT_ELEMENT[suit],[world,worldMeaning,worldLetter]=WORLDS[suit],rank=card.rank!;
    add('Suit',suit[0].toUpperCase()+suit.slice(1),`${element}: ${ELEMENTS[element]}`);
    if(RANKS[rank]){
      const n=RANKS[rank];title=n===1?'Ace':String(n);
      add('Number',String(n),NUMBERS[n]);
      if(n>1){const d=DECANS[suit][n-2],[planet,sign]=d.split(' in ');add('Astrology',d,`a decan, ten degrees of the zodiac: ${planet}’s ${PLANETS[planet].split(',')[0]} through ${sign}’s ${SIGNS[sign][1].split(',')[0]}`);}
      const s=sephira(card.sephira!);tree={sephira:s};
      add('Tree of Life',`${s.name}, sephira ${s.number}`,`${s.title}: ${s.meaning}`);
      add('Thoth deck',n===1?`The Root of the Powers of ${element}`:THOTH_SMALL[suit][n-2],n===1?'Crowley’s Ace: the seed of the whole suit':'Crowley’s title for this card');
    }else{
      const [thothRank,rankElement,seat]=COURT[rank],s=sephira(seat);title=rank[0].toUpperCase()+rank.slice(1);
      add('Element',`${rankElement} of ${element}`,`${COURT_QUALITY[rankElement]}, working through ${ELEMENTS[element]}`);
      tree={sephira:s};
      add('Tree of Life',`${s.name}, sephira ${s.number}`,`${s.title}: the seat of every ${COURT_NAME[rank]}`);
      add('Thoth deck',`${thothRank} of ${suit==='pentacles'?'Disks':suit[0].toUpperCase()+suit.slice(1)}`,'Crowley’s name for this court card');
    }
    add('Kabbalistic world',world,`${worldMeaning}; the ${worldLetter} of the divine name`);
  }
  return {number:card.number,name:card.name,title,arcana:card.arcana,orientation:reversed?'reversed':'upright',
    image:w.image,meaning:reversed?w.reversed:w.upright,other:{orientation:reversed?'upright':'reversed',meaning:reversed?w.upright:w.reversed},
    keywords:reversed?card.keywords_reversed:card.keywords_upright,correspondences,hebrew,tree};
}

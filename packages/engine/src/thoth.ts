// Display titles follow the Rider-Waite-Smith artwork. Interpretive titles and
// letters follow Crowley's individual trump chapters in The Book of Thoth.
import {tarotDeck} from './tarot.ts';
import {calculateGematria} from './gematria.ts';

const titles:Record<number,string>={1:'The Magus',2:'The Priestess',8:'Lust',10:'Fortune',11:'Adjustment',14:'Art',20:'The Aeon',21:'The Universe'};
const court:Record<string,[string,string]>={king:['Knight','Fire'],queen:['Queen','Water'],knight:['Prince','Air'],page:['Princess','Earth']};
const normalize=(name:string)=>name.trim().toLowerCase().replace(/^the /,'').replace('judgment','judgement').replace(/\bdis[ck]s\b/,'pentacles');
export function thothCorrespondence(name:string){
  const key=normalize(name);
  const card=tarotDeck.find(c=>normalize(c.name)===key || (titles[c.number] && normalize(titles[c.number])===key));
  if(!card)throw new RangeError('Use the displayed card name or Thoth trump title.');
  if(card.arcana==='minor'){
    const suit=card.suit==='pentacles'?'Disks':card.suit;
    if(card.rank&&court[card.rank]){
      const [rank,rankElement]=court[card.rank];
      return {display:card.name,kind:'court',rank,suit,rankElement,suitElement:card.element};
    }
    return {display:card.name,kind:'small card',rank:card.rank,suit,element:card.element,sephirah:card.sephira};
  }
  const attribution=card.number===4?'צ (Tzaddi)':card.number===17?'ה (Heh)':card.hebrew;
  if(!attribution)throw new Error('Missing trump attribution');
  const letter=attribution.split(' ')[0];
  return {display:card.name,thoth:titles[card.number]||card.name,atu:card.number===8?11:card.number===11?8:card.number,
    attribution,standardHebrew:calculateGematria(letter,'hebrew-standard').systems[0].value,
    symbol:card.zodiac||card.planet||card.element};
}

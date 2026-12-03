// Unicode Playing Cards: numbered trumps and corresponding French suits.
// These are card/rank symbols, not illustrations from a particular tarot deck.
export function tarotGlyph(card){
  if(card.arcana==='major'&&Number.isInteger(card.number)&&card.number>=0&&card.number<=21)return String.fromCodePoint(0x1f0e0+card.number);
  const suits={swords:0x1f0a0,cups:0x1f0b0,pentacles:0x1f0c0,wands:0x1f0d0};
  const ranks={ace:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,page:11,knight:12,queen:13,king:14};
  return Object.hasOwn(suits,card.suit)&&Object.hasOwn(ranks,card.rank)?String.fromCodePoint(suits[card.suit]+ranks[card.rank]):null;
}
export function addTarotGlyphs(draw){return {...draw,cards:draw.cards.map(card=>({...card,glyph:tarotGlyph(card)}))};}

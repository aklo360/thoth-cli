// Every card's study: the written image and meanings (tarot-study.json) and the computed correspondences.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {tarotStudy} from '../src/tarot-study.ts';
import {tarotDeck} from '../src/tarot.ts';
const value=(s,label)=>s.correspondences.find(c=>c.label===label)?.value;

test('all 78 cards have a full study in both orientations',()=>{
  for(const card of tarotDeck){
    for(const reversed of [false,true]){
      const s=tarotStudy(card.number,reversed);
      assert.equal(s.name,card.name);assert.equal(s.orientation,reversed?'reversed':'upright');
      assert.ok(s.image.length>=5&&s.image.length<=7,card.name+' has 5 to 7 image notes');
      for(const i of s.image)assert.ok(i.symbol.length>3&&i.meaning.length>20,card.name+': '+i.symbol);
      assert.ok(s.meaning.split(/[.!?](\s|$)/).filter(x=>x&&x.trim()).length>=2,card.name+' meaning');
      assert.notEqual(s.meaning,s.other.meaning);
      assert.ok(s.correspondences.length>=4,card.name+' correspondences');
      for(const c of s.correspondences)assert.ok(c.value&&c.meaning&&!/undefined|NaN/.test(c.value+c.meaning),card.name+' '+c.label);
    }
  }
});
test('the written text keeps the house style',()=>{
  for(const card of tarotDeck){
    const s=tarotStudy(card.number),text=[...s.image.flatMap(i=>[i.symbol,i.meaning]),s.meaning,s.other.meaning].join(' ');
    assert.ok(!/—/.test(text),card.name+' has an em dash');
    assert.ok(!/\b(journey|embrace|unlock|delve|tapestry|realm|transformative)\b/i.test(text),card.name+' uses a banned word');
  }
});
test('trumps carry their Golden Dawn letter, path and Thoth title',()=>{
  const chariot=tarotStudy(7);
  assert.equal(value(chariot,'Astrology'),'Cancer');assert.equal(value(chariot,'Hebrew letter'),'ח Cheth');
  assert.deepEqual([chariot.tree.path,chariot.tree.from.name,chariot.tree.to.name],[18,'Binah','Geburah']);assert.equal(chariot.hebrew.value,8);
  assert.equal(value(tarotStudy(8),'Thoth deck'),'Atu XI, Lust');assert.equal(value(tarotStudy(11),'Thoth deck'),'Atu VIII, Adjustment');
  assert.match(tarotStudy(4).correspondences.find(c=>c.label==='Hebrew letter').meaning,/Tzaddi to The Emperor/);
  assert.equal(value(tarotStudy(0),'Element'),'Air');assert.equal(tarotStudy(21).tree.path,32);
  assert.match(tarotStudy(19).correspondences.find(c=>c.label==='Number').meaning,/reduces to 1.*The Magician/);
});
test('small cards carry their decan, sephira and world; courts their element and seat',()=>{
  assert.equal(value(tarotStudy('Two of Wands'),'Astrology'),'Mars in Aries');
  assert.equal(value(tarotStudy('Ten of Pentacles'),'Astrology'),'Mercury in Virgo');
  assert.equal(value(tarotStudy('Five of Cups'),'Tree of Life'),'Geburah, sephira 5');
  assert.equal(value(tarotStudy('Five of Cups'),'Thoth deck'),'Disappointment');
  assert.equal(value(tarotStudy('Ace of Swords'),'Thoth deck'),'The Root of the Powers of Air');assert.equal(value(tarotStudy('Ace of Swords'),'Astrology'),undefined);
  assert.equal(value(tarotStudy('Queen of Cups'),'Element'),'Water of Water');assert.equal(tarotStudy('Queen of Cups').tree.sephira.name,'Binah');
  assert.equal(value(tarotStudy('King of Pentacles'),'Thoth deck'),'Knight of Disks');assert.equal(value(tarotStudy('Page of Swords'),'Thoth deck'),'Princess of Swords');
  assert.equal(value(tarotStudy('Knight of Wands'),'Kabbalistic world'),'Atziluth');
  assert.throws(()=>tarotStudy(78),RangeError);assert.throws(()=>tarotStudy('No Such Card'),RangeError);
});

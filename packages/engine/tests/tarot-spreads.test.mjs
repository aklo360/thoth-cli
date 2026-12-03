import assert from 'node:assert/strict';
import {test} from 'node:test';
import {displayReading,drawTarot,expandReading,readingRef} from '../src/tarot.ts';

test('both routes from one card to seven preserve cards, orientation and roles',()=>{
  for(const clarify of [false,true]){
    const start=readingRef(drawTarot({question:'What can I change?'}));
    const next=clarify?readingRef(expandReading(start,'clarifier')):start;
    const three=readingRef(expandReading(next,'3-card'));
    const seven=readingRef(expandReading(three,'horseshoe'));
    assert.deepEqual(three.cards[1],start.cards[0]);
    if(clarify)assert.deepEqual(next.cards,three.cards.slice(0,2));
    assert.deepEqual(seven.cards.slice(0,2),three.cards.slice(0,2));
    assert.deepEqual(seven.cards[6],three.cards[2]);
    assert.equal(new Set(seven.cards.map(c=>c.number)).size,7);
    assert.deepEqual(readingRef(displayReading(seven)),seven);
    assert.equal(seven.question,start.question);
    const cross=readingRef(expandReading(seven,'celtic'));
    assert.equal(cross.cards.length,10);
    assert.equal(new Set(cross.cards.map(c=>c.number)).size,10);
    for(const card of seven.cards)assert.deepEqual(cross.cards.find(c=>c.number===card.number),card);
    assert.deepEqual(cross.cards[0],start.cards[0]);
    assert.deepEqual(cross.cards[9],seven.cards[6]);
    assert.equal(drawTarot({spread:'celtic'}).cards.length,10);
    assert.throws(()=>expandReading(seven,'horseshoe'));
    assert.equal(readingRef({...three,cards:Array(3).fill(three.cards[0])}),null);
  }
});

test('one of seven orientation outcomes reverses a new card',t=>{
  let randomWord=0;
  t.mock.method(crypto,'getRandomValues',array=>{array[0]=randomWord;return array;});
  for(let i=0;i<14;i++){
    randomWord=i;
    assert.equal(drawTarot().cards[0].reversed,i%7===0);
  }
  randomWord=0;
  assert.equal(drawTarot({reversals:false}).cards[0].reversed,false);
});

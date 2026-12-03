import assert from 'node:assert/strict';
import {test} from 'node:test';
import {tarotDeck} from '../src/tarot.ts';
import {thothCorrespondence as lookup} from '../src/thoth.ts';

test('every displayed card resolves; the 22 trumps have distinct Hebrew letters',()=>{
  const all=tarotDeck.map(card=>lookup(card.name));
  assert.equal(all.length,78);
  assert.equal(new Set(all.slice(0,22).map(c=>c.attribution.split(' ')[0])).size,22);
  assert.deepEqual(lookup('Judgment'),lookup('The Aeon'));
  assert.equal(lookup('The Aeon').standardHebrew,300);
  assert.equal(lookup('The Aeon').symbol,'Fire');
  assert.equal(lookup('Emperor').standardHebrew,90);
  assert.equal(lookup('The Star').standardHebrew,5);
  assert.equal(lookup('Strength').atu,11);
  assert.equal(lookup('Justice').atu,8);
  assert.equal(lookup('Two of Wands').sephirah,'Chokmah');
  assert.equal(lookup('Page of Cups').rank,'Princess');
  assert.equal(lookup('Page of Cups').standardHebrew,undefined);
});

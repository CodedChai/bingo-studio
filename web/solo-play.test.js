import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { createSolo, toggleSolo, soloLines } from './solo-play.js';
const draft = (size=3, free=true) => ({title:'Card', size, free, theme:'ink', cells:Array(size*size).fill('A')});
test('solo free center counts, blank squares cannot be marked or complete a line', () => {
  const d=draft(); d.cells[0]=''; const card=createSolo(d);
  assert.equal(card.marks[4],true); toggleSolo(card,0); assert.equal(card.marks[0],false);
  toggleSolo(card,1); toggleSolo(card,2); assert.equal(soloLines(card).length,0);
  toggleSolo(card,3); toggleSolo(card,5); assert.equal(soloLines(card).length,1);
});
test('even cards have no free center and columns and diagonals count', () => {
  const card=createSolo(draft(4,false)); assert.equal(card.marks.filter(Boolean).length,0);
  for (const i of [0,4,8,12,5,10,15]) toggleSolo(card,i);
  assert.equal(soloLines(card).length,2);
});

test('stored solo data rejects malformed drafts and marks without normalizing', async () => {
  const { readSolo } = await import('./solo-play.js');
  const valid = draft();
  const envelope = (d, marks=Array(9).fill(false), version=1) => JSON.stringify({version,active:true,card:{draft:d,marks}});
  for (const bad of [null, {}, {...valid,size:99,cells:[]}, {...valid,cells:['x']}, {...valid,cells:[...valid.cells.slice(0,8),null]}]) {
    assert.throws(() => readSolo(envelope(bad)));
  }
  assert.throws(() => readSolo(envelope(valid, Array(9).fill(false), 2)));
  assert.throws(() => readSolo(envelope(valid, Array(8).fill(false))));
  assert.throws(() => readSolo(envelope(valid, Array(9).fill('false'))));
  assert.throws(() => readSolo(envelope(valid, Array(9).fill(false)))); // free center must be marked
  const blank={...valid,cells:['',...valid.cells.slice(1)]};
  const illegal=Array(9).fill(false); illegal[0]=illegal[4]=true;
  assert.throws(() => readSolo(envelope(blank,illegal)));
  const card=createSolo(valid); toggleSolo(card,0);
  assert.deepEqual(readSolo(JSON.stringify({version:1,active:true,card})),{card,active:true});
});

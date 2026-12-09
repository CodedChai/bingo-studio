import test from 'node:test';
import assert from 'node:assert/strict';
import { SavedCardStore,SAVED_CARDS_KEY,MAX_SAVED_CARDS } from './saved-cards.js';
const draft=(title='My card')=>({title,size:3,theme:'neon',free:false,cells:Array.from({length:9},(_,i)=>`Prediction ${i}`)});
function fixture(){let id=0,t=0;const data=new Map([['bingo-studio.draft.v1','original standalone draft']]);const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};return {data,storage,store:new SavedCardStore({storage:()=>storage,newId:()=>`card-${++id}`,now:()=>new Date(++t*1000).toISOString()})};}
test('saved copies preserve Unicode, theme, hidden center content and never write the autosave key',()=>{
  const f=fixture(),d=draft('🦊 café 日本語');d.free=true;d.cells[4]='Hidden center prediction';const original=structuredClone(d);
  const card=f.store.save({...d,roomId:'DO_NOT_STORE',session:'PRIVATE',marks:[true]},'My template');
  assert.deepEqual(card.draft,original);assert.equal(card.name,'My template');assert.equal(f.data.get('bingo-studio.draft.v1'),'original standalone draft');
  assert.equal(f.data.get(SAVED_CARDS_KEY).includes('DO_NOT_STORE'),false);assert.equal(f.data.get(SAVED_CARDS_KEY).includes('PRIVATE'),false);
  d.cells[0]='Changed';assert.deepEqual(f.store.list()[0].draft,original);const list=f.store.list();list[0].draft.cells[0]='Changed again';assert.deepEqual(f.store.list()[0].draft,original);
});
test('copies survive a new store instance and identical content deduplicates without overwriting its custom name',()=>{
  const f=fixture(),first=f.store.save(draft(),'Custom label');const again=f.store.save(draft());assert.equal(again.id,first.id);assert.equal(again.name,'Custom label');assert.equal(f.store.list().length,1);
  const fresh=new SavedCardStore({storage:()=>f.storage});assert.deepEqual(fresh.list(),f.store.list());
  const renamed=f.store.save(draft(),'Renamed');assert.equal(renamed.id,first.id);assert.equal(renamed.name,'Renamed');assert.equal(renamed.createdAt,first.createdAt);
});
test('distinct cards remain independent and removal affects only the chosen saved copy',()=>{
  const f=fixture(),a=f.store.save(draft('First')),b=f.store.save(draft('Second'));f.store.remove(a.id);assert.deepEqual(f.store.list().map(c=>c.id),[b.id]);assert.equal(f.data.get('bingo-studio.draft.v1'),'original standalone draft');
});
test('invalid or unsupported stored data is not silently reset or overwritten',()=>{
  for(const raw of ['{broken',JSON.stringify({version:2,cards:[]}),JSON.stringify({version:1,cards:[{id:'bad'}]})]){
    const f=fixture();f.data.set(SAVED_CARDS_KEY,raw);assert.throws(()=>f.store.list(),/read|format|saved cards/i);assert.throws(()=>f.store.save(draft()),/read|format|saved cards/i);assert.equal(f.data.get(SAVED_CARDS_KEY),raw);
  }
});
test('storage denial and quota failures never mutate previously saved cards',()=>{
  const f=fixture();f.store.save(draft());const before=f.data.get(SAVED_CARDS_KEY);
  f.storage.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};assert.throws(()=>f.store.save(draft('Second')),/Full/);assert.equal(f.data.get(SAVED_CARDS_KEY),before);
  const denied=new SavedCardStore({storage:()=>{throw new DOMException('Denied','SecurityError');}});assert.throws(()=>denied.list(),/Denied/);
});
test('saved-card names obey Unicode limits and the bounded library still allows updating an existing copy',()=>{
  const f=fixture();const card=f.store.save(draft(),'🦊'.repeat(120));assert.equal(Array.from(card.name).length,100);
  for(let i=1;i<MAX_SAVED_CARDS;i++)f.store.save(draft(`Card ${i}`));assert.equal(f.store.list().length,MAX_SAVED_CARDS);
  assert.throws(()=>f.store.save(draft('Overflow')),/full|limit|maximum/i);assert.equal(f.store.save(draft(),'Existing').id,card.id);
});

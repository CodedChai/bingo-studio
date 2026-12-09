import test from 'node:test';
import assert from 'node:assert/strict';
import { changeGrid } from './editor.js';
import { emptyDraft } from './core.js';
for(const [size,free,capacity] of [[3,false,9],[3,true,8],[4,true,16]]){
  test(`explicit trim keeps the first ${capacity} entries for ${size}x${size}, free=${free}, without changing the source`,()=>{
    const draft={...emptyDraft(),title:'夏のカード 🦊',theme:'neon',free,cells:Array.from({length:25},(_,i)=>`Entry ${i+1} 🦊`)};
    const before=structuredClone(draft),next=changeGrid(draft,size,{trim:true});
    assert.deepEqual(next.cells.filter(Boolean),draft.cells.slice(0,capacity));
    assert.equal(next.size,size);assert.equal(next.free,free&&size%2===1);
    if(next.free)assert.equal(next.cells[4],'');
    assert.equal(next.title,draft.title);assert.equal(next.theme,draft.theme);assert.deepEqual(draft,before);
    assert.throws(()=>changeGrid(draft,size),error=>error.code==='grid_overflow');
    assert.throws(()=>changeGrid(draft,size,{trim:'false'}),error=>error.code==='grid_overflow');
  });
}
test('trim skips blank entries but preserves nonblank spacing and duplicates in reading order',()=>{
  const draft={...emptyDraft(),cells:['','  ',...Array.from({length:23},(_,i)=>i<2?' Duplicate ':`Entry ${i}`)]};
  assert.deepEqual(changeGrid(draft,3,{trim:true}).cells,draft.cells.filter(s=>s.trim()).slice(0,9));
  assert.throws(()=>changeGrid(draft,2,{trim:true}),RangeError);
});

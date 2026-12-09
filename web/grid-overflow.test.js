import test from 'node:test';
import assert from 'node:assert/strict';
import { changeGrid } from './editor.js';
test('only prediction overflow is marked as a save-and-start-new decision',()=>{
  const draft={title:'Full',size:5,theme:'ink',free:false,cells:Array(25).fill('Prediction')};
  assert.throws(()=>changeGrid(draft,3),error=>error instanceof RangeError && error.code==='grid_overflow');
  assert.throws(()=>changeGrid(draft,2),error=>error instanceof RangeError && error.code!=='grid_overflow');
});

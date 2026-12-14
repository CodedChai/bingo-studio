import test from 'node:test';
import assert from 'node:assert/strict';
import { createUIMotion,motionPreset } from './ui-motion.ts';
function element(): any{const calls=[];return {calls,animate(frames,options){let resolve,reject;const animation={cancelled:0,finished:new Promise((a,b)=>{resolve=a;reject=b;}),cancel(){this.cancelled++;reject(new Error('cancelled'));},finish(){resolve();}};calls.push({frames,options,animation});return animation;}};}
test('reduced motion and missing animation support remain static',()=>{
 const e=element(),motion=createUIMotion({reduced:()=>true});assert.equal(motion.play(e,'dialog'),undefined);assert.equal(e.calls.length,0);motion.dispose();
 assert.equal(createUIMotion({reduced:()=>false}).play({},'dialog'),undefined);
});
test('dialog entrance preserves individual translate used for viewport centering',()=>{
 const e=element(),motion=createUIMotion({reduced:()=>false});motion.play(e,'dialog');assert.equal(e.calls.length,1);const {frames,options,animation}=e.calls[0];assert.equal(animation.id,'studio-dialog');assert.ok(options.duration<=240);assert.equal(frames.at(-1).opacity,1);assert.ok(frames.every(f=>!Object.hasOwn(f,'translate')));motion.dispose();
});
test('card and toast effects never replace the existing rotate or centering transform',()=>{
 for(const kind of ['card','toast','square-done']){const p=motionPreset(kind);assert.ok(p.frames.every(f=>!Object.hasOwn(f,'transform')));assert.ok(p.options.duration<=260);}
 assert.equal(motionPreset('unknown'),null);
});
test('square transitions are directional and finish in an unshifted state',()=>{
 const next=motionPreset('square',1),prev=motionPreset('square',-1);assert.notEqual(next.frames[0].transform,prev.frames[0].transform);assert.equal(next.frames.at(-1).transform,'translateX(0px)');
});
test('repeated effects cancel their predecessor without leaving styles or promises behind',async()=>{
 const e=element(),motion=createUIMotion({reduced:()=>false});motion.play(e,'dialog');motion.play(e,'dialog');assert.equal(e.calls[0].animation.cancelled,1);assert.equal(e.calls[1].options.fill,'none');e.calls[1].animation.finish();await Promise.resolve();motion.dispose();assert.equal(e.calls[1].animation.cancelled,0);
});
test('runtime reduced-motion preference cancels running effects and disposal removes its listener',async()=>{
 const preference=new EventTarget();preference.matches=false;const e=element(),motion=createUIMotion({preference});motion.play(e,'dialog');preference.matches=true;preference.dispatchEvent(new Event('change'));assert.equal(e.calls[0].animation.cancelled,1);motion.play(e,'dialog');assert.equal(e.calls.length,1);motion.dispose();await Promise.resolve();
});

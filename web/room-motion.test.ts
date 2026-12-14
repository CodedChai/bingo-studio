import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomMotion } from './room-motion.ts';
const snap=(roundId: any='r1',marks=[false,false,false],winningLines=[]): any=>({room:{id:'room',roundId},you:{playerId:'me'},players:[{id:'me',card:{marks,winningLines}}]});
test('initial/reconnect snapshot silent, marks and new lines animate once, reduced motion static',()=>{
  let reduced=false; const events=[];const m=new RoomMotion({reduced:()=>reduced,emit:e=>events.push(e)});
  m.snapshot(snap('r1',[false,true,true]),{initial:true}); assert.equal(events.length,0);
  m.snapshot(snap('r1',[false,true,true],[])); m.snapshot(snap('r1',[true,true,true],[[0,1,2]]));
  assert.deepEqual(events.map(e=>e.kind),['mark','line']);
  m.snapshot(snap('r1',[false,true,true],[])); reduced=true; m.snapshot(snap('r1',[true,true,true],[[0,1,2]]));
  assert.equal(events.at(-1).animate,false); assert.equal(events.filter(e=>e.kind==='line').length,1);
  m.snapshot(snap('r2',[true,true,true],[[0,1,2]]),{initial:true}); assert.equal(events.filter(e=>e.kind==='line').length,1);
});
test('bingo needs a server achievement, dedupes id and player/round including reconnect spam',()=>{
  const events=[];const m=new RoomMotion({reduced:()=>true,emit:e=>events.push(e)});m.snapshot(snap());
  const event={id:'award',roundId:'r1',playerId:'me',kind:'first_bingo'};
  m.achievement(event);m.achievement(event);m.snapshot(snap(),{initial:true});m.achievement({...event,id:'duplicate'});
  m.achievement({...event,id:'other',playerId:'friend'});m.achievement({...event,id:'old',roundId:'old'});
  assert.deepEqual(events.map(e=>[e.kind,e.own,e.animate]),[['bingo',true,false],['bingo',false,false]]);
  m.snapshot(snap('r2'),{initial:true});m.achievement({...event,roundId:'r2'});assert.equal(events.length,3);
});
test('an already awarded bingo in an initial snapshot never celebrates after reconnect',()=>{
  const events=[],m=new RoomMotion({emit:e=>events.push(e)}),initial=snap();initial.players[0].card.bingoAwarded=true;
  m.snapshot(initial,{initial:true});m.achievement({id:'late',roundId:'r1',playerId:'me',kind:'first_bingo'});
  assert.equal(events.length,0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomClient, RoomDraftSync, roomRequest, parseRoomRoute } from './room-client.ts';
const copy = x => JSON.parse(JSON.stringify(x));
// Partial protocol fixtures and socket/fetch fakes are typed loosely on purpose.
const snapshot = (revision = 0, roundId: any = 'round1'): any => ({protocolVersion:1, room:{id:'room1',code:'TEST',roundId,revision,phase:'lobby'},players:[{id:'me',card:{revision,draft:{title:'',size:3,free:false,theme:'ink',cells:Array(9).fill('a')}}}],you:{playerId:'me'}});
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  let server = snapshot(), seq = 0;
  const sockets: any[] = [], timers: any[] = [], statuses: any[] = [], requests: any[] = [];
  const client = new RoomClient({code:'TEST', opId:()=>`op${++seq}`, random:()=>0,
    fetch:async (url,options) => {requests.push([url,options]);if(url.endsWith('/commands')) throw new Error('Offline');return {ok:true,json:async()=>({snapshot:copy(server)})};},
    socketFactory:url=>{const ws={url,readyState:0,sent:[],send(data){this.sent.push(JSON.parse(data));},close(){this.readyState=3;}};sockets.push(ws);return ws;},
    setTimer:fn=>{timers.push(fn);return fn;},clearTimer:()=>{},onStatus:s=>statuses.push(s)});
  return {client,sockets,timers,statuses,requests,setServer:s=>server=s,
    open(){const ws=sockets.at(-1);ws.readyState=1;ws.onopen();return ws;},
    message(data){sockets.at(-1).onmessage({data:JSON.stringify(data)});}};
}
test('default browser timers retain the Window/global receiver',()=>{
  const originalSet=globalThis.setTimeout,originalClear=globalThis.clearTimeout;
  globalThis.setTimeout=function(){if(this!==globalThis)throw new TypeError('Illegal invocation: browser timer receiver');return 17;};
  globalThis.clearTimeout=function(){if(this!==globalThis)throw new TypeError('Illegal invocation: browser timer receiver');};
  try {
    const client=new RoomClient({code:'TEST',baseURL:'http://localhost/',socketFactory:()=>({close(){}})});
    client.snapshot=snapshot();client.connect();
    const sync=new RoomDraftSync(client);sync.edit(snapshot().players[0].card.draft);sync.dispose();client.stop();
  } finally {globalThis.setTimeout=originalSet;globalThis.clearTimeout=originalClear;}
});

test('same-origin requests include cookies and report real service failures',async()=>{
  let options;
  await roomRequest('/api/rooms/TEST',{method:'POST',body:{token:'private'}},async(url,o)=>{options=o;return {ok:true,json:async()=>({})};});
  assert.equal(options.credentials,'same-origin'); assert.equal(options.body,'{"token":"private"}');
  await assert.rejects(roomRequest('/api/rooms/TEST',{},async()=>({ok:false,status:503,json:async()=>({error:{code:'unavailable',message:'Try again'}})})),/Try again/);
});
test('routes only accept bounded codes and scrub recovery capture separately from token use',()=>{
  assert.deepEqual(parseRoomRoute('#/room/tga2027'),{code:'TGA2027',token:null});
  assert.deepEqual(parseRoomRoute('#/recover/TEST/secret_123'),{code:'TEST',token:'secret_123'});
  assert.equal(parseRoomRoute('#/room/../../evil'),null);
  assert.equal(parseRoomRoute('#/recover/TEST/x/extra'),null);
});
test('only correlated durable ack resolves and serial card guards advance through own acknowledgements',async()=>{
  const f=fixture(); await f.client.start(); const ws=f.open();
  let saved=false;
  const first=f.client.command('set_mark',{index:0,value:true}).then(()=>saved=true);
  const second=f.client.command('set_mark',{index:1,value:true});
  await tick(); assert.equal(ws.sent.length,1); assert.equal(ws.sent[0].payload.expectedCardRevision,0);
  f.message({type:'snapshot',snapshot:snapshot(1)}); await tick(); assert.equal(saved,false);
  f.message({type:'ack',opId:'wrong',snapshot:snapshot(1)}); await tick(); assert.equal(saved,false);
  f.message({type:'ack',opId:ws.sent[0].opId,snapshot:snapshot(1)}); await first; await tick();
  assert.equal(ws.sent.length,2); assert.equal(ws.sent[1].payload.expectedCardRevision,1);
  f.message({type:'ack',opId:ws.sent[1].opId,snapshot:snapshot(2)}); await second; f.client.stop();
});
test('unsent implicit card commands retain action-time guards after a remote snapshot',async()=>{
  const f=fixture();await f.client.start(snapshot(1));
  const pending=f.client.command('set_mark',{index:0,value:true});
  f.message({type:'snapshot',snapshot:snapshot(5)});
  const ws=f.open();
  assert.equal(ws.sent[0].payload.expectedCardRevision,1);
  const rejected=assert.rejects(pending,error=>error.code==='stale_card');
  f.message({type:'error',opId:ws.sent[0].opId,error:{code:'stale_card',message:'Review changed card'},snapshot:snapshot(5)});
  await rejected;f.client.stop();
});
test('an older own ACK advances queued implicit guards by one without using a newer remote snapshot',async()=>{
  const f=fixture();await f.client.start(snapshot(1));const ws=f.open();
  const first=f.client.command('set_mark',{index:0,value:true});
  const second=f.client.command('set_mark',{index:1,value:true});
  const third=f.client.command('change_theme',{theme:'sea'});
  f.message({type:'snapshot',snapshot:snapshot(5)});
  f.message({type:'ack',opId:ws.sent[0].opId,snapshot:snapshot(2)});await first;
  assert.equal(f.client.snapshot.room.revision,5);
  assert.equal(ws.sent[1].payload.expectedCardRevision,2);
  const rejected=assert.rejects(second,error=>error.code==='stale_card');
  f.message({type:'error',opId:ws.sent[1].opId,error:{code:'stale_card',message:'Review changed card'},snapshot:snapshot(5)});
  await rejected;
  assert.equal(ws.sent[2].payload.expectedCardRevision,2,'a rejection cannot advance the remaining guards');
  f.message({type:'ack',opId:ws.sent[2].opId,snapshot:snapshot(3)});await third;f.client.stop();
});
test('own serial acknowledgements advance only matching unsent implicit guards, preserving explicit guards',async()=>{
  const f=fixture();await f.client.start(snapshot(1));const ws=f.open();
  const first=f.client.command('set_mark',{index:0,value:true});
  const second=f.client.command('set_mark',{index:1,value:true});
  const third=f.client.command('set_mark',{index:2,value:true});
  const explicit=f.client.command('change_theme',{theme:'sea',expectedCardRevision:1});
  f.message({type:'ack',opId:ws.sent[0].opId,snapshot:snapshot(2)});await first;
  assert.equal(ws.sent[1].payload.expectedCardRevision,2);
  f.message({type:'ack',opId:ws.sent[1].opId,snapshot:snapshot(3)});await second;
  assert.equal(ws.sent[2].payload.expectedCardRevision,3);
  f.message({type:'ack',opId:ws.sent[2].opId,snapshot:snapshot(4)});await third;
  assert.equal(ws.sent[3].payload.expectedCardRevision,1);
  const rejected=assert.rejects(explicit,/stale/i);
  f.message({type:'error',opId:ws.sent[3].opId,error:{code:'stale_card',message:'Stale card'},snapshot:snapshot(4)});
  await rejected;f.client.stop();
});
test('a queued action based on a remote snapshot is not advanced by an older own ACK',async()=>{
  const f=fixture();await f.client.start(snapshot(1));const ws=f.open();
  const first=f.client.command('set_mark',{index:0,value:true});
  f.message({type:'snapshot',snapshot:snapshot(5)});
  const second=f.client.command('set_mark',{index:1,value:true});
  f.message({type:'ack',opId:ws.sent[0].opId,snapshot:snapshot(2)});await first;
  assert.equal(ws.sent[1].payload.expectedCardRevision,5);
  f.message({type:'ack',opId:ws.sent[1].opId,snapshot:snapshot(6)});await second;f.client.stop();
});
test('a duplicate retry ACK with advanced card state never rebases queued changes',async()=>{
  const f=fixture();await f.client.start(snapshot(1));let ws=f.open();
  const first=f.client.command('set_mark',{index:0,value:true});
  const second=f.client.command('set_mark',{index:1,value:true});
  const original=copy(ws.sent[0]);
  ws.onclose();await tick();f.setServer(snapshot(5));await f.client.reconnect();ws=f.open();await tick();
  assert.deepEqual(ws.sent[0],original);
  f.message({type:'ack',opId:original.opId,snapshot:snapshot(5)});await first;
  assert.equal(ws.sent[1].payload.expectedCardRevision,1);
  const rejected=assert.rejects(second,/stale/i);
  f.message({type:'error',opId:ws.sent[1].opId,error:{code:'stale_card',message:'Stale card'},snapshot:snapshot(5)});
  await rejected;f.client.stop();
});
for(const ackRevision of [2,5]) test(`HTTP ACK at revision ${ackRevision} advances guards only for a one-step own mutation`,async()=>{
  const f=fixture();await f.client.start(snapshot(1));const ws=f.open();
  const first=f.client.command('set_mark',{index:0,value:true});
  const second=f.client.command('set_mark',{index:1,value:true});
  const original=copy(ws.sent[0]),requests=[];let complete;
  f.client.fetch=async(url,options)=>{
    requests.push(JSON.parse(options.body));
    return new Promise(resolve=>{complete=()=>resolve({ok:true,json:async()=>({snapshot:snapshot(ackRevision)})});});
  };
  ws.onclose();await tick();assert.deepEqual(requests[0],original);
  complete();await first;await tick();
  assert.equal(requests[1].payload.expectedCardRevision,ackRevision===2?2:1);
  complete();await second;f.client.stop();
});
test('unsent action-time guards reject a reset round or replaced room',async()=>{
  for(const replacement of [snapshot(5,'round2'),{...snapshot(5),room:{...snapshot(5).room,id:'room2'}}]) {
    const f=fixture();await f.client.start(snapshot(1));
    const pending=f.client.command('set_mark',{index:0,value:true});
    const rejected=assert.rejects(pending,/room|round|changed/i);
    f.message({type:'snapshot',snapshot:replacement});const ws=f.open();
    await rejected;assert.equal(ws.sent.length,0);f.client.stop();
  }
});
test('reconnect fetches a fresh snapshot and retries exact envelope for idempotent acknowledgement',async()=>{
  const f=fixture(); await f.client.start(); let ws=f.open();
  const pending=f.client.command('set_mark',{index:0,value:true}); await tick(); const original=copy(ws.sent[0]);
  ws.onclose(); f.setServer(snapshot(1)); await f.client.reconnect(); ws=f.open(); await tick();
  assert.equal(f.requests.filter(([url])=>!url.endsWith('/commands')).length,2); assert.deepEqual(ws.sent[0],original);
  f.message({type:'ack',opId:original.opId,snapshot:snapshot(1)}); await pending; f.client.stop();
});
test('queued command from an old round is rejected instead of applied to a reset card',async()=>{
  const f=fixture(); await f.client.start(); f.open(); const p=f.client.command('set_ready',{ready:true});
  const q=f.client.command('set_mark',{index:0,value:true}); const rejected=assert.rejects(q,/round|changed/i);
  await tick(); f.message({type:'ack',opId:'op1',snapshot:snapshot(1,'round2')}); await p; await rejected; f.client.stop();
});
test('older snapshots cannot overwrite newer room state',async()=>{
  const f=fixture(); await f.client.start(); f.open(); f.message({type:'snapshot',snapshot:snapshot(8)}); f.message({type:'snapshot',snapshot:snapshot(2)});
  assert.equal(f.client.snapshot.room.revision,8); f.client.stop();
});
test('pending draft survives stale error and newer local typing survives an earlier ack',async()=>{
  let resolve, reject, calls=[];
  const client={snapshot:snapshot(),command(type,payload){calls.push([type,copy(payload)]);return new Promise((a,b)=>{resolve=a;reject=b;});}};
  const sync=new RoomDraftSync(client,{setTimer:()=>0,clearTimer:()=>{}});
  const a=copy(snapshot().players[0].card.draft); a.cells[0]='first'; sync.edit(a); const saving=sync.flush(); await tick();
  const b=copy(a); b.cells[0]='newer'; sync.edit(b); resolve({snapshot:snapshot(1)}); await tick();
  assert.equal(sync.pending.cells[0],'newer'); assert.equal(calls.length,2);
  reject(Object.assign(new Error('Changed on another device'),{code:'stale_card',snapshot:snapshot(2)}));
  await assert.rejects(saving,/another device/); assert.equal(sync.pending.cells[0],'newer'); assert.ok(sync.conflict);
  assert.throws(()=>sync.edit(a),/review/i); sync.review('server'); assert.equal(sync.pending,null);
});
test('drafts clear only after ack and failed saves stay reviewable',async()=>{
  const client={snapshot:snapshot(),command:async()=>{throw Object.assign(new Error('Conflict'),{code:'conflict'});}};
  const sync=new RoomDraftSync(client,{setTimer:()=>0,clearTimer:()=>{}}); const draft=snapshot().players[0].card.draft;
  sync.edit(draft); await assert.rejects(sync.flush(),/Conflict/); assert.deepEqual(sync.pending,draft);
  sync.review('reapply'); client.command=async()=>({snapshot:snapshot(1)}); await sync.flush(); assert.equal(sync.pending,null);
});
test('offline draft retains edit-time revision instead of silently overwriting a different device',async()=>{
  let payload;
  const client={snapshot:snapshot(1),command:async(type,p)=>{payload=p;return {snapshot:snapshot(3)};}};
  const sync=new RoomDraftSync(client,{setTimer:()=>0,clearTimer:()=>{}});
  sync.edit(snapshot().players[0].card.draft);client.snapshot=snapshot(2);await sync.flush();
  assert.equal(payload.expectedCardRevision,1);
});
test('HTTP fallback sends real envelopes with cookies and only saves after a server response',async()=>{
  let complete,requestOptions;
  const f=fixture();await f.client.start();
  f.client.fetch=async(url,options)=>{requestOptions=options;return new Promise(resolve=>complete=()=>resolve({ok:true,json:async()=>({snapshot:snapshot(1)})}));};
  f.sockets[0].onerror();let saved=false;
  const pending=f.client.command('set_ready',{ready:true}).then(()=>saved=true);await tick();
  assert.equal(saved,false);assert.equal(requestOptions.credentials,'same-origin');
  const envelope=JSON.parse(requestOptions.body);assert.equal(envelope.type,'set_ready');assert.equal(envelope.payload.expectedCardRevision,0);
  complete();await pending;assert.equal(f.client.snapshot.room.revision,1);assert.equal(f.statuses.at(-1),'http-saved');f.client.stop();
});
test('recovery capture scrubs valid and malformed secrets synchronously before callers redeem',async()=>{
  const { captureRoomRoute }=await import('./room-client.ts');
  const calls=[];const route=captureRoomRoute('https://example.test/sub/?view=card#/recover/TEST/private_123',url=>calls.push(url));
  assert.deepEqual(calls,['https://example.test/sub/?view=card#/room/TEST']);assert.equal(route.token,'private_123');
  assert.equal(captureRoomRoute('https://example.test/#/recover/TEST/private/extra',url=>calls.push(url)),null);
  assert.equal(calls.at(-1),'https://example.test/');
  assert.deepEqual(captureRoomRoute('https://example.test/#/RECOVER/TEST/private_123',url=>calls.push(url)),{code:'TEST',token:'private_123'});
  assert.equal(calls.at(-1),'https://example.test/#/room/TEST');
  const count=calls.length;
  assert.deepEqual(captureRoomRoute('https://example.test/#/room/TEST',url=>calls.push(url)),{code:'TEST',token:null});
  assert.equal(calls.length,count,'ordinary room routes do not rewrite history');
});
test('card conflicts reject the correlated promise and never report Saved',async()=>{
  const f=fixture();await f.client.start();const ws=f.open();
  const pending=f.client.command('save_card',{draft:snapshot().players[0].card.draft,expectedCardRevision:0});
  const rejected=assert.rejects(pending,error=>error.code==='stale_card' && error.snapshot.room.revision===3);
  f.message({type:'error',opId:ws.sent[0].opId,error:{code:'stale_card',message:'Review changed card'},snapshot:snapshot(3)});
  await rejected;assert.equal(f.statuses.at(-1),'Review changed card');f.client.stop();
});

for(const ack of [snapshot(2),snapshot(1,'round2')]) test(`newer draft remains reviewable after a duplicate ACK at card ${ack.players[0].card.revision}/${ack.room.roundId}`,async()=>{
  const f=fixture();await f.client.start();const ws=f.open();
  const sync=new RoomDraftSync(f.client,{setTimer:()=>0,clearTimer:()=>{}});
  const first=copy(snapshot().players[0].card.draft);first.cells[0]='First saved text';
  sync.edit(first);const saving=sync.flush().catch(error=>error);
  const pending=copy(first);pending.cells[0]='Newer unsaved text';sync.edit(pending);
  try {
    f.message({type:'ack',opId:ws.sent[0].opId,snapshot:ack});await tick();
    assert.equal(ws.sent.length,1,'a duplicate ACK must not silently rebase and transmit newer pending work');
    assert.equal((await saving).code,'stale_card');
    assert.deepEqual(sync.pending,pending);assert.ok(sync.conflict);
  } finally {sync.dispose();f.client.stop();await saving;}
});
test('a duplicate ACK may clear the acknowledged copy when there was no newer local typing',async()=>{
  const f=fixture();await f.client.start();const ws=f.open();
  const sync=new RoomDraftSync(f.client,{setTimer:()=>0,clearTimer:()=>{}});
  sync.edit(snapshot().players[0].card.draft);const saving=sync.flush();
  f.message({type:'ack',opId:ws.sent[0].opId,snapshot:snapshot(3)});await saving;
  assert.equal(sync.pending,null);assert.equal(sync.conflict,null);sync.dispose();f.client.stop();
});
test('resume resyncs at once when offline or after a long absence, but not after a quick tab switch',async()=>{
  const f=fixture(); await f.client.start(); f.open();
  const snapshotFetches=()=>f.requests.filter(([url])=>!url.endsWith('/commands')).length;
  assert.equal(snapshotFetches(),1);
  f.client.resume({awayMs:2000}); await tick();
  assert.equal(snapshotFetches(),1,'a connected socket after a short absence is kept');
  f.client.resume({awayMs:60000}); await tick();
  assert.equal(snapshotFetches(),2,'a long absence rebuilds the connection even if it looks open');
  assert.equal(f.sockets.length,2);
  f.sockets.at(-1).onclose(); assert.ok(f.client.attempt>0);
  f.client.resume(); await tick();
  assert.equal(snapshotFetches(),3,'offline skips the backoff wait');
  assert.equal(f.client.attempt,0);
  f.client.stop(); f.client.resume({awayMs:Infinity}); await tick();
  assert.equal(snapshotFetches(),3,'a stopped client stays stopped');
});

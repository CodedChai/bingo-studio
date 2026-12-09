import {test,expect,request} from '@playwright/test';
test('loopback room records and resets winning order', async ({baseURL}) => {
  expect(new URL(baseURL).hostname).toBe('127.0.0.1');
  const a=await request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL}}), b=await request.newContext({baseURL,extraHTTPHeaders:{origin:baseURL}});
  const code=crypto.randomUUID().replaceAll('-','').slice(0,10).toUpperCase();
  const draft={title:'Round',size:3,free:true,theme:'ink',cells:Array(9).fill('Prediction')};
  let sa,sb;
  const call=async(ctx,type,payload,s)=>{const r=await ctx.post(`/api/rooms/${code}/commands`,{data:{opId:crypto.randomUUID(),roomId:s.room.id,roundId:s.room.roundId,type,payload}});expect(r.status()).toBe(200);return (await r.json()).snapshot;};
  try {
    const created=await a.post('/api/rooms',{data:{code,name:'Order test',playerName:'Host',size:3,free:true,draft}});expect(created.status()).toBe(201);sa=(await created.json()).snapshot;
    const joined=await b.post(`/api/rooms/${code}/join`,{data:{playerName:'Guest',draft}});expect(joined.status()).toBe(200);sb=(await joined.json()).snapshot;
    sa=await call(a,'set_phase',{phase:'live'},sa);
    for(const [ctx,which] of [[b,'guest'],[a,'host']]) for(let i=0;i<3;i++) {
      let s=which==='guest'?sb:sa; s=await call(ctx,'set_mark',{index:i,value:true,expectedCardRevision:i},s);if(which==='guest')sb=s;else sa=s;
    }
    expect(sa.standings.places.map(p=>p.name)).toEqual(['Guest','Host']);
    const read=await b.get(`/api/rooms/${code}`);expect((await read.json()).snapshot.standings).toEqual(sa.standings);
    sb=await call(b,'set_mark',{index:2,value:false,expectedCardRevision:3},sb);
    sb=await call(b,'set_mark',{index:2,value:true,expectedCardRevision:4},sb);
    expect(sb.standings).toEqual(sa.standings);
    sa=await call(a,'set_phase',{phase:'lobby',confirmReset:true},sa);expect(sa.standings.places).toEqual([]);
  } finally {
    if(sa) await call(a,'delete_room',{confirm:true},sa).catch(()=>{});
    await a.dispose();await b.dispose();
  }
});

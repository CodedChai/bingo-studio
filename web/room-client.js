// Deliberately renderer/font independent. Cookies are the only session storage.
const clone = value => JSON.parse(JSON.stringify(value));
const cardCommands = new Set(['save_card','set_ready','set_mark','change_theme']);
export const ownPlayer = snapshot => snapshot?.players.find(p => p.id === snapshot.you.playerId);
export function parseRoomRoute(hash) {
  const match = /^#\/(room|recover)\/([a-z0-9]{4,12})(?:\/([A-Za-z0-9_-]{1,512}))?$/i.exec(hash);
  if (!match || (match[1].toLowerCase() === 'recover') !== !!match[3]) return null;
  return {code:match[2].toUpperCase(),token:match[3] || null};
}
export function captureRoomRoute(href,replace) {
  const url=new URL(href),route=parseRoomRoute(url.hash);
  // Scrub even malformed recovery URLs before callers perform any async work.
  if(/^#(?:\/|%2f)recover/i.test(url.hash)) {
    url.hash=route?.token?`/room/${route.code}`:'';
    replace(url.href);
  }
  return route;
}
export async function roomRequest(path, {method='GET',body} = {}, fetcher=globalThis.fetch) {
  let response;
  try {
    response = await fetcher(path,{method,credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json',...(body === undefined ? {} : {'Content-Type':'application/json'})},...(body === undefined ? {} : {body:JSON.stringify(body)})});
  } catch { throw Object.assign(new Error('Room service unavailable. Your standalone card is safe; try again when online.'),{code:'network'}); }
  let data;
  try { data = await response.json(); } catch { throw Object.assign(new Error('Room service unavailable. Try again later.'),{code:'unavailable',status:response.status}); }
  if (!response.ok) throw Object.assign(new Error(data.error?.message || 'Room request failed.'),{code:data.error?.code,status:response.status,snapshot:data.snapshot});
  return data;
}
export class RoomClient {
  constructor({code,fetch=globalThis.fetch,socketFactory=url=>new WebSocket(url),baseURL=globalThis.location?.href || 'http://localhost/',opId=()=>globalThis.crypto.randomUUID(),setTimer=(fn,delay)=>globalThis.setTimeout(fn,delay),clearTimer=id=>globalThis.clearTimeout(id),random=Math.random,onSnapshot=()=>{},onStatus=()=>{},onAchievement=()=>{},onDeleted=()=>{}}) {
    Object.assign(this,{code,fetch,socketFactory,baseURL,opId,setTimer,clearTimer,random,onSnapshot,onStatus,onAchievement,onDeleted});
    this.queue=[];this.snapshot=null;this.stopped=false;this.attempt=0;this.connected=false;this.fallback=false;this.generation=0;
  }
  get pending() { return this.queue.length > 0; }
  status(value) { this.onStatus(value); }
  accept(snapshot,initial=false) {
    if (!snapshot || snapshot.protocolVersion !== 1) throw new Error('Unsupported room protocol. Reload to update.');
    if(this.snapshot && snapshot.room.id===this.snapshot.room.id && snapshot.room.revision<this.snapshot.room.revision) return;
    this.snapshot=snapshot;this.onSnapshot(snapshot,{initial});
  }
  async start(snapshot) {
    this.stopped=false;
    if(snapshot) this.accept(snapshot,true);
    else this.accept((await this.request('')).snapshot,true);
    this.connect();
  }
  request(suffix,options) {return roomRequest(`/api/rooms/${this.code}${suffix}`,options,this.fetch);}
  connect() {
    if(this.stopped) return;
    const generation=++this.generation;
    const url=new URL(`/api/rooms/${this.code}/live`,this.baseURL);url.protocol=url.protocol==='https:'?'wss:':'ws:';
    let socket;
    try { socket=this.socketFactory(url.href); } catch { this.offline(generation);return; }
    this.socket=socket;this.awaitingInitialSnapshot=true;
    if(!this.fallback) this.status('connecting');
    this.clearTimer(this.connectTimer);
    this.connectTimer=this.setTimer(()=>{if(generation===this.generation && !this.connected){this.offline(generation);socket.close();}},10000);
    socket.onopen=()=>{
      if(this.stopped || generation!==this.generation) return;
      this.clearTimer(this.connectTimer);this.connected=true;this.fallback=false;this.attempt=0;this.status(this.pending?'saving':'connected');this.pump();
    };
    socket.onmessage=event=>{
      if(this.stopped || generation!==this.generation) return;
      try {this.receive(JSON.parse(event.data));} catch {this.status('Room update could not be read. Reconnecting…');this.offline(generation);socket.close();}
    };
    socket.onclose=()=>this.offline(generation);
    socket.onerror=()=>{this.offline(generation);socket.close();};
  }
  offline(generation,allowHTTP=true) {
    if(this.stopped || generation!==this.generation) return;
    this.clearTimer(this.connectTimer);this.connected=false;this.fallback=true;
    if(this.queue[0] && !this.queue[0].httpPending) this.queue[0].sent=false;
    this.clearTimer(this.ackTimer);this.clearTimer(this.reconnectTimer);
    this.status('offline');
    const delay=Math.min(30000,500*2**Math.min(this.attempt++,6))*(.8+this.random()*.4);
    this.reconnectTimer=this.setTimer(()=>this.reconnect().catch(()=>{}),delay);
    if(allowHTTP) this.pump();
  }
  // Called when the page becomes visible or the device comes back online.
  // Phones suspend sockets in the background (often without a close event),
  // so skip any backoff wait and resync now. After a long absence, rebuild the
  // connection even if it still looks open: it is often silently dead.
  resume({awayMs=0}={}) {
    if(this.stopped || !this.snapshot) return;
    if(this.connected && awayMs<15000) return;
    this.attempt=0;
    this.reconnect().catch(()=>{});
  }
  async reconnect() {
    if(this.stopped) return;
    this.clearTimer(this.reconnectTimer);this.clearTimer(this.connectTimer);this.clearTimer(this.ackTimer);
    const generation=++this.generation;this.socket?.close();this.connected=false;
    if(this.queue[0] && !this.queue[0].httpPending) this.queue[0].sent=false;
    try {
      const data=await this.request('');
      if(this.stopped || generation!==this.generation) return;
      this.accept(data.snapshot,true);this.status('http');this.connect();this.pump();
    } catch(error) {
      if(this.stopped || generation!==this.generation) return;
      if([401,403,404,410].includes(error.status)) {this.failAll(error);this.status(error.message);return;}
      this.offline(generation);
    }
  }
  command(type,payload={},guard=this.snapshot?.room) {
    if(this.stopped || !this.snapshot) return Promise.reject(new Error('Open a room before making changes.'));
    if(this.queue.length>=100) return Promise.reject(new Error('Too many pending changes. Wait for the room to reconnect.'));
    return new Promise((resolve,reject)=>{
      const implicitCardGuard=cardCommands.has(type) && !Object.hasOwn(payload,'expectedCardRevision');
      payload=clone(payload);
      if(implicitCardGuard) payload.expectedCardRevision=ownPlayer(this.snapshot)?.card?.revision;
      this.queue.push({type,payload,implicitCardGuard,roomId:guard.id,roundId:guard.roundId,resolve,reject,sent:false});
      this.status(this.connected?'saving':this.fallback?'http-saving':'offline');this.pump();
    });
  }
  pump() {
    if((!this.connected && !this.fallback) || !this.queue.length || this.queue[0].sent || this.stopped) return;
    const operation=this.queue[0];
    if(!operation.envelope) {
      if(operation.roomId!==this.snapshot.room.id || operation.roundId!==this.snapshot.room.roundId) {
        this.settle(operation,new Error('The room or round changed. Review your pending changes.'));return;
      }
      const payload={...operation.payload};
      operation.envelope={opId:this.opId(),roomId:operation.roomId,roundId:operation.roundId,type:operation.type,payload};
    }
    operation.sent=true;
    if(!this.connected) {this.sendHTTP(operation);return;}
    try {
      this.socket.send(JSON.stringify(operation.envelope));
      this.ackTimer=this.setTimer(()=>{this.offline(this.generation);this.socket?.close();},12000);
    } catch {operation.sent=false;this.offline(this.generation);}
  }
  async sendHTTP(operation) {
    operation.httpPending=true;
    try {
      const result=await this.request('/commands',{method:'POST',body:operation.envelope});
      if(this.stopped || this.queue[0]!==operation) return;
      if(!result.snapshot) throw new Error('Room response lacked a saved snapshot.');
      this.accept(result.snapshot);this.settle(operation,null,result);
    } catch(error) {
      if(this.stopped || this.queue[0]!==operation) return;
      operation.httpPending=false;
      if(error.status && error.status<500) {
        if(error.snapshot) this.accept(error.snapshot);
        this.settle(operation,error);
      } else {operation.sent=false;if(this.connected) this.pump();else this.offline(this.generation,false);}
    } finally {operation.httpPending=false;}
  }
  receive(message) {
    const operation=this.queue[0];
    if(message.type==='room_deleted') {this.failAll(new Error('This room was deleted.'));this.status('Room deleted');this.onDeleted();this.stop();return;}
    if(message.type==='achievement') {this.onAchievement(message);return;}
    if(message.snapshot) {
      this.accept(message.snapshot,message.type==='snapshot' && this.awaitingInitialSnapshot);
      if(message.type==='snapshot') this.awaitingInitialSnapshot=false;
    }
    if(message.type==='ack' && operation?.envelope?.opId===message.opId) {
      if(!message.snapshot) return; // A durable ack includes the authoritative state.
      this.settle(operation,null,{snapshot:message.snapshot});
    } else if(message.type==='error') {
      const error=Object.assign(new Error(message.error?.message || 'Room change failed.'),{code:message.error?.code,snapshot:message.snapshot});
      if(operation?.envelope?.opId===message.opId) this.settle(operation,error);
      else this.status(error.message);
    }
  }
  settle(operation,error,result) {
    this.clearTimer(this.ackTimer);this.queue.shift();
    if(!error && cardCommands.has(operation.type)) {
      const saved=result?.snapshot,expected=operation.envelope?.payload.expectedCardRevision;
      // Only the predecessor's one-step ACK can advance untouched local guards.
      // A retry receipt may carry newer state from another device; never use it.
      if(saved?.room.id===operation.roomId && saved.room.roundId===operation.roundId && Number.isInteger(expected) && ownPlayer(saved)?.card?.revision===expected+1) {
        for(const queued of this.queue) {
          if(queued.implicitCardGuard && !queued.envelope && queued.roomId===operation.roomId && queued.roundId===operation.roundId && queued.payload.expectedCardRevision===expected) queued.payload.expectedCardRevision=expected+1;
        }
      }
    }
    if(error) operation.reject(error);else operation.resolve(result);
    this.status(error?error.message:this.pending?'saving':this.connected?'saved':this.fallback?'http-saved':'offline');this.pump();
  }
  failAll(error) {this.clearTimer(this.ackTimer);for(const p of this.queue.splice(0)) p.reject(error);}
  stop() {
    this.stopped=true;this.connected=false;this.generation++;
    this.clearTimer(this.reconnectTimer);this.clearTimer(this.connectTimer);this.clearTimer(this.ackTimer);this.socket?.close();this.failAll(new Error('Room connection closed; pending changes were not acknowledged.'));
  }
}

export class RoomDraftSync {
  constructor(client,{onChange=()=>{},setTimer=(fn,delay)=>globalThis.setTimeout(fn,delay),clearTimer=id=>globalThis.clearTimeout(id)}={}) {
    Object.assign(this,{client,onChange,setTimer,clearTimer});this.pending=null;this.conflict=null;this.version=0;
  }
  edit(draft) {
    if(this.conflict) throw new Error('Review your pending copy before editing again.');
    if(!this.pending) this.captureBase();
    this.pending=clone(draft);this.version++;this.onChange();this.clearTimer(this.timer);
    this.timer=this.setTimer(()=>this.flush().catch(()=>{}),450);
  }
  flush() {
    this.clearTimer(this.timer);
    if(this.saving) return this.saving;
    if(this.conflict) return Promise.reject(new Error('Review your pending copy before saving.'));
    this.saving=this.drain().finally(()=>{this.saving=null;this.onChange();});return this.saving;
  }
  async drain() {
    while(this.pending) {
      const version=this.version,draft=clone(this.pending),expected=this.baseCardRevision,guard={...this.guard};
      try {
        const result=await this.client.command('save_card',{draft,expectedCardRevision:expected},guard);
        // A retried receipt can acknowledge this save while carrying later work
        // from another device/round. It must never rebase newer local typing.
        if(version!==this.version && (result.snapshot.room.id!==guard.id || result.snapshot.room.roundId!==guard.roundId || ownPlayer(result.snapshot)?.card?.revision!==expected+1)) {
          throw Object.assign(new Error('Your saved card changed on another device or round. Review your pending copy before saving.'),{code:'stale_card',snapshot:result.snapshot});
        }
        this.baseCardRevision=expected+1;
      }
      catch(error) {this.conflict=error;this.onChange();throw error;}
      if(version===this.version) this.pending=null;
      this.onChange();
    }
  }
  captureBase() {
    this.baseCardRevision=ownPlayer(this.client.snapshot)?.card?.revision;
    this.guard={id:this.client.snapshot.room.id,roundId:this.client.snapshot.room.roundId};
  }
  review(choice) {
    if(choice==='server') this.pending=null;
    else this.captureBase();
    this.conflict=null;this.onChange();
  }
  dispose() {this.clearTimer(this.timer);}
}

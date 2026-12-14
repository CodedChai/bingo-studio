// Complete, session-local draft snapshots. Never owns storage or room authority.
export interface HistorySnapshot {past: string[]; future: string[]; current: string | null; pending?: string | null; limit: number}
export class EditHistory<T = unknown> {
  #past: string[]=[];
  #future: string[]=[];
  #current: string | null=null;
  #pending: string | null=null;
  #limit: number;
  constructor({limit=30}: {limit?: number}={}) {
    if(!Number.isInteger(limit)||limit<1)throw new RangeError('History limit must be a positive integer.');
    this.#limit=limit;
  }
  reset(state?: T) {
    const current=state===undefined?null:JSON.stringify(state);
    this.#past=[];this.#future=[];this.#current=current;this.#pending=null;
  }
  #push(stack: string[], value: string | null) {
    if(value===null||stack.at(-1)===value)return;
    stack.push(value);
    if(stack.length>this.#limit)stack.splice(0,stack.length-this.#limit);
  }
  changed(state?: T) {
    if(state===undefined)return;
    const current=JSON.stringify(state);
    if(current!==this.#current){
      if(this.#pending!==null)this.#push(this.#past,this.#pending);
      else if(this.#future.length)this.#push(this.#past,this.#current);
      this.#pending=null;this.#future=[];this.#current=current;
    }
  }
  checkpoint(state?: T) {
    this.changed(state);
    this.#pending=this.#current;
  }
  #travel(source: string[], target: string[]): T | undefined {
    this.#pending=null;
    while(source.length&&source.at(-1)===this.#current)source.pop();
    if(!source.length)return;
    const next=source.pop() as string;
    this.#push(target,this.#current);
    this.#current=next;
    return JSON.parse(next);
  }
  undo(state?: T) {this.changed(state);return this.#travel(this.#past,this.#future);}
  redo(state?: T) {this.changed(state);return this.#travel(this.#future,this.#past);}
  get canUndo() {return this.#past.some(value=>value!==this.#current);}
  get canRedo() {return this.#future.some(value=>value!==this.#current);}
  export(): HistorySnapshot {return {past:[...this.#past],future:[...this.#future],current:this.#current,pending:this.#pending,limit:this.#limit};}
  restore(snapshot: HistorySnapshot) {
    const {past,future,current,limit,pending=null}=snapshot;
    if(!Number.isInteger(limit)||limit<1||!Array.isArray(past)||!Array.isArray(future)||
      ![...past,...future].every(value=>typeof value==='string')||!(current===null||typeof current==='string')||!(pending===null||typeof pending==='string'))throw new TypeError('Invalid history snapshot.');
    // Validate before changing this instance, and retain no caller-owned arrays.
    for(const value of [...past,...future,...(current===null?[]:[current]),...(pending===null?[]:[pending])])JSON.parse(value);
    this.#limit=limit;this.#past=past.slice(-limit);this.#future=future.slice(-limit);this.#current=current;this.#pending=pending;
  }
}

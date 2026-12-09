// Complete, session-local draft snapshots. Never owns storage or room authority.
export class EditHistory {
  #past=[];
  #future=[];
  #current=null;
  #pending=null;
  #limit;
  constructor({limit=30}={}) {
    if(!Number.isInteger(limit)||limit<1)throw new RangeError('History limit must be a positive integer.');
    this.#limit=limit;
  }
  reset(state) {
    const current=state===undefined?null:JSON.stringify(state);
    this.#past=[];this.#future=[];this.#current=current;this.#pending=null;
  }
  #push(stack,value) {
    if(value===null||stack.at(-1)===value)return;
    stack.push(value);
    if(stack.length>this.#limit)stack.splice(0,stack.length-this.#limit);
  }
  changed(state) {
    if(state===undefined)return;
    const current=JSON.stringify(state);
    if(current!==this.#current){
      if(this.#pending!==null)this.#push(this.#past,this.#pending);
      else if(this.#future.length)this.#push(this.#past,this.#current);
      this.#pending=null;this.#future=[];this.#current=current;
    }
  }
  checkpoint(state) {
    this.changed(state);
    this.#pending=this.#current;
  }
  #travel(source,target) {
    this.#pending=null;
    while(source.length&&source.at(-1)===this.#current)source.pop();
    if(!source.length)return;
    const next=source.pop();
    this.#push(target,this.#current);
    this.#current=next;
    return JSON.parse(next);
  }
  undo(state) {this.changed(state);return this.#travel(this.#past,this.#future);}
  redo(state) {this.changed(state);return this.#travel(this.#future,this.#past);}
  get canUndo() {return this.#past.some(value=>value!==this.#current);}
  get canRedo() {return this.#future.some(value=>value!==this.#current);}
  export() {return {past:[...this.#past],future:[...this.#future],current:this.#current,pending:this.#pending,limit:this.#limit};}
  restore(snapshot) {
    const {past,future,current,limit,pending=null}=snapshot;
    if(!Number.isInteger(limit)||limit<1||!Array.isArray(past)||!Array.isArray(future)||
      ![...past,...future].every(value=>typeof value==='string')||!(current===null||typeof current==='string')||!(pending===null||typeof pending==='string'))throw new TypeError('Invalid history snapshot.');
    // Validate before changing this instance, and retain no caller-owned arrays.
    for(const value of [...past,...future,...(current===null?[]:[current]),...(pending===null?[]:[pending])])JSON.parse(value);
    this.#limit=limit;this.#past=past.slice(-limit);this.#future=future.slice(-limit);this.#current=current;this.#pending=pending;
  }
}

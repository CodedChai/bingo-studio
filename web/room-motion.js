// State-only motion policy: no optimistic bingo calculation, no export dependency.
export class RoomMotion {
  constructor({reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true,emit=()=>{}}={}) {
    Object.assign(this,{reduced,emit});this.awards=new Set();this.lines=new Set();
  }
  snapshot(snapshot,{initial=false}={}) {
    const context=`${snapshot.room.id}/${snapshot.room.roundId}`;
    const previous=this.context===context?this.previous:null;
    this.context=context;this.current=snapshot;
    if(initial) for(const player of snapshot.players) if(player.card?.bingoAwarded) this.awards.add(`${context}/player/${player.id}`);
    const player=snapshot.players.find(p=>p.id===snapshot.you.playerId),card=player?.card;
    if(card) {
      if(!initial && previous) card.marks.forEach((marked,index)=>{
        if(marked && !previous.marks[index]) this.emit({kind:'mark',index,animate:!this.reduced()});
      });
      for(const line of card.winningLines) {
        const key=`${context}/${line.join(',')}`;
        if(!this.lines.has(key)) {
          this.lines.add(key);
          if(!initial && previous) this.emit({kind:'line',indices:line,animate:!this.reduced()});
        }
      }
    }
    this.previous=card?{marks:[...card.marks]}:null;
  }
  achievement(event) {
    if(!this.current || event.kind!=='first_bingo' || event.roundId!==this.current.room.roundId) return;
    const key=`${this.context}/${event.id}`,playerKey=`${this.context}/player/${event.playerId}`;
    if(this.awards.has(key) || this.awards.has(playerKey)) return;
    this.awards.add(key);this.awards.add(playerKey);
    this.emit({kind:'bingo',playerId:event.playerId,own:event.playerId===this.current.you.playerId,animate:!this.reduced()});
  }
}

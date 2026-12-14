// Presentation-only motion: never owns draft state, focus or export rendering.
const ease='cubic-bezier(.16,1,.3,1)';
export type MotionKind='dialog' | 'square' | 'square-done' | 'card' | 'toast';
export function motionPreset(kind: string, direction=1): {frames: Keyframe[]; options: KeyframeAnimationOptions} | null {
  const options: KeyframeAnimationOptions={duration:180,easing:ease,fill:'none'};
  switch(kind){
    case 'dialog':return {frames:[{opacity:0,transform:'translateY(12px) scale(.985)'},{opacity:1,transform:'translateY(0px) scale(1)'}],options:{...options,duration:220}};
    case 'square':return {frames:[{opacity:.55,transform:`translateX(${direction<0?-10:10}px)`},{opacity:1,transform:'translateX(0px)'}],options:{...options,duration:150}};
    case 'square-done':return {frames:[{scale:'.96'},{scale:'1.015',offset:.65},{scale:'1'}],options:{...options,duration:220}};
    case 'card':return {frames:[{opacity:.65,translate:'0 5px',scale:'.992'},{opacity:1,translate:'0 0',scale:'1'}],options:{...options,duration:240}};
    case 'toast':return {frames:[{opacity:0,translate:'0 8px',scale:'.98'},{opacity:1,translate:'0 0',scale:'1'}],options};
    default:return null;
  }
}
export interface UIMotion {play(element: Element | null | undefined, kind: MotionKind, direction?: number): Animation | undefined; cancel(element: Element): void; cancelAll(): void; dispose(): void}
export function createUIMotion({preference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'),reduced=()=>preference?.matches??true}: {preference?: MediaQueryList; reduced?: () => boolean}={}): UIMotion {
  const active=new Map<Element, Animation>();let disposed=false;
  function cancel(element: Element){const animation=active.get(element);active.delete(element);animation?.cancel();}
  function cancelAll(){for(const element of [...active.keys()])cancel(element);}
  function preferenceChanged(){if(reduced())cancelAll();}
  preference?.addEventListener('change',preferenceChanged);
  function play(element: Element | null | undefined, kind: MotionKind, direction=1){
    if(!element)return;
    cancel(element);const preset=motionPreset(kind,direction);
    if(disposed||reduced()||!preset||typeof element.animate!=='function')return;
    const animation=element.animate(preset.frames,preset.options);animation.id=`studio-${kind}`;active.set(element,animation);
    const finish=()=>{if(active.get(element)===animation)active.delete(element);};
    animation.finished.then(finish,finish);return animation;
  }
  function dispose(){disposed=true;cancelAll();preference?.removeEventListener('change',preferenceChanged);}
  return {play,cancel,cancelAll,dispose};
}
export function mountUIMotion({document=globalThis.document,window=globalThis.window}: {document?: Document; window?: Window & typeof globalThis}={}): UIMotion {
  const motion=createUIMotion({preference:window.matchMedia?.('(prefers-reduced-motion: reduce)')});
  let opened=new Set(document.querySelectorAll('dialog[open]'));
  const observer=new window.MutationObserver(()=>{
    const next=new Set(document.querySelectorAll('dialog[open]'));
    for(const dialog of next)if(!opened.has(dialog))motion.play(dialog,'dialog');
    for(const dialog of opened)if(!next.has(dialog))motion.cancel(dialog);
    opened=next;
  });
  observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
  return {...motion,dispose(){observer.disconnect();motion.dispose();}};
}

// Tiny SVG string helpers shared by the poster themes.
export const n = value => String(Math.round(value * 1000) / 1000);
export const rect = (x,y,w,h,fill,extra='') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}" ${extra}/>`;
export const line = (x1,y1,x2,y2,color,width=2,extra='') => `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
export const circle = (x,y,r,fill,extra='') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}" ${extra}/>`;
export function star(x,y,r,color,points=4,ratio=.26,extra='') {
  return `<polygon points="${Array.from({length:points*2},(_,k)=>{
    const a=Math.PI*k/points-Math.PI/2, rr=k%2?r*ratio:r;
    return `${n(x+Math.cos(a)*rr)},${n(y+Math.sin(a)*rr)}`;
  }).join(' ')}" fill="${color}" ${extra}/>`;
}
// Deterministic pseudo-random numbers so every export of a theme is identical.
export function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

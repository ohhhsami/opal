// The bridge between an embed or a website and Egg: window.egg.data, onData, ready and ops, carried by postMessage
// to the page that holds the frame. Used inline by embeds and added by the daemon to every website page it serves.

// The script itself. It also carries what a published site uses (plan/34-publishing.md): egg.user, egg.signIn,
// egg.room (shared state, events, who is here) and egg.mine. Inside Egg nothing answers those, so a site built to
// be used together still runs alone: its state is its own, and it has no user.
const BRIDGE = [
  'let n=0,got=__GOT__,arrived,hello=null,greeted;',
  'const pending=new Map(),listeners=new Set(),state=new Map(),own=new Map(),stateFns=new Set(),eventFns=new Map(),peerFns=new Set();let peers=[];',
  'const say=m=>parent.postMessage(m,"*");',
  'const ask=(m)=>new Promise((resolve,reject)=>{const id=String(++n);pending.set(id,{resolve,reject});say({...m,id})});',
  'const whenHello=new Promise(r=>{greeted=r;setTimeout(()=>r(null),1500)});',
  'const egg={data:__DATA__,ready:null,',
  'onData(fn){listeners.add(fn);fn(egg.data);return()=>listeners.delete(fn)},',
  'ops(ops){return ask({type:"egg:ops",ops})},',
  'user(){return whenHello.then(h=>h?h.user:null)},',
  'signIn(){say({type:"egg:signin"})},',
  'mine:{get(key){return whenHello.then(h=>h?ask({type:"egg:mine",op:"get",key}):(own.has(key)?own.get(key):null))},set(key,value){return whenHello.then(h=>h?ask({type:"egg:mine",op:"set",key,value}):(own.set(key,value),true))}},',
  'room:{role:"owner",me:"",',
  'state:{get(k){return state.get(k)},all(){return Object.fromEntries(state)},',
  'set(k,v){if(egg.room.role==="view")return;state.set(k,v);say({type:"egg:state",key:k,value:v});stateFns.forEach(fn=>fn(egg.room.state.all(),[k]))},',
  'delete(k){if(egg.room.role==="view")return;state.delete(k);say({type:"egg:state",key:k});stateFns.forEach(fn=>fn(egg.room.state.all(),[k]))},',
  'on(fn){stateFns.add(fn);fn(egg.room.state.all(),[]);return()=>stateFns.delete(fn)}},',
  'send(name,data){say({type:"egg:send",name,data})},',
  'on(name,fn){if(!eventFns.has(name))eventFns.set(name,new Set());eventFns.get(name).add(fn);return()=>eventFns.get(name).delete(fn)},',
  'peers(){return peers},onPeers(fn){peerFns.add(fn);fn(peers);return()=>peerFns.delete(fn)}}};',
  'egg.ready=got?Promise.resolve(egg.data):new Promise(r=>{arrived=r});',
  'if(typeof document!=="undefined"){let last=0;document.addEventListener("pointermove",e=>{const t=Date.now();if(t-last<40)return;last=t;say({type:"egg:cursor",x:e.pageX,y:e.pageY})},{passive:true});',
  'document.addEventListener("pointerleave",()=>say({type:"egg:cursor"}));document.addEventListener("scroll",()=>say({type:"egg:scroll",x:scrollX,y:scrollY}),{passive:true,capture:true})}',
  'addEventListener("message",e=>{if(e.source!==parent||!e.data||typeof e.data!=="object")return;const m=e.data;',
  'if(m.type==="egg:data"){egg.data=m.data||{};if(!got){got=true;arrived(egg.data)}listeners.forEach(fn=>fn(egg.data))}',
  'else if(m.type==="egg:result"){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.ok?p.resolve(m.result):p.reject(new Error(m.error||"Update failed"))}',
  'else if(m.type==="egg:hello"){hello=m;egg.room.role=m.role||"view";egg.room.me=m.peer||"";greeted(m)}',
  'else if(m.type==="egg:state"){const keys=[];for(const k in m.set||{}){state.set(k,m.set[k]);keys.push(k)}for(const k of m.removed||[]){state.delete(k);keys.push(k)}stateFns.forEach(fn=>fn(egg.room.state.all(),keys))}',
  'else if(m.type==="egg:event"){(eventFns.get(m.name)||[]).forEach(fn=>fn(m.data,m.from))}',
  'else if(m.type==="egg:peers"){peers=m.peers||[];peerFns.forEach(fn=>fn(peers))}});',
  'say({type:"egg:ready"});window.egg=egg',
].join("");

/**
 * With `data`, egg.data is filled before the page's own scripts run. Without it (a website loaded from its own
 * address), egg.data starts empty, onData calls back again when the data arrives, and egg.ready waits for it.
 */
export function embedBridge(data?: unknown): string {
  const known = data !== undefined;
  const initial = JSON.stringify(data ?? {}).replace(/</g, "\\u003c");
  return `<script>(()=>{${BRIDGE.replace("__GOT__", String(known)).replace("__DATA__", () => initial)}})()</script>`;
}

/** A website's HTML with the bridge first in its head, so its own scripts find window.egg. */
export function withEmbedBridge(html: string): string {
  const bridge = embedBridge();
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + bridge);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => `${m}<head>${bridge}</head>`);
  return bridge + html;
}

/** Websites are served from their own origin on this machine, so they load their own files but never reach the app. */
export const SITES_HOST = "sites.localhost";

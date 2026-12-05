// The bridge between an embed or a website and Egg: window.egg.data, onData, ready and ops, carried by postMessage
// to the page that holds the frame. Used inline by embeds and added by the daemon to every website page it serves.

/**
 * Reads a page as it stands: its title, its headings and every word on it, shown or folded away, whoever wrote
 * them (the file or a script). Run in the page by the bridge, and by the daemon when it reads a page in Chrome.
 */
export const READ_PAGE = String.raw`function(){const skip=/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|HEAD)$/i,out=[];let n=0;const w=document.createTreeWalker(document.body||document.documentElement,NodeFilter.SHOW_TEXT);for(let t=w.nextNode();t&&n<400000;t=w.nextNode()){let p=t.parentElement,ok=true;while(p){if(skip.test(p.tagName)){ok=false;break}p=p.parentElement}if(!ok)continue;const s=t.nodeValue.replace(/\s+/g," ").trim();if(s){out.push(s);n+=s.length+1}}const heads=Array.from(document.querySelectorAll("h1,h2,h3,h4,[role=heading]")).map(h=>(h.textContent||"").replace(/\s+/g," ").trim()).filter(Boolean).slice(0,200);return{title:document.title||"",heads,text:out.join(" ")}}`;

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
  'room:{async move(changes){const h=await whenHello;if(h)return ask({type:"egg:move",changes});if(!changes.every(c=>JSON.stringify(state.get(c.key))===JSON.stringify(c.before)))return false;for(const c of changes)if(!c.checkOnly){if(c.after===undefined)state.delete(c.key);else state.set(c.key,c.after)}stateFns.forEach(fn=>fn(egg.room.state.all(),changes.map(c=>c.key)));return true},role:"owner",me:"",',
  'state:{get(k){return state.get(k)},all(){return Object.fromEntries(state)},',
  'set(k,v){if(egg.room.role==="view")return;const before=state.get(k);state.set(k,v);say({type:"egg:state",key:k,before,value:v});stateFns.forEach(fn=>fn(egg.room.state.all(),[k]))},',
  'delete(k){if(egg.room.role==="view")return;const before=state.get(k);state.delete(k);say({type:"egg:state",key:k,before});stateFns.forEach(fn=>fn(egg.room.state.all(),[k]))},',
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
  // Inside Egg only (the app says so with egg:home): the page tells what is written on it, so search finds it;
  // shows a place search found; and passes on the keys that are Egg's own.
  'if(typeof document!=="undefined"){const read=__READ__;let home=false,told="",timer=0,count=0;',
  'const tell=()=>{timer=0;try{const r=read(),k=r.title+"|"+r.text;if(k===told)return;told=k;count++;say({type:"egg:content",file:location.pathname,title:r.title,heads:r.heads,text:r.text})}catch(e){}};',
  'const soon=()=>{if(home&&!timer&&count<6)timer=setTimeout(tell,900*Math.pow(2,count))};',
  'const mark=r=>{try{if(!window.Highlight||!CSS.highlights)return;if(!document.getElementById("egg-find")){const s=document.createElement("style");s.id="egg-find";s.textContent="::highlight(egg-find){background:#ffe066;color:#111}";document.head.appendChild(s)}',
  'CSS.highlights.set("egg-find",new Highlight(r));setTimeout(()=>CSS.highlights.delete("egg-find"),6000)}catch(e){}};',
  'const find=(texts,tries)=>{for(const q of texts){const lq=String(q).toLowerCase();if(lq.length<2)continue;const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);',
  'for(let t=w.nextNode();t;t=w.nextNode()){const el=t.parentElement,i=t.nodeValue.toLowerCase().indexOf(lq);if(i<0||!el||/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName)||!el.getClientRects().length)continue;',
  'const r=document.createRange();r.setStart(t,i);r.setEnd(t,i+lq.length);el.scrollIntoView({block:"center",behavior:"smooth"});mark(r);return}}if(tries>0)setTimeout(()=>find(texts,tries-1),350)};',
  'addEventListener("message",e=>{if(e.source!==parent||!e.data)return;if(e.data.type==="egg:home"){home=true;soon()}else if(e.data.type==="egg:find"&&Array.isArray(e.data.texts))find(e.data.texts,8)});',
  'addEventListener("load",soon);try{new MutationObserver(soon).observe(document.documentElement,{childList:true,subtree:true,characterData:true})}catch(e){}',
  'document.addEventListener("keydown",e=>{if(home&&(e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&(e.key==="k"||e.key==="j")){e.preventDefault();say({type:"egg:key",key:e.key})}},true)}',
  'say({type:"egg:ready"});window.egg=egg',
].join("").replace("__READ__", () => READ_PAGE);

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

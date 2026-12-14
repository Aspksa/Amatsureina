type Chat={id:number;title:string};
type Message={id:number;role:string;content:string};
type Entry={id:number;title:string;content:string};
type Overview={counts:Record<string,number>;model_connected:boolean};
type Health={version:string;schema:number};
type Diagnostics={score:number|null;startup_ms:number|null;uptime_seconds:number;recovered:boolean;checks:Record<string,boolean|null>;details:Record<string,string>};
const el=(id:string)=>document.getElementById(id)!;
const graph=el("graph") as unknown as SVGSVGElement;
function svg(name:string,attrs:Record<string,string|number>={}){
 const n=document.createElementNS("http://www.w3.org/2000/svg",name);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;
}
function label(x:number,y:number,text:string,attrs:Record<string,string|number>={}){
 const n=svg("text",{x,y,"text-anchor":"middle",...attrs});n.textContent=text;return n;
}
async function request<T>(path:string,body?:object):Promise<T>{
 const res=await fetch(path,{cache:"no-store",signal:AbortSignal.timeout(10000),...(body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});if(!res.ok)throw Error("HTTP "+res.status);return await res.json() as T;
}
const spheres=[
{id:"soul",name:"Душа",color:"#f6d575",desc:"Личность и ценности. Модель личности пока не подключена."},
{id:"agents",name:"Агенты",color:"#84bcff",desc:"Реестр агентов. Исполнитель задач пока не подключён."},
{id:"skills",name:"Скилы",color:"#b59cf4",desc:"Реестр навыков. Выполнение и обучение пока не подключены."},
{id:"memory",name:"Память",color:"#70dcb0",desc:"Долговременное хранилище. Автоматический поиск пока не подключён."},
{id:"history",name:"История чата",color:"#e5a5c9",desc:"Сохранённые диалоги. Выбери разговор для открытия слева."},
{id:"chat",name:"Чат",color:"#e7e5df",desc:"Локальные сообщения. Генерация ответов пока не подключена."}];
let current:number|null=null, chats:Chat[]=[], counts:Record<string,number>={}, selected="core", zoom=1,cx=320,cy=320,detailEpoch=0,chatEpoch=0;
const nodes=new Map<string,SVGElement>(),numbers=new Map<string,SVGElement>();
function initGraph(){
 const defs=svg("defs");
 for(const [id,color] of [["core","#f6d575"],...spheres.map(s=>[s.id,s.color])]){
  const g=svg("radialGradient",{id:"glow-"+id});for(const [offset,opacity] of [[0,.65],[25,.2],[100,0]])g.append(svg("stop",{offset:offset+"%","stop-color":color,"stop-opacity":opacity}));defs.append(g);
 }
 graph.append(defs);
 for(let i=0;i<220;i++)graph.append(svg("circle",{cx:(i*97.63)%640,cy:(i*151.21)%640,r:i%13===0?1.1:.45,opacity:.12+(i%7)*.065,fill:"#f1dca5"}));
 for(const r of [90,144,210,270])graph.append(svg("circle",{cx:320,cy:320,r,class:"orbit"}));
 for(const [i,s] of spheres.entries()){
  const a=i*Math.PI/3-Math.PI/2,x=320+210*Math.cos(a),y=320+210*Math.sin(a);
  graph.append(svg("path",{d:"M320 320 Q"+((320+x)/2+22)+" "+((320+y)/2-12)+" "+x+" "+y,stroke:s.color,class:"link",id:"link-"+s.id}));
  const g=svg("g",{transform:"translate("+x+" "+y+")",tabindex:0,role:"button","aria-label":s.name,class:"sphere"});
  g.append(svg("circle",{r:73,fill:"url(#glow-"+s.id+")",class:"halo"}),svg("circle",{r:46,stroke:s.color,class:"rim"}),svg("circle",{r:35,stroke:s.color,class:"inner"}),svg("circle",{r:23,fill:"url(#glow-"+s.id+")"}),svg("circle",{r:6,fill:s.color,class:"seed"}));
  const satellites=svg("g",{class:"satellites"});for(let j=0;j<3;j++){const v=j*2*Math.PI/3+i;satellites.append(svg("circle",{cx:53*Math.cos(v),cy:53*Math.sin(v),r:2.5,fill:s.color}));}
  g.append(satellites,label(0,67,s.name,{fill:s.color,class:"sphere-name"}));const n=label(0,83,"—",{class:"sphere-count"});g.append(n);numbers.set(s.id,n);
  const title=svg("title");title.textContent=s.name+" — "+s.desc;g.append(title);g.addEventListener("click",()=>void showDetail(s.id));g.addEventListener("keydown",e=>{const k=(e as KeyboardEvent).key;if(k==="Enter"||k===" "){e.preventDefault();void showDetail(s.id);}});graph.append(g);nodes.set(s.id,g);
 }
 const core=svg("g",{transform:"translate(320 320)",tabindex:0,role:"button","aria-label":"Ядро",class:"core-node"});core.append(svg("circle",{r:105,fill:"url(#glow-core)",class:"halo"}),svg("circle",{r:53,class:"core-ring"}),svg("circle",{r:42,class:"core-ring inner"}),label(0,8,"♛",{fill:"#f6d575","font-size":38}),label(0,29,"CORE",{fill:"#f6d575","font-size":10}));core.addEventListener("click",()=>void showDetail("core"));core.addEventListener("keydown",e=>{if((e as KeyboardEvent).key==="Enter")void showDetail("core");});graph.append(core);
}
function setZoom(next:number){zoom=Math.min(3,Math.max(1,next));if(zoom===1){cx=320;cy=320;}const size=640/zoom;cx=Math.max(size/2,Math.min(640-size/2,cx));cy=Math.max(size/2,Math.min(640-size/2,cy));graph.setAttribute("viewBox",[cx-size/2,cy-size/2,size,size].join(" "));}
function item(text:string,extra?:string){const d=document.createElement("div");d.className="detail-item";const a=document.createElement("strong");a.textContent=text;d.append(a);if(extra){const p=document.createElement("p");p.textContent=extra;d.append(p);}return d;}
async function showDetail(id:string){selected=id;const epoch=++detailEpoch;for(const [k,g] of nodes)g.classList.toggle("selected",k===id);const s=spheres.find(x=>x.id===id);el("detail-title").textContent=s?s.name+" · "+(counts[id]??0):"Ядро Amatsureina";el("detail-description").textContent=s?.desc??"Единая SQLite · шесть связанных сфер";const list=el("detail-items");list.replaceChildren();try{
 if(id==="history"){const data=await request<Chat[]>("/api/conversations");if(epoch!==detailEpoch)return;for(const c of data){const b=document.createElement("button");b.className="history-item";b.textContent=c.title;b.addEventListener("click",()=>void openChat(c.id));list.append(b);}if(!data.length)list.append(item("История пока пуста"));}
 else if(id==="chat")list.append(item("Текущий диалог",el("chat-title").textContent??""));
 else if(id==="core"){const h=await request<Health>("/api/health");if(epoch===detailEpoch)list.append(item("Core "+h.version,"SQLite · схема "+h.schema));}
 else{const data=await request<Entry[]>("/api/entries?category="+id);if(epoch!==detailEpoch)return;for(const e of data)list.append(item(e.title,e.content));if(!data.length)list.append(item("Записей пока нет"));}
 }catch(e){if(epoch===detailEpoch)list.append(item("Ошибка загрузки",String(e)));}}
function render(data:Message[]){const list=el("messages");list.replaceChildren();if(!data.length){const p=document.createElement("p");p.className="empty";p.textContent="Начни разговор. Сообщения сохраняются локально.";list.append(p);}for(const m of data){const block=document.createElement("article");block.className="message "+m.role;const a=document.createElement("small");a.textContent=m.role==="user"?"Ты":"Amatsureina";const p=document.createElement("p");p.textContent=m.content;block.append(a,p);list.append(block);}list.scrollTop=list.scrollHeight;}
async function reloadChats(){chats=await request<Chat[]>("/api/conversations");}
async function openChat(id:number){const epoch=++chatEpoch;try{const data=await request<Message[]>("/api/messages?id="+id);if(epoch!==chatEpoch)return;current=id;localStorage.setItem("amatsureina-current",String(id));el("chat-title").textContent=chats.find(c=>c.id===id)?.title??"Чат";render(data);el("chat-status").textContent="";}catch(e){el("chat-status").textContent=String(e);}}
async function update(){try{const [h,u]=await Promise.all([request<Health>("/api/health"),request<Overview>("/api/universe")]);for(const s of spheres){const n=u.counts[s.id]??0;const g=nodes.get(s.id)!;numbers.get(s.id)!.textContent=String(n);g.classList.toggle("has-data",n>0);if(counts[s.id]!==undefined&&counts[s.id]!==n){g.classList.remove("pulse");void g.getBoundingClientRect();g.classList.add("pulse");const line=document.getElementById("link-"+s.id)!;line.classList.remove("signal");void line.getBoundingClientRect();line.classList.add("signal");}}counts=u.counts;el("connection").textContent="● Core "+h.version;graph.classList.remove("offline");const s=spheres.find(x=>x.id===selected);if(s)el("detail-title").textContent=s.name+" · "+(counts[s.id]??0);}catch{el("connection").textContent="● Ядро недоступно";graph.classList.add("offline");}}
async function diagnostics(){try{const [d,events]=await Promise.all([request<Diagnostics>("/api/diagnostics"),request<{message:string;created_at:string}[]>("/api/events")]);const b=el("diagnostic-body");b.replaceChildren(item("Стабильность",d.score===null?"Проверка…":d.score+"%"),item("Запуск",String(d.startup_ms??"—")+" мс"),item("Время работы",d.uptime_seconds+" с"),item("Восстановление",d.recovered?"После аварии":"Обычный запуск"));for(const [k,v] of Object.entries(d.checks))b.append(item(k,(v===null?"Ожидание":v?"OK":"Ошибка")+" · "+(d.details[k]??"")));b.append(item("Журнал ядра"));for(const e of events)b.append(item(e.created_at,e.message));}catch(e){el("diagnostic-body").textContent=String(e);}}
initGraph();
el("plus").addEventListener("click",()=>setZoom(zoom*1.25));el("minus").addEventListener("click",()=>setZoom(zoom/1.25));el("reset").addEventListener("click",()=>setZoom(1));
graph.addEventListener("wheel",e=>{e.preventDefault();const p=graph.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=graph.getScreenCTM();if(m){const q=p.matrixTransform(m.inverse()),n=Math.min(3,Math.max(1,zoom*(e.deltaY<0?1.15:1/1.15)));cx=q.x+(cx-q.x)*zoom/n;cy=q.y+(cy-q.y)*zoom/n;setZoom(n);}}, {passive:false});
el("full").addEventListener("click",()=>{const p=document.fullscreenElement?document.exitFullscreen():el("universe").requestFullscreen();void p.catch(e=>{el("detail-description").textContent=String(e);});});
el("settings").addEventListener("click",()=>{(el("diagnostic") as HTMLDialogElement).showModal();void diagnostics();});el("close").addEventListener("click",()=> (el("diagnostic") as HTMLDialogElement).close());el("refresh").addEventListener("click",()=>void diagnostics());
el("new-chat").addEventListener("click",async()=>{const b=el("new-chat") as HTMLButtonElement;if(b.disabled)return;b.disabled=true;try{const c=await request<Chat>("/api/conversations",{});await reloadChats();await openChat(c.id);await update();if(selected==="history")await showDetail("history");}catch(e){el("chat-status").textContent=String(e);}finally{b.disabled=false;}});
el("composer").addEventListener("submit",async e=>{e.preventDefault();const input=el("message") as HTMLTextAreaElement,b=el("send") as HTMLButtonElement;if(b.disabled||!input.value.trim())return;b.disabled=true;const content=input.value;try{let id=current;if(id===null){const c=await request<Chat>("/api/conversations",{});id=c.id;}await request("/api/messages",{id,content});if(input.value===content)input.value="";await reloadChats();await openChat(id);el("chat-status").textContent="Сообщение сохранено. ИИ не подключён.";await update();if(selected==="history")await showDetail("history");}catch(err){el("chat-status").textContent=String(err);}finally{b.disabled=false;}});
void(async()=>{try{await reloadChats();const saved=Number(localStorage.getItem("amatsureina-current"));const first=chats.find(c=>c.id===saved)??chats[0];if(first)await openChat(first.id);else render([]);}catch(e){el("chat-status").textContent=String(e);}await update();})();setInterval(()=>void update(),10000);

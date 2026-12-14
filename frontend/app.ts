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
{id:"agents",name:"Агенты",color:"#efa66d",desc:"Реестр агентов. Исполнитель задач пока не подключён."},
{id:"skills",name:"Скилы",color:"#ef678b",desc:"Реестр навыков. Выполнение и обучение пока не подключены."},
{id:"memory",name:"Память",color:"#78c9b0",desc:"Долговременное хранилище. Автоматический поиск пока не подключён."},
{id:"history",name:"История чата",color:"#b79aef",desc:"Сохранённые диалоги. Выбери разговор для открытия слева."},
{id:"chat",name:"Чат",color:"#92c4f7",desc:"Локальные сообщения. Генерация ответов пока не подключена."}];
let current:number|null=null, chats:Chat[]=[], counts:Record<string,number>={}, selected="core", zoom=1,cx=320,cy=320,detailEpoch=0,chatEpoch=0;
const nodes=new Map<string,SVGElement>(),numbers=new Map<string,SVGElement>();
const positions:Record<string,[number,number]>={soul:[180,125],agents:[460,155],skills:[128,353],memory:[500,365],history:[216,515],chat:[430,518]};
const origin:[number,number]=[320,290];
const layers=new Map<string,SVGElement>(),clusterLinks=new Map<string,SVGElement>();
const rendered=new Map<string,string>();
let graphRevision=0;
function initGraph(){
 const defs=svg("defs");
 for(const [id,color] of [["core","#f8f2de"],...spheres.map(s=>[s.id,s.color])]){
  const g=svg("radialGradient",{id:"glow-"+id});
  for(const [offset,opacity] of [[0,.95],[9,.8],[25,.27],[55,.07],[100,0]])g.append(svg("stop",{offset:offset+"%","stop-color":color,"stop-opacity":opacity}));
  defs.append(g);
 }
 graph.append(defs);
 const stars=svg("g",{"aria-hidden":"true","pointer-events":"none"});
 for(let i=0;i<850;i++){
  const x=((Math.sin(i*127.1+11)*43758.5453)%1+1)%1*640,y=((Math.sin(i*311.7+6)*12983.147)%1+1)%1*640;
  stars.append(svg("circle",{cx:x,cy:y,r:i%29===0?.85:.32+(i%3)*.10,opacity:.08+(i%7)*.035,fill:i%9===0?"#baac87":"#a7a4a0"}));
 }
 graph.append(stars);
 const links=svg("g",{class:"network-links"});
 for(const s of spheres){
  const [x,y]=positions[s.id];
  links.append(svg("path",{d:"M"+origin.join(" ")+" L"+x+" "+y,stroke:s.color,class:"link",id:"link-"+s.id}));
 }
 graph.append(links);
 const cross=svg("g",{class:"cross-links","aria-hidden":"true"});
 for(const [a,b] of [["soul","agents"],["skills","agents"],["chat","history"],["chat","memory"],["soul","memory"]]){
  const [x,y]=positions[a],[u,v]=positions[b];cross.append(svg("path",{d:"M"+x+" "+y+" L"+u+" "+v,stroke:"#887e68",class:"cross-link"}));
 }
 graph.append(cross);
 for(const s of spheres){
  const [x,y]=positions[s.id];
  const g=svg("g",{transform:"translate("+x+" "+y+")",tabindex:0,role:"button","aria-label":s.name,class:"sphere","data-module":s.id});
  const branch=svg("g",{class:"branches"}), records=svg("g",{class:"record-nodes"});
  clusterLinks.set(s.id,branch);layers.set(s.id,records);g.append(branch,records);
  g.append(svg("circle",{r:53,fill:"url(#glow-"+s.id+")",class:"halo"}),svg("circle",{r:28,stroke:s.color,class:"rim outer"}),svg("circle",{r:18,stroke:s.color,class:"rim"}),svg("circle",{r:7,fill:s.color,opacity:.34}),svg("circle",{r:3.6,fill:"#fff9df",class:"seed"}));
  const tag=svg("g",{class:"node-tag",transform:"translate(0 32)"});
  const w=Math.max(54,s.name.length*6.8+22);
  tag.append(svg("rect",{x:-w/2,y:-10,width:w,height:20,rx:2,fill:"#100e0b",stroke:s.color,class:"tag-bg"}),label(0,4,s.name,{fill:s.color,class:"sphere-name"}));g.append(tag);
  const number=label(0,58,"—",{class:"sphere-count"});g.append(number);numbers.set(s.id,number);
  const title=svg("title");title.textContent=s.name+" — "+s.desc;g.append(title);
  g.addEventListener("click",()=>void showDetail(s.id));g.addEventListener("keydown",e=>{const k=(e as KeyboardEvent).key;if(k==="Enter"||k===" "){e.preventDefault();void showDetail(s.id);}});
  graph.append(g);nodes.set(s.id,g);
 }
 const core=svg("g",{transform:"translate("+origin.join(" ")+")",tabindex:0,role:"button","aria-label":"Ядро",class:"core-node"});
 core.append(svg("circle",{r:75,fill:"url(#glow-core)",class:"halo"}),svg("circle",{r:20,class:"core-ring"}),svg("circle",{r:10,class:"core-ring inner"}),svg("path",{d:"M-19 0H19 M0 -19V19 M-8 -8L8 8 M8 -8L-8 8",stroke:"#fff9ed","stroke-width":.6,opacity:.8}),svg("circle",{r:4,fill:"#fff9ed",class:"core-seed"}),label(0,35,"AMATSUREINA",{fill:"#efeadb","font-size":10,"letter-spacing":1.1}),label(0,48,"CORE",{fill:"#b4ada0","font-size":8}));
 core.addEventListener("click",()=>void showDetail("core"));core.addEventListener("keydown",e=>{const k=(e as KeyboardEvent).key;if(k==="Enter"||k===" "){e.preventDefault();void showDetail("core");}});graph.append(core);
}
type GraphRecord={id:number;title:string};
function renderCluster(id:string,items:GraphRecord[]){
 const signature=JSON.stringify(items);if(rendered.get(id)===signature)return;rendered.set(id,signature);
 const color=spheres.find(s=>s.id===id)!.color, layer=layers.get(id)!, lines=clusterLinks.get(id)!;
 layer.replaceChildren();lines.replaceChildren();
 const points:[number,number][]=[];
 for(const [i,record] of items.slice(0,24).entries()){
  const angle=i*2.399963+record.id*.017,r=35+Math.sqrt(i+1)*12;
  const x=Math.cos(angle)*r,y=Math.sin(angle)*r*.82;
  points.push([x,y]);
  const [px,py]=i>1?points[Math.floor((i-1)/2)]:[0,0];
  lines.append(svg("line",{x1:px,y1:py,x2:x,y2:y,stroke:color,class:"record-link"}));
  const node=svg("g",{transform:"translate("+x+" "+y+")",class:"record-node"});
  node.append(svg("circle",{r:16,fill:"url(#glow-"+id+")"}),svg("circle",{r:i%4===0?3.5:2,fill:color}),svg("circle",{r:1.2,fill:"#fff5e0"}));
  const title=svg("title");title.textContent=record.title;node.append(title);
  if(i<3){const t=label(7,-7,record.title.replace(/\s+/g," ").slice(0,16),{"text-anchor":"start",fill:color,class:"record-label"});node.append(t);}
  layer.append(node);
 }
}
async function loadClusters(next:Record<string,number>){
 const epoch=++graphRevision;
 await Promise.all(spheres.map(async s=>{
  const id=s.id;
  const key=id==="chat"?id+":"+current+":"+(next[id]??0):id+":"+(next[id]??0);
  if(clusterKeys.get(id)===key)return;
  try{
   let data:GraphRecord[]=[];
   if(id==="history")data=(await request<Chat[]>("/api/conversations")).map(c=>({id:c.id,title:c.title}));
   else if(id==="chat"){if(current!==null)data=(await request<Message[]>("/api/messages?id="+current)).slice(-24).map(m=>({id:m.id,title:m.content}));}
   else data=(await request<Entry[]>("/api/entries?category="+id)).map(e=>({id:e.id,title:e.title}));
   if(epoch!==graphRevision)return;renderCluster(id,data.slice(0,24));clusterKeys.set(id,key);
  }catch{ /* retain last successful graph */ }
 }));
}
const clusterKeys=new Map<string,string>();
function setZoom(next:number){zoom=Math.min(6,Math.max(1,next));if(zoom===1){cx=320;cy=320;}const size=640/zoom;cx=Math.max(size/2,Math.min(640-size/2,cx));cy=Math.max(size/2,Math.min(640-size/2,cy));graph.setAttribute("viewBox",[cx-size/2,cy-size/2,size,size].join(" "));}
function item(text:string,extra?:string){const d=document.createElement("div");d.className="detail-item";const a=document.createElement("strong");a.textContent=text;d.append(a);if(extra){const p=document.createElement("p");p.textContent=extra;d.append(p);}return d;}
async function showDetail(id:string){selected=id;const epoch=++detailEpoch;for(const [k,g] of nodes)g.classList.toggle("selected",k===id);graph.classList.toggle("has-selection",id!=="core");for(const s of spheres)document.getElementById("link-"+s.id)?.classList.toggle("selected-link",s.id===id);const s=spheres.find(x=>x.id===id);el("detail-title").textContent=s?s.name+" · "+(counts[id]??0):"Ядро Amatsureina";el("detail-description").textContent=s?.desc??"Единая SQLite · шесть связанных сфер";const list=el("detail-items");list.replaceChildren();try{
 if(id==="history"){const data=await request<Chat[]>("/api/conversations");if(epoch!==detailEpoch)return;for(const c of data){const b=document.createElement("button");b.className="history-item";b.textContent=c.title;b.addEventListener("click",()=>void openChat(c.id));list.append(b);}if(!data.length)list.append(item("История пока пуста"));}
 else if(id==="chat")list.append(item("Текущий диалог",el("chat-title").textContent??""));
 else if(id==="core"){const h=await request<Health>("/api/health");if(epoch===detailEpoch)list.append(item("Core "+h.version,"SQLite · схема "+h.schema));}
 else{const data=await request<Entry[]>("/api/entries?category="+id);if(epoch!==detailEpoch)return;for(const e of data)list.append(item(e.title,e.content));if(!data.length)list.append(item("Записей пока нет"));}
 }catch(e){if(epoch===detailEpoch)list.append(item("Ошибка загрузки",String(e)));}}
function render(data:Message[]){const list=el("messages");list.replaceChildren();if(!data.length){const p=document.createElement("p");p.className="empty";p.textContent="Начни разговор. Сообщения сохраняются локально.";list.append(p);}for(const m of data){const block=document.createElement("article");block.className="message "+m.role;const a=document.createElement("small");a.textContent=m.role==="user"?"Ты":"Amatsureina";const p=document.createElement("p");p.textContent=m.content;block.append(a,p);list.append(block);}list.scrollTop=list.scrollHeight;}
async function reloadChats(){chats=await request<Chat[]>("/api/conversations");}
async function openChat(id:number){const epoch=++chatEpoch;try{const data=await request<Message[]>("/api/messages?id="+id);if(epoch!==chatEpoch)return;current=id;localStorage.setItem("amatsureina-current",String(id));el("chat-title").textContent=chats.find(c=>c.id===id)?.title??"Чат";render(data);void loadClusters(counts);el("chat-status").textContent="";}catch(e){el("chat-status").textContent=String(e);}}
async function update(){try{const [h,u]=await Promise.all([request<Health>("/api/health"),request<Overview>("/api/universe")]);for(const s of spheres){const n=u.counts[s.id]??0;const g=nodes.get(s.id)!;numbers.get(s.id)!.textContent=String(n);g.classList.toggle("has-data",n>0);if(counts[s.id]!==undefined&&counts[s.id]!==n){g.classList.remove("pulse");void g.getBoundingClientRect();g.classList.add("pulse");const line=document.getElementById("link-"+s.id)!;line.classList.remove("signal");void line.getBoundingClientRect();line.classList.add("signal");}}counts=u.counts;void loadClusters(u.counts);el("node-total").textContent=String(7+Object.values(u.counts).reduce((a,b)=>a+b,0));el("connection").textContent="● Core "+h.version;graph.classList.remove("offline");const s=spheres.find(x=>x.id===selected);if(s)el("detail-title").textContent=s.name+" · "+(counts[s.id]??0);}catch{el("connection").textContent="● Ядро недоступно";graph.classList.add("offline");}}
async function diagnostics(){try{const [d,events]=await Promise.all([request<Diagnostics>("/api/diagnostics"),request<{message:string;created_at:string}[]>("/api/events")]);const b=el("diagnostic-body");b.replaceChildren(item("Стабильность",d.score===null?"Проверка…":d.score+"%"),item("Запуск",String(d.startup_ms??"—")+" мс"),item("Время работы",d.uptime_seconds+" с"),item("Восстановление",d.recovered?"После аварии":"Обычный запуск"));for(const [k,v] of Object.entries(d.checks))b.append(item(k,(v===null?"Ожидание":v?"OK":"Ошибка")+" · "+(d.details[k]??"")));b.append(item("Журнал ядра"));for(const e of events)b.append(item(e.created_at,e.message));}catch(e){el("diagnostic-body").textContent=String(e);}}
initGraph();
for(const s of spheres){const b=document.createElement("button");b.className="legend-key";const dot=document.createElement("span");dot.className="legend-dot";dot.setAttribute("data-color",s.id);b.append(dot,document.createTextNode(s.name));b.addEventListener("click",()=>void showDetail(s.id));el("legend").append(b);}
el("plus").addEventListener("click",()=>setZoom(zoom*1.25));el("minus").addEventListener("click",()=>setZoom(zoom/1.25));el("reset").addEventListener("click",()=>setZoom(1));
graph.addEventListener("wheel",e=>{e.preventDefault();const p=graph.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=graph.getScreenCTM();if(m){const q=p.matrixTransform(m.inverse()),n=Math.min(6,Math.max(1,zoom*(e.deltaY<0?1.15:1/1.15)));cx=q.x+(cx-q.x)*zoom/n;cy=q.y+(cy-q.y)*zoom/n;setZoom(n);}}, {passive:false});
el("full").addEventListener("click",()=>{const p=document.fullscreenElement?document.exitFullscreen():el("universe").requestFullscreen();void p.catch(e=>{el("detail-description").textContent=String(e);});});
el("settings").addEventListener("click",()=>{(el("diagnostic") as HTMLDialogElement).showModal();void diagnostics();});el("close").addEventListener("click",()=> (el("diagnostic") as HTMLDialogElement).close());el("refresh").addEventListener("click",()=>void diagnostics());
el("new-chat").addEventListener("click",async()=>{const b=el("new-chat") as HTMLButtonElement;if(b.disabled)return;b.disabled=true;try{const c=await request<Chat>("/api/conversations",{});await reloadChats();await openChat(c.id);await update();if(selected==="history")await showDetail("history");}catch(e){el("chat-status").textContent=String(e);}finally{b.disabled=false;}});
el("composer").addEventListener("submit",async e=>{e.preventDefault();const input=el("message") as HTMLTextAreaElement,b=el("send") as HTMLButtonElement;if(b.disabled||!input.value.trim())return;b.disabled=true;const content=input.value;try{let id=current;if(id===null){const c=await request<Chat>("/api/conversations",{});id=c.id;}await request("/api/messages",{id,content});if(input.value===content)input.value="";await reloadChats();await openChat(id);el("chat-status").textContent="Сообщение сохранено. ИИ не подключён.";await update();if(selected==="history")await showDetail("history");}catch(err){el("chat-status").textContent=String(err);}finally{b.disabled=false;}});
void(async()=>{try{await reloadChats();const saved=Number(localStorage.getItem("amatsureina-current"));const first=chats.find(c=>c.id===saved)??chats[0];if(first)await openChat(first.id);else render([]);}catch(e){el("chat-status").textContent=String(e);}await update();})();setInterval(()=>void update(),10000);

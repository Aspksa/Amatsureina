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
 const res=await fetch(path,{cache:"no-store",signal:AbortSignal.timeout(path.startsWith("/api/cloud/")&&body!==undefined?110000:10000),...(body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});if(!res.ok){const detail=await res.json().catch(()=>({}));throw Error(detail.error??("HTTP "+res.status));}return await res.json() as T;
}
const spheres=[
{id:"soul",name:"Душа",color:"#f6d575",desc:"Личность и ценности. ИИ-помощник формирует черновики характера и ценностей."},
{id:"agents",name:"Агенты",color:"#efa66d",desc:"Реестр агентов. ИИ-помощник анализирует задачи и составляет планы."},
{id:"skills",name:"Скилы",color:"#ef678b",desc:"Реестр навыков. ИИ-помощник формирует черновики навыков."},
{id:"memory",name:"Память",color:"#78c9b0",desc:"Долговременное хранилище. Автоматический поиск пока не подключён."},
{id:"chat",name:"Чат",color:"#92c4f7",desc:"Текущий диалог и вся сохранённая история. Ответы через Cloud.ru."},
{id:"vk",name:"Группы ВК",color:"#468cfe",desc:"Локальный реестр сообществ. VK API пока не подключён."}];
let current:number|null=null, chats:Chat[]=[], counts:Record<string,number>={}, selected="core", zoom=1,cx=320,cy=320,detailEpoch=0,chatEpoch=0;
const nodes=new Map<string,SVGElement>(),numbers=new Map<string,SVGElement>();
const positions:Record<string,[number,number]>={soul:[180,125],agents:[460,155],skills:[128,353],memory:[500,365],chat:[320,520],vk:[320,75]};
const origin:[number,number]=[320,290];
const anchors=JSON.parse(JSON.stringify(positions)) as Record<string,[number,number]>;
const clusterSize=new Map<string,number>(), previousIds=new Map<string,Set<number>>();
const crossPairs=[["soul","agents"],["skills","agents"],["chat","memory"],["soul","memory"],["vk","agents"],["vk","skills"],["vk","memory"]];
const layers=new Map<string,SVGElement>(),clusterLinks=new Map<string,SVGElement>();
const rendered=new Map<string,string>();
let graphRevision=0;
let innerId:string|null=null;
const innerRecords=new Map<string,GraphRecord[]>();
function closeInner(){innerId=null;graph.classList.remove("inner-mode");document.getElementById("inner-world")?.remove();el("atlas-back").hidden=true;el("atlas-enter").hidden=selected==="core";manualCamera=false;setZoom(1);}
function drawInner(id:string){
 const s=spheres.find(s=>s.id===id);if(!s)return;
 document.getElementById("inner-world")?.remove();
 const world=svg("g",{id:"inner-world"});graph.append(world);
 const records=innerRecords.get(id)??[];
 const ornament=svg("g",{transform:"translate(320 320)"});ornament.append(celestialShell(id,s.color,true));world.append(ornament);
 world.append(svg("circle",{cx:320,cy:320,r:262,stroke:s.color,"stroke-width":.6,fill:"none",opacity:.18}),svg("circle",{cx:320,cy:320,r:164,stroke:s.color,"stroke-width":.5,fill:"none",opacity:.24}),svg("circle",{cx:320,cy:320,r:86,fill:"url(#glow-"+id+")"}),svg("circle",{cx:320,cy:320,r:6,fill:"#fff"}),label(320,355,s.name,{fill:s.color,"font-size":19}),label(320,378,records.length+" отображаемых записей",{fill:"#b5ada0","font-size":11}));
 const points=records.map((r,i)=>{const a=i*2.399963,rad=100+Math.sqrt(i+1)*20;return {r,x:320+Math.cos(a)*rad,y:320+Math.sin(a)*rad*.9};});
 for(const [i,p] of points.entries()){const parent=i<3?{x:320,y:320}:points[Math.floor((i-3)/2)];world.append(svg("line",{x1:parent.x,y1:parent.y,x2:p.x,y2:p.y,stroke:s.color,class:"record-link"}));}
 for(const p of points){const g=svg("g",{transform:"translate("+p.x+" "+p.y+")",class:"inner-record",tabindex:0,role:"button","aria-label":p.r.title});g.append(svg("circle",{r:29,fill:"url(#glow-"+id+")"}),svg("circle",{r:3.5,fill:"#fff9df"}),label(0,17,p.r.title.replace(/\s+/g," ").slice(0,18),{fill:s.color,"font-size":8,class:"inner-label"}));const title=svg("title");title.textContent=p.r.title;g.append(title);const inspect=()=>{el("detail-title").textContent=p.r.title.slice(0,120);el("detail-items").replaceChildren(item("Запись",p.r.title));if(id==="chat"&&p.r.kind==="conversation")void openChat(p.r.id);};g.addEventListener("click",inspect);g.addEventListener("keydown",e=>{if((e as KeyboardEvent).key==="Enter")inspect();});world.append(g);}
 if(!records.length)world.append(label(320,416,"Записей пока нет",{fill:"#a39a88","font-size":12}));scheduleLabels();
}
function enterInner(id:string){if(id==="core")return;innerId=id;graph.classList.add("inner-mode");el("atlas-back").hidden=false;el("atlas-enter").hidden=true;manualCamera=true;setZoom(1);drawInner(id);}

const glyphs:Record<string,string>={soul:"M0 -9L8 -3 5 7 -5 7 -8 -3Z M0 -9V7 M-8 -3L8 -3",agents:"M-7 6L0 -8 7 6Z M-7 6H7 M0 -8V2",skills:"M2 -9L-6 2H0L-2 9 7 -2H1Z",memory:"M-7 -5H7V5H-7Z M-7 0H7 M0 -5V5",chat:"M-8 -6H8V4H1L-4 9V4H-8Z M-4 -1H4",vk:"M-8 -5L-3 6 0 0 3 6 8 -5"};
const motion=matchMedia("(prefers-reduced-motion: reduce)");
function polygonPath(n:number,r:number,angle=0){return Array.from({length:n},(_,i)=>{const a=angle+i*Math.PI*2/n;return (i?"L":"M")+(Math.cos(a)*r).toFixed(2)+" "+(Math.sin(a)*r).toFixed(2);}).join(" ")+"Z";}
function celestialShell(id:string,color:string,large=false){
 const scale=large?1.7:1;
 const g=svg("g",{class:"celestial-shell","aria-hidden":"true","pointer-events":"none"});
 const cloud=svg("g",{class:"nebula-cloud"});
 for(let i=0;i<5;i++){const a=i*2.399963;cloud.append(svg("ellipse",{cx:Math.cos(a)*17*scale,cy:Math.sin(a)*13*scale,rx:75*scale,ry:38*scale,transform:"rotate("+(i*37)+" 0 0)",fill:"url(#nebula-"+id+")",opacity:.34}));}
 g.append(cloud);
 const spec:Record<string,[number,number,number]>={soul:[6,31,45],agents:[3,36,47],skills:[5,33,43],memory:[8,32,49],chat:[4,32,46],vk:[6,34,48],core:[6,29,43]};
 const [n,r1,r2]=spec[id]??spec.core;
 for(let j=0;j<3;j++){const layer=svg("g",{class:"celestial-orbit orbit-spin-"+j});
 const r=(j===0?r1:j===1?r2:r2+10)*scale;
 layer.append(svg("ellipse",{rx:r,ry:r*(j===1?.46:.84),transform:"rotate("+(j*57+(id==="chat"?25:0))+")",stroke:color,fill:"none","stroke-width":j===0?.8:.45,opacity:j===0?.55:.32,"stroke-dasharray":j===2?"1.4 4.5":"none"}));
 for(let k=0;k<4;k++){const a=k*Math.PI/2+j;layer.append(svg("circle",{cx:Math.cos(a)*r,cy:Math.sin(a)*r*.7,r:k===0?1.7:.8,fill:color,opacity:.8}));}g.append(layer);}
 const sacred=svg("g",{class:"sacred-lines",stroke:color,fill:"none","stroke-width":.55,opacity:.49});
 sacred.append(svg("path",{d:polygonPath(n,r1*scale,-Math.PI/2)}),svg("path",{d:polygonPath(n,r1*scale,Math.PI/n-Math.PI/2),opacity:.65}));
 if(id==="core"||id==="soul"){for(let j=0;j<6;j++){const a=j*Math.PI/3;sacred.append(svg("circle",{cx:Math.cos(a)*16*scale,cy:Math.sin(a)*16*scale,r:16*scale}));}}
 if(id==="memory"){for(let j=0;j<4;j++){const a=j*Math.PI/2;sacred.append(svg("path",{d:"M0 0L"+Math.cos(a)*r2+" "+Math.sin(a)*r2}));}}
 if(id==="chat")sacred.append(svg("path",{d:"M-42 0 Q-21 -31 0 0 T42 0 M-42 0 Q-21 31 0 0 T42 0"}));
 g.append(sacred);
 const dust=svg("g",{class:"celestial-dust"});
 for(let i=0;i<19;i++){const a=i*2.399963,r=(23+(i%7)*5.1)*scale;dust.append(svg("circle",{cx:Math.cos(a)*r,cy:Math.sin(a)*r*.78,r:i%5===0?1.25:.55,fill:i%5===0?"#fff7e2":color,opacity:.25+(i%4)*.17}));}
 g.append(dust);return g;
}
function moduleGlyph(id:string,color:string){return svg("path",{d:glyphs[id]??"",stroke:color,"stroke-width":1.1,"stroke-linecap":"round","stroke-linejoin":"round",fill:"none",class:"module-glyph",transform:"translate(-1 -23)","pointer-events":"none"});}
let collisionFrame=0;
function scheduleLabels(){if(collisionFrame)return;collisionFrame=requestAnimationFrame(()=>{collisionFrame=0;const labels=Array.from(graph.querySelectorAll<SVGElement>(innerId?"#inner-world .inner-label":".sphere .node-tag,.sphere .sphere-count,.sphere .record-label,.core-node text"));for(const l of labels)l.classList.remove("label-collision");const occupied:DOMRect[]=[];const bounds=graph.getBoundingClientRect();for(const l of labels.sort((a,b)=>{const rank=(x:SVGElement)=>x.classList.contains("record-label")||x.classList.contains("inner-label")?2:x.classList.contains("sphere-count")?1:0;return rank(a)-rank(b);})){const r=l.getBoundingClientRect();if(!r.width||!r.height||r.right<bounds.left||r.left>bounds.right||r.bottom<bounds.top||r.top>bounds.bottom)continue;const parent=l.closest(".record-node,.inner-record");if(parent?.matches(":hover,:focus-within"))continue;if(occupied.some(q=>r.left<q.right+3&&r.right>q.left-3&&r.top<q.bottom+2&&r.bottom>q.top-2)){l.classList.add("label-collision");}else occupied.push(r);}});}
let waveAt=0;
function energyWave(role:string){if(motion.matches)return;const now=performance.now();if(now-waveAt<600)return;waveAt=now;const p=innerId?[320,320]:positions[role]??origin;const color=spheres.find(s=>s.id===role)?.color??"#f6d575";const wave=svg("g",{transform:"translate("+p.join(" ")+")",class:"response-wave","pointer-events":"none"});for(let i=0;i<3;i++)wave.append(svg("circle",{r:14,fill:"none",stroke:color,"stroke-width":1.2,class:"wave-ring wave-"+i}));graph.append(wave);window.setTimeout(()=>wave.remove(),1900);}
function focusSphere(id:string){if(innerId||id==="core"||!positions[id])return;manualCamera=true;[cx,cy]=positions[id];setZoom(1.7);}

function initGraph(){
 const defs=svg("defs");
 for(const [id,color] of [["core","#f8f2de"],...spheres.map(s=>[s.id,s.color])]){
  const g=svg("radialGradient",{id:"glow-"+id});
  for(const [offset,opacity] of [[0,1],[5,1],[11,.85],[23,.36],[48,.10],[74,.025],[100,0]])g.append(svg("stop",{offset:offset+"%","stop-color":color,"stop-opacity":opacity}));
  defs.append(g);
  const neb=svg("radialGradient",{id:"nebula-"+id});for(const [offset,opacity] of [[0,.21],[35,.12],[70,.035],[100,0]])neb.append(svg("stop",{offset:offset+"%","stop-color":color,"stop-opacity":opacity}));defs.append(neb);
 }
 graph.append(defs);
 const stars=svg("g",{id:"stars-far","aria-hidden":"true","pointer-events":"none"});const near=svg("g",{id:"stars-near","aria-hidden":"true","pointer-events":"none"});
 for(let i=0;i<850;i++){
  const x=((Math.sin(i*127.1+11)*43758.5453)%1+1)%1*640,y=((Math.sin(i*311.7+6)*12983.147)%1+1)%1*640;
  (i%7===0?near:stars).append(svg("circle",{cx:x,cy:y,r:i%29===0?1.05:.28+(i%3)*.13,opacity:.09+(i%7)*.055,fill:i%9===0?"#e6c58e":"#a7a9be"}));
 }
 graph.append(stars,near);
 const links=svg("g",{class:"network-links"});
 for(const s of spheres){
  const [x,y]=positions[s.id];
  links.append(svg("path",{d:"M"+origin.join(" ")+" L"+x+" "+y,stroke:s.color,class:"link",id:"link-"+s.id}));
 }
 graph.append(links);
 const cross=svg("g",{class:"cross-links","aria-hidden":"true"});
 for(const [a,b] of crossPairs){
  const [x,y]=positions[a],[u,v]=positions[b];cross.append(svg("path",{d:"M"+x+" "+y+" L"+u+" "+v,stroke:"#887e68",class:"cross-link",id:"cross-"+a+"-"+b}));
 }
 graph.append(cross);
 for(const s of spheres){
  const [x,y]=positions[s.id];
  const g=svg("g",{transform:"translate("+x+" "+y+")",tabindex:0,role:"button","aria-label":s.name,class:"sphere","data-module":s.id});
  const branch=svg("g",{class:"branches"}), records=svg("g",{class:"record-nodes"});
  clusterLinks.set(s.id,branch);layers.set(s.id,records);g.append(celestialShell(s.id,s.color),branch,records);g.classList.add("arrival-"+spheres.indexOf(s));
  g.append(svg("circle",{r:53,fill:"url(#glow-"+s.id+")",class:"halo"}),svg("circle",{r:28,stroke:s.color,class:"rim outer"}),svg("circle",{r:18,stroke:s.color,class:"rim"}),svg("circle",{r:7,fill:s.color,opacity:.34}),svg("circle",{r:3.6,fill:"#fff9df",class:"seed"}));
  g.append(svg("path",{d:"M-13 0H13 M0 -13V13 M-5 -5L5 5 M5 -5L-5 5",stroke:s.color,"stroke-width":.6,opacity:.8,class:"star-rays"}));
  g.append(moduleGlyph(s.id,s.color));
  const tag=svg("g",{class:"node-tag",transform:"translate(0 32)"});
  const w=Math.max(54,s.name.length*6.8+22);
  tag.append(svg("rect",{x:-w/2,y:-10,width:w,height:20,rx:2,fill:"#100e0b",stroke:s.color,class:"tag-bg"}),label(0,4,s.name,{fill:s.color,class:"sphere-name"}));g.append(tag);
  const number=label(0,58,"—",{class:"sphere-count"});g.append(number);numbers.set(s.id,number);
  const title=svg("title");title.textContent=s.name+" — "+s.desc;g.append(title);
  g.addEventListener("click",()=>{void showDetail(s.id);focusSphere(s.id);});g.addEventListener("dblclick",()=>enterInner(s.id));g.addEventListener("keydown",e=>{const k=(e as KeyboardEvent).key;if(k==="Enter"||k===" "){e.preventDefault();void showDetail(s.id);}});
  graph.append(g);nodes.set(s.id,g);
 }
 const core=svg("g",{transform:"translate("+origin.join(" ")+")",tabindex:0,role:"button","aria-label":"Ядро",class:"core-node"});
 core.append(celestialShell("core","#e6bd77",true),svg("circle",{r:75,fill:"url(#glow-core)",class:"halo"}),svg("circle",{r:20,class:"core-ring"}),svg("circle",{r:10,class:"core-ring inner"}),svg("path",{d:"M-30 0H30 M0 -30V30 M-12 -12L12 12 M12 -12L-12 12 M-22 -8L22 8 M8 -22L-8 22",stroke:"#fff9ed","stroke-width":.6,opacity:.8}),svg("circle",{r:4,fill:"#fff9ed",class:"core-seed"}),label(0,35,"AMATSUREINA",{fill:"#efeadb","font-size":10,"letter-spacing":1.1}),label(0,48,"CORE",{fill:"#b4ada0","font-size":8}));
 core.addEventListener("click",()=>void showDetail("core"));core.addEventListener("keydown",e=>{const k=(e as KeyboardEvent).key;if(k==="Enter"||k===" "){e.preventDefault();void showDetail("core");}});graph.append(core);
}
type GraphRecord={id:number;title:string;kind?:"conversation"|"message"};
function renderCluster(id:string,items:GraphRecord[]){
 innerRecords.set(id,items);if(innerId===id)drawInner(id);
 const signature=JSON.stringify(items);if(rendered.get(id)===signature)return;rendered.set(id,signature);
 const color=spheres.find(s=>s.id===id)!.color,layer=layers.get(id)!,lines=clusterLinks.get(id)!;
 const prior=previousIds.get(id),next=new Set(items.map(x=>x.id));previousIds.set(id,next);
 layer.replaceChildren();lines.replaceChildren();
 const points=items.map((record,i)=>{const a=i*2.399963+record.id*.017,r=31+Math.sqrt(i+1)*8.5;const shape=id==="chat"?.56:id==="memory"?.96:id==="skills"?.72:.85;const ripple=id==="soul"?1+.11*Math.cos(6*a):id==="agents"?1+.16*Math.cos(3*a):id==="vk"?1+.09*Math.cos(6*a):1;return {x:Math.cos(a)*r*ripple,y:Math.sin(a)*r*shape*ripple};});
 // Bounded local spring/repulsion solver; no perpetual quadratic simulation.
 for(let step=0;step<36;step++){
  for(let i=0;i<points.length;i++){
   const p=points[i];let fx=-p.x*.016,fy=-p.y*.016;
   for(let j=0;j<points.length;j++){if(i===j)continue;const q=points[j],dx=p.x-q.x,dy=p.y-q.y,d=Math.max(.2,Math.hypot(dx,dy));if(d<15){fx+=dx/d*(15-d)*.13;fy+=dy/d*(15-d)*.13;}}
   const parent=i>1?points[Math.floor((i-1)/2)]:{x:0,y:0};const dx=parent.x-p.x,dy=parent.y-p.y,d=Math.max(.2,Math.hypot(dx,dy));if(d>36){fx+=dx/d*(d-36)*.035;fy+=dy/d*(d-36)*.035;}
   p.x+=fx;p.y+=fy;const r=Math.hypot(p.x,p.y);if(r<30){const a=Math.atan2(p.y,p.x);p.x=Math.cos(a)*30;p.y=Math.sin(a)*30;}
  }
 }
 for(const [i,record] of items.entries()){
  const {x,y}=points[i],parent=i>1?points[Math.floor((i-1)/2)]:{x:0,y:0},born=prior!==undefined&&!prior.has(record.id);
  lines.append(svg("line",{x1:parent.x,y1:parent.y,x2:x,y2:y,stroke:color,class:"record-link"+(born?" new-link":"")}));
  if(i>2&&i%3===0){const q=points[i-1];lines.append(svg("line",{x1:q.x,y1:q.y,x2:x,y2:y,stroke:color,class:"record-link extra-link"}));}
  const node=svg("g",{transform:"translate("+x+" "+y+")",class:"record-node"+(born?" newborn":""),tabindex:0,role:"button","aria-label":record.title});
  const light=svg("g",{class:"record-light "+("twinkle-"+(record.id%4))});
  light.append(svg("circle",{r:20,fill:"url(#glow-"+id+")"}),svg("circle",{r:i%4===0?3.5:2,fill:color}),svg("circle",{r:1.2,fill:"#fff5e0"}));node.append(light);
  if(born){const ring=svg("circle",{r:5,stroke:color,fill:"none",class:"birth-ring"});node.append(ring);const flare=svg("path",{d:"M-15 0H15 M0 -15V15 M-7 -7L7 7 M7 -7L-7 7",stroke:"#fff9df","stroke-width":.8,class:"birth-flare"});node.append(flare);window.setTimeout(()=>flare.remove(),1500);ring.addEventListener("animationend",()=>ring.remove(),{once:true});}
  const title=svg("title");title.textContent=record.title;node.append(title);
  node.append(label(7,-7,record.title.replace(/\s+/g," ").slice(0,32),{"text-anchor":"start",fill:color,class:"record-label"+(i<3?" primary-label":"")}));
  const inspect=(e:Event)=>{e.stopPropagation();selected=id;el("detail-title").textContent=record.title;el("detail-description").textContent=spheres.find(s=>s.id===id)!.name+" · "+(record.kind==="message"?"сообщение":record.kind==="conversation"?"диалог":"запись")+" #"+Math.abs(record.id);el("detail-items").replaceChildren(item("Запись",record.title));if(id==="chat"&&record.kind==="conversation"){void openChat(record.id);void showDetail("chat");}if(id==="vk")void showDetail("vk");};
  node.addEventListener("click",inspect);node.addEventListener("keydown",e=>{if((e as KeyboardEvent).key==="Enter")inspect(e);});
  layer.append(node);
 }
 clusterSize.set(id,Math.max(58,...points.map(p=>Math.hypot(p.x,p.y)+18)));
 if(prior&&items.some(r=>!prior.has(r.id))) growth=true;scheduleLabels();
}
async function loadClusters(next:Record<string,number>){
 const epoch=++graphRevision;
 await Promise.all(spheres.map(async s=>{
  const id=s.id;
  const key=id==="chat"?id+":"+current+":"+(next[id]??0)+":"+(next.history??0):id+":"+(next[id]??0);
  if(clusterKeys.get(id)===key)return;
  try{
   let data:GraphRecord[]=[];
   if(id==="chat"){
    const history=await request<Chat[]>("/api/conversations");
    const messages=current===null?[]:await request<Message[]>("/api/messages?id="+current);
    const recent=history.slice(0,24);
    const active=history.find(c=>c.id===current);
    if(active&&!recent.some(c=>c.id===active.id))recent[recent.length-1]=active;
    data=[...recent.map(c=>({id:c.id,title:c.title,kind:"conversation" as const})),...messages.slice(-24).map(m=>({id:-m.id,title:m.content,kind:"message" as const}))];
   }
   else if(id==="vk")data=(await request<VkGroup[]>("/api/vk/groups")).map(g=>({id:g.id,title:g.title}));
   else data=(await request<Entry[]>("/api/entries?category="+id)).map(e=>({id:e.id,title:e.title}));
   if(epoch!==graphRevision)return;renderCluster(id,data.slice(0,id==="vk"?50:48));clusterKeys.set(id,key);
  }catch{ /* retain last successful graph */ }
 }));
 if(epoch===graphRevision){relayout();updateStats();}
}
const clusterKeys=new Map<string,string>();
let growth=false, layoutLoaded=false, layoutEpoch=0, saveTimer=0, cameraFrame=0, manualCamera=false;
let camera={x:320,y:320,z:1};
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
function drawPositions(){
 for(const s of spheres){const [x,y]=positions[s.id];nodes.get(s.id)!.setAttribute("transform","translate("+x+" "+y+")");document.getElementById("link-"+s.id)!.setAttribute("d","M"+origin.join(" ")+" L"+x+" "+y);}
 for(const [a,b] of crossPairs){const [x,y]=positions[a],[u,v]=positions[b];document.getElementById("cross-"+a+"-"+b)!.setAttribute("d","M"+x+" "+y+" L"+u+" "+v);}
}
async function loadLayout(){try{const p=await request<Record<string,[number,number]>>("/api/atlas/layout");for(const s of spheres){const v=p[s.id];if(Array.isArray(v)&&v.length===2&&v.every(Number.isFinite))positions[s.id]=v;}drawPositions();}catch{}finally{layoutLoaded=true;}}
function relayout(){
 if(!layoutLoaded)return;
 const target=JSON.parse(JSON.stringify(positions)) as Record<string,[number,number]>;
 for(let step=0;step<65;step++){
  for(const s of spheres){
   const p=target[s.id],a=anchors[s.id];let fx=(a[0]-p[0])*.025,fy=(a[1]-p[1])*.025;
   for(const t of spheres){if(t.id===s.id)continue;const q=target[t.id],dx=p[0]-q[0],dy=p[1]-q[1],d=Math.max(.2,Math.hypot(dx,dy)),gap=(clusterSize.get(s.id)??58)+(clusterSize.get(t.id)??58)+20;if(d<gap){fx+=dx/d*(gap-d)*.15;fy+=dy/d*(gap-d)*.15;}}
   const dx=p[0]-origin[0],dy=p[1]-origin[1],d=Math.max(.2,Math.hypot(dx,dy));if(d<105){fx+=dx/d*(105-d)*.25;fy+=dy/d*(105-d)*.25;}
   const margin=Math.min(115,Math.max(60,clusterSize.get(s.id)??58));p[0]=clamp(p[0]+fx,margin,640-margin);p[1]=clamp(p[1]+fy,margin,640-margin);
  }
 }
 const moved=spheres.some(s=>Math.hypot(target[s.id][0]-positions[s.id][0],target[s.id][1]-positions[s.id][1])>.8);
 if(moved){const epoch=++layoutEpoch,start=performance.now(),from=JSON.parse(JSON.stringify(positions)) as Record<string,[number,number]>;
 const tick=(now:number)=>{if(epoch!==layoutEpoch)return;const t=clamp((now-start)/650,0,1),e=1-Math.pow(1-t,3);for(const s of spheres){const p=from[s.id],q=target[s.id];positions[s.id]=[p[0]+(q[0]-p[0])*e,p[1]+(q[1]-p[1])*e];}drawPositions();if(t<1)requestAnimationFrame(tick);else{scheduleLabels();clearTimeout(saveTimer);saveTimer=window.setTimeout(()=>void request("/api/atlas/layout",{positions}).catch(()=>{}),500);}};requestAnimationFrame(tick);}
 if(growth&&!manualCamera){const n=Math.min(.9,zoom);setZoom(n);growth=false;}else if(growth){growth=false;}
}
function updateStats(){
 const recordCount=graph.querySelectorAll(".record-node").length,linkCount=graph.querySelectorAll(".link,.cross-link,.record-link").length;
 el("visible-nodes").textContent=String(1+spheres.length+recordCount);el("link-total").textContent=String(linkCount);
 const bars=el("segments");bars.replaceChildren();const max=Math.max(1,...spheres.map(s=>(counts[s.id]??0)+(s.id==="chat"?(counts.history??0):0)));
 for(const s of spheres){const row=document.createElement("div");row.className="segment-row";row.title=s.name+": "+((counts[s.id]??0)+(s.id==="chat"?(counts.history??0):0))+" записей";const name=document.createElement("span");name.textContent=s.name;row.append(name);const meter=document.createElement("span");meter.className="segment-meter";for(let i=0;i<12;i++){const cell=document.createElement("i");if(i<Math.ceil(((counts[s.id]??0)+(s.id==="chat"?(counts.history??0):0))/max*12))cell.classList.add("filled","meter-"+s.id);meter.append(cell);}row.append(meter);bars.append(row);}
}
function applyCamera(){const size=640/camera.z;graph.setAttribute("viewBox",[camera.x-size/2,camera.y-size/2,size,size].join(" "));graph.classList.toggle("zoom-detail",camera.z>=2);graph.classList.toggle("zoom-far",camera.z<1.15);el("zoom-value").textContent=camera.z.toFixed(1)+"×";scheduleLabels();}
function setZoom(next:number,instant=false){zoom=clamp(next,.65,20);if(zoom<=1){cx=320;cy=320;}const size=640/zoom;cx=size>=640?320:clamp(cx,size/2,640-size/2);cy=size>=640?320:clamp(cy,size/2,640-size/2);cancelAnimationFrame(cameraFrame);const from={...camera},to={x:cx,y:cy,z:zoom},start=performance.now();
 if(instant||matchMedia("(prefers-reduced-motion: reduce)").matches){camera=to;applyCamera();return;}
 const tick=(now:number)=>{const t=clamp((now-start)/220,0,1),e=1-Math.pow(1-t,3);camera={x:from.x+(to.x-from.x)*e,y:from.y+(to.y-from.y)*e,z:from.z+(to.z-from.z)*e};applyCamera();if(t<1)cameraFrame=requestAnimationFrame(tick);};cameraFrame=requestAnimationFrame(tick);
}
let drag:{x:number;y:number;cx:number;cy:number}|null=null;
graph.addEventListener("pointerdown",e=>{if((e.target as Element).closest(".sphere,.core-node"))return;manualCamera=true;drag={x:e.clientX,y:e.clientY,cx:camera.x,cy:camera.y};graph.setPointerCapture(e.pointerId);graph.classList.add("dragging");});
graph.addEventListener("pointermove",e=>{if(!drag)return;const rect=graph.getBoundingClientRect(),scale=640/zoom/Math.max(1,Math.min(rect.width,rect.height));cx=drag.cx-(e.clientX-drag.x)*scale;cy=drag.cy-(e.clientY-drag.y)*scale;setZoom(zoom,true);});
function endDrag(){drag=null;graph.classList.remove("dragging");}
graph.addEventListener("pointerup",endDrag);graph.addEventListener("pointercancel",endDrag);
type Activity={id:number;source:string;target:string;kind:string;message:string};
let cursor:number|null=null,activityBusy=false;
function flashActivity(e:Activity){
 if(e.kind.startsWith("cloud_")){const stage=e.kind.slice(6);const role=e.source==="core"?e.target:e.source;paintPhase(role,stage,e.message);}
 e={...e,source:e.source==="history"?"chat":e.source,target:e.target==="history"?"chat":e.target};
 el("process").textContent=e.message;for(const id of [e.source,e.target]){const n=nodes.get(id);if(n){n.classList.toggle("module-error",e.kind==="error"&&id===e.target);if(e.kind==="recovered")n.classList.remove("module-error");n.classList.remove("pulse");void n.getBoundingClientRect();n.classList.add("pulse");}}
 const a=e.source==="core"?origin:positions[e.source],b=e.target==="core"?origin:positions[e.target];if(!a||!b||e.source===e.target)return;
 const trace=svg("path",{d:"M"+a.join(" ")+" L"+b.join(" "),stroke:spheres.find(s=>s.id===e.target)?.color??"#fff",class:"activity-trace",pathLength:1});graph.append(trace);trace.addEventListener("animationend",()=>trace.remove(),{once:true});setTimeout(()=>trace.remove(),1800);
}
async function pollActivity(){if(activityBusy)return;activityBusy=true;try{const data=await request<{cursor:number;events:Activity[]}>("/api/atlas/activity"+(cursor===null?"":"?after="+cursor));cursor=data.cursor;for(const e of data.events.slice(-20))flashActivity(e);if(data.events.length)void update();}catch{}finally{activityBusy=false;}}

function item(text:string,extra?:string){const d=document.createElement("div");d.className="detail-item";const a=document.createElement("strong");a.textContent=text;d.append(a);if(extra){const p=document.createElement("p");p.textContent=extra;d.append(p);}return d;}
type VkGroup={id:number;title:string;url:string;status:string};
function renderVk(list:HTMLElement,data:VkGroup[]){
 const form=document.createElement("form");form.className="vk-form";
 const url=document.createElement("input");url.placeholder="https://vk.ru/название";url.required=true;url.maxLength=512;url.setAttribute("aria-label","Ссылка на сообщество");
 const title=document.createElement("input");title.placeholder="Название (необязательно)";title.maxLength=160;title.setAttribute("aria-label","Название сообщества");
 const add=document.createElement("button");add.type="submit";add.textContent="＋ Добавить";
 const status=document.createElement("p");status.setAttribute("role","status");form.append(url,title,add,status);
 form.addEventListener("submit",async e=>{e.preventDefault();if(add.disabled)return;add.disabled=true;try{await request("/api/vk/groups",{url:url.value,title:title.value});await update();if(selected==="vk")await showDetail("vk");}catch(err){status.textContent=String(err);}finally{add.disabled=false;}});
 list.append(form);
 const info=document.createElement("p");info.textContent="Сообществ: "+data.length+" · API не подключён. Статистика и публикации недоступны.";list.append(info);
 const search=document.createElement("input");search.placeholder="Поиск по названию или ссылке";search.setAttribute("aria-label","Поиск групп");search.className="vk-search";list.append(search);
 const rows=document.createElement("div");list.append(rows);
 function draw(){rows.replaceChildren();const q=search.value.toLowerCase();for(const g of data.filter(g=>(g.title+" "+g.url).toLowerCase().includes(q))){
 const row=item(g.title,"Не подключено к VK API");row.classList.add("vk-row");
 const actions=document.createElement("div");actions.className="vk-actions";
 const link=document.createElement("a");link.href=g.url;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Открыть ВК";
 const remove=document.createElement("button");remove.textContent="Убрать из списка";remove.type="button";remove.addEventListener("click",async()=>{if(!confirm("Убрать сообщество только из локального списка?"))return;remove.disabled=true;try{await request("/api/vk/groups/remove",{id:g.id});await update();if(selected==="vk")await showDetail("vk");}catch(err){status.textContent=String(err);remove.disabled=false;}});
 actions.append(link,remove);row.append(actions);rows.append(row);}
 if(!rows.childElementCount)rows.append(item("Нет сообществ"));
 }
 search.addEventListener("input",draw);draw();
}
async function showDetail(id:string){if(innerId&&innerId!==id)closeInner();selected=id;el("atlas-enter").hidden=id==="core"||innerId!==null;const epoch=++detailEpoch;for(const [k,g] of nodes)g.classList.toggle("selected",k===id);graph.classList.toggle("has-selection",id!=="core");for(const s of spheres)document.getElementById("link-"+s.id)?.classList.toggle("selected-link",s.id===id);const s=spheres.find(x=>x.id===id);el("detail-title").textContent=s?s.name+" · "+((counts[id]??0)+(id==="chat"?(counts.history??0):0)):"Ядро Amatsureina";el("detail-description").textContent=s?.desc??"Единая SQLite · шесть связанных сфер";const list=el("detail-items");list.replaceChildren();try{
 if(id==="chat"){
 const data=await request<Chat[]>("/api/conversations");if(epoch!==detailEpoch)return;
 list.append(item("Текущий диалог",el("chat-title").textContent??""),item("История", (counts.history??data.length)+" диалогов · "+(counts.chat??0)+" сообщений"));
 const search=document.createElement("input");search.className="chat-search";search.placeholder="Поиск по названию диалога";search.setAttribute("aria-label","Поиск диалогов");list.append(search);
 const rows=document.createElement("div");list.append(rows);
 function draw(){rows.replaceChildren();const q=search.value.toLowerCase();for(const c of data.filter(c=>c.title.toLowerCase().includes(q))){const b=document.createElement("button");b.className="history-item"+(c.id===current?" current-chat":"");b.textContent=c.title;b.addEventListener("click",async()=>{await openChat(c.id);if(selected==="chat"&&epoch===detailEpoch){const head=list.firstElementChild; if(head)head.replaceWith(item("Текущий диалог",el("chat-title").textContent??""));draw();}});rows.append(b);}if(!rows.childElementCount)rows.append(item("Диалоги не найдены"));}
 search.addEventListener("input",draw);draw();
 }
 else if(id==="vk"){const data=await request<VkGroup[]>("/api/vk/groups");if(epoch!==detailEpoch)return;renderVk(list,data);}
 else if(id==="core"){const h=await request<Health>("/api/health");if(epoch===detailEpoch)list.append(item("Core "+h.version,"SQLite · схема "+h.schema));}
 else{const data=await request<Entry[]>("/api/entries?category="+id);if(epoch!==detailEpoch)return;if(id==="agents"||id==="skills"||id==="soul")moduleForm(list,id);for(const e of data)list.append(item(e.title,e.content));if(!data.length)list.append(item("Записей пока нет"));}
 }catch(e){if(epoch===detailEpoch)list.append(item("Ошибка загрузки",String(e)));}}
function render(data:Message[]){const list=el("messages");list.replaceChildren();if(!data.length){const p=document.createElement("p");p.className="empty";p.textContent="Начни разговор. Сообщения сохраняются локально.";list.append(p);}for(const m of data){const block=document.createElement("article");block.className="message "+m.role;const a=document.createElement("small");a.textContent=m.role==="user"?"Ты":"Amatsureina";const p=document.createElement("p");p.textContent=m.content;block.append(a,p);list.append(block);}list.scrollTop=list.scrollHeight;}
async function reloadChats(){chats=await request<Chat[]>("/api/conversations");}
async function openChat(id:number){const epoch=++chatEpoch;try{const data=await request<Message[]>("/api/messages?id="+id);if(epoch!==chatEpoch)return;current=id;localStorage.setItem("amatsureina-current",String(id));el("chat-title").textContent=chats.find(c=>c.id===id)?.title??"Чат";render(data);void loadClusters(counts);el("chat-status").textContent="";}catch(e){el("chat-status").textContent=String(e);}}
async function update(){try{const [h,u]=await Promise.all([request<Health>("/api/health"),request<Overview>("/api/universe")]);for(const s of spheres){const n=(u.counts[s.id]??0)+(s.id==="chat"?(u.counts.history??0):0);const g=nodes.get(s.id)!;numbers.get(s.id)!.textContent=String(n);g.classList.toggle("has-data",n>0);if(counts[s.id]!==undefined&&(counts[s.id]+(s.id==="chat"?(counts.history??0):0))!==n){g.classList.remove("pulse");void g.getBoundingClientRect();g.classList.add("pulse");const line=document.getElementById("link-"+s.id)!;line.classList.remove("signal");void line.getBoundingClientRect();line.classList.add("signal");}}counts=u.counts;void loadClusters(u.counts);el("node-total").textContent=String(1+spheres.length+Object.values(u.counts).reduce((a,b)=>a+b,0));el("connection").textContent="● Core "+h.version;graph.classList.remove("offline");const s=spheres.find(x=>x.id===selected);if(s)el("detail-title").textContent=s.name+" · "+((counts[s.id]??0)+(s.id==="chat"?(counts.history??0):0));}catch{el("connection").textContent="● Ядро недоступно";graph.classList.add("offline");}}
async function diagnostics(){try{const [d,events]=await Promise.all([request<Diagnostics>("/api/diagnostics"),request<{message:string;created_at:string}[]>("/api/events")]);const b=el("diagnostic-body");b.replaceChildren(item("Стабильность",d.score===null?"Проверка…":d.score+"%"),item("Запуск",String(d.startup_ms??"—")+" мс"),item("Время работы",d.uptime_seconds+" с"),item("Восстановление",d.recovered?"После аварии":"Обычный запуск"));for(const [k,v] of Object.entries(d.checks))b.append(item(k,(v===null?"Ожидание":v?"OK":"Ошибка")+" · "+(d.details[k]??"")));b.append(item("Журнал ядра"));for(const e of events)b.append(item(e.created_at,e.message));}catch(e){el("diagnostic-body").textContent=String(e);}}
initGraph();
 graph.classList.add("celestial-awakening");window.setTimeout(()=>graph.classList.remove("celestial-awakening"),2200);scheduleLabels();new ResizeObserver(scheduleLabels).observe(graph);
 let parallaxFrame=0;graph.addEventListener("pointermove",e=>{if(motion.matches||drag||innerId||parallaxFrame)return;const rect=graph.getBoundingClientRect();const x=(e.clientX-rect.left)/Math.max(1,rect.width)-.5,y=(e.clientY-rect.top)/Math.max(1,rect.height)-.5;parallaxFrame=requestAnimationFrame(()=>{parallaxFrame=0;el("stars-far").setAttribute("transform","translate("+x*4+" "+y*4+")");el("stars-near").setAttribute("transform","translate("+x*10+" "+y*10+")");});});graph.addEventListener("pointerleave",()=>{cancelAnimationFrame(parallaxFrame);parallaxFrame=0;el("stars-far").removeAttribute("transform");el("stars-near").removeAttribute("transform");});
el("atlas-enter").addEventListener("click",()=>enterInner(selected));el("atlas-back").addEventListener("click",closeInner);
applyCamera();
void loadLayout().then(()=>{relayout();});
void pollActivity();setInterval(()=>void pollActivity(),2000);
for(const s of spheres){const b=document.createElement("button");b.className="legend-key";const dot=document.createElement("span");dot.className="legend-dot";dot.setAttribute("data-color",s.id);b.append(dot,document.createTextNode(s.name));b.addEventListener("click",()=>{void showDetail(s.id);focusSphere(s.id);});el("legend").append(b);}
el("plus").addEventListener("click",()=>{manualCamera=true;setZoom(zoom*1.25);});el("minus").addEventListener("click",()=>{manualCamera=true;setZoom(zoom/1.25);});el("reset").addEventListener("click",()=>{manualCamera=false;setZoom(.9);});
graph.addEventListener("wheel",e=>{e.preventDefault();manualCamera=true;const p=graph.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const m=graph.getScreenCTM();if(m){const q=p.matrixTransform(m.inverse()),n=Math.min(20,Math.max(.65,zoom*(e.deltaY<0?1.15:1/1.15)));cx=q.x+(cx-q.x)*zoom/n;cy=q.y+(cy-q.y)*zoom/n;setZoom(n);}}, {passive:false});
el("full").addEventListener("click",()=>{const p=document.fullscreenElement?document.exitFullscreen():el("universe").requestFullscreen();void p.catch(e=>{el("detail-description").textContent=String(e);});});
type CloudRole="chat"|"agents"|"skills"|"soul";
type CloudSettings={has_key:boolean;models:Partial<Record<CloudRole,string>>;catalog:string[];max_tokens:number;secure_storage:boolean};
const cloudRoles:CloudRole[]=["chat","agents","skills","soul"];
let cloudSettings:CloudSettings={has_key:false,models:{},catalog:[],max_tokens:1800,secure_storage:false};
let cloudBusy=false;
type StreamEvent={type:string;text?:string;stage?:string;message?:string;model?:string};
let streaming=false;
function paintPhase(role:string,stage:string,message:string){
 const box=el("ai-phases");box.hidden=false;if(stage==="receiving")energyWave(role);
 const steps=["request","receiving","saving","done"],index=steps.indexOf(stage);
 for(const step of steps){const node=el("phase-"+step);node.classList.toggle("phase-complete",index>steps.indexOf(step)||stage==="done");node.classList.toggle("phase-active",step===stage);}
 el("ai-phase-label").textContent=role+" · "+message;box.classList.toggle("phase-error",stage==="error");
}
async function cloudStream(role:CloudRole,text:string,id:number|null,onText:(chunk:string)=>void){
 if(streaming)throw Error("Другой поток уже выполняется");
 streaming=true;let done=false;let buffer="";
 try{
  const res=await fetch("/api/cloud/stream",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role,text,id,approved:true}),signal:AbortSignal.timeout(420000),cache:"no-store"});
  if(!res.ok||!res.body)throw Error("HTTP "+res.status);
  const reader=res.body.getReader(),decoder=new TextDecoder();
  const consume=(line:string)=>{if(!line.trim())return;const event=JSON.parse(line) as StreamEvent;
   if(event.type==="delta")onText(event.text??"");
   else if(event.type==="phase")paintPhase(role,event.stage??"",event.message??"");
   else if(event.type==="error")throw Error(event.message??"Ошибка генерации");
   else if(event.type==="done"){done=true;paintPhase(role,"done","Результат сохранён");}
  };
  try{while(true){const part=await reader.read();if(part.done)break;buffer+=decoder.decode(part.value,{stream:true});let newline:number;while((newline=buffer.indexOf("\n"))>=0){consume(buffer.slice(0,newline));buffer=buffer.slice(newline+1);}}buffer+=decoder.decode();if(buffer.trim())consume(buffer);}finally{await reader.cancel().catch(()=>{});}
  if(!done)throw Error("Поток прерван; проверь историю перед повтором.");
 }catch(e){paintPhase(role,"error","Поток завершился ошибкой");throw e;}finally{streaming=false;}
}
async function streamChat(id:number,content:string){
 const list=el("messages");list.querySelector(".empty")?.remove();
 const user=document.createElement("article");user.className="message user";user.append(document.createElement("small"),document.createElement("p"));user.firstElementChild!.textContent="Ты";user.lastElementChild!.textContent=content;
 const block=document.createElement("article");block.className="message assistant";const name=document.createElement("small");name.textContent="Amatsureina · поток";const text=document.createElement("p");block.append(name,text);list.append(user,block);list.scrollTop=list.scrollHeight;
 try{await cloudStream("chat",content,id,chunk=>{text.textContent+=chunk;list.scrollTop=list.scrollHeight;});}catch(e){name.textContent="Amatsureina · незавершённый ответ";throw e;}
}

function cloudPaint(config:CloudSettings){
 cloudSettings=config;
 el("key-state").textContent=config.has_key?"Ключ сохранён (проверка доступа — кнопкой ниже)":config.secure_storage?"Ключ не сохранён":"Хранение ключа требует Windows";
 for(const role of cloudRoles){
  const select=el("model-"+role) as HTMLSelectElement;select.replaceChildren();
  const off=document.createElement("option");off.value="";off.textContent="Не подключено";select.append(off);
  for(const name of config.catalog){const opt=document.createElement("option");opt.value=name;opt.textContent=name;select.append(opt);}
  select.value=config.models[role]??"";
 }
 el("cloud-chat-status").textContent=config.has_key&&config.models.chat?"Cloud.ru · "+config.models.chat:"Локальный режим · ИИ не настроен";
}
async function cloudRefresh(){cloudPaint(await request<CloudSettings>("/api/cloud/settings"));}
async function autoCatalog(){await cloudRefresh();if(cloudSettings.has_key)await cloudAction(()=>request<CloudSettings>("/api/cloud/models",{}),"Каталог моделей обновлён автоматически.");}
async function cloudAction(fn:()=>Promise<CloudSettings>,message:string){
 if(cloudBusy)return;cloudBusy=true;const status=el("cloud-status");status.textContent="Выполняется…";
 const controls=Array.from(el("cloud-settings").querySelectorAll("button,input,select")).filter(n=>n.id!=="cloud-close") as (HTMLButtonElement|HTMLInputElement|HTMLSelectElement)[];
 for(const c of controls)c.disabled=true;
 try{cloudPaint(await fn());status.textContent=message;}catch(e){status.textContent=String(e);}finally{for(const c of controls)c.disabled=false;cloudBusy=false;}
}
function moduleForm(list:HTMLElement,role:CloudRole){
 const form=document.createElement("form");form.className="module-ai";
 const model=cloudSettings.models[role];const hint=document.createElement("p");hint.textContent=model?"Cloud.ru · "+model+" · результат сохраняется как черновик":"Выбери модель этого модуля в настройках";form.append(hint);
 const input=document.createElement("textarea");input.placeholder=role==="agents"?"Задача для ИИ-агента":role==="skills"?"Какой навык разработать?":"Какую черту личности проработать?";input.maxLength=16000;input.required=true;input.setAttribute("aria-label","Запрос к модели");
 const send=document.createElement("button");send.type="submit";send.textContent="Создать черновик через ИИ";send.disabled=!(cloudSettings.has_key&&model);
 const status=document.createElement("p");status.setAttribute("role","status");form.append(input,send,status);list.append(form);
 form.addEventListener("submit",async e=>{e.preventDefault();if(send.disabled||!input.value.trim())return;if(!confirm("Отправить запрос в Cloud.ru ("+model+")? Возможна оплата токенов. Черновик будет сохранён в SQLite."))return;send.disabled=true;status.textContent="Модель готовит черновик…";try{const output=item("Поток · "+model,"Ожидание…");form.after(output);const out=output.querySelector("p")!;out.textContent="";await cloudStream(role,input.value,null,chunk=>{out.textContent+=chunk;});status.textContent="Черновик сохранён";await update();}catch(e){status.textContent=String(e);}finally{send.disabled=false;}});
}
el("settings").addEventListener("click",()=>{(el("cloud-settings") as HTMLDialogElement).showModal();void autoCatalog().catch(e=>{el("cloud-status").textContent=String(e);});});
el("cloud-close").addEventListener("click",()=>{(el("cloud-settings") as HTMLDialogElement).close();});
el("cloud-settings").addEventListener("close",()=>{(el("cloud-key") as HTMLInputElement).value="";if(["agents","skills","soul"].includes(selected))void showDetail(selected);});
el("cloud-key-form").addEventListener("submit",e=>{e.preventDefault();const input=el("cloud-key") as HTMLInputElement;const key=input.value;input.value="";void cloudAction(async()=>{const saved=await request<CloudSettings>("/api/cloud/key",{key});cloudPaint(saved);return request<CloudSettings>("/api/cloud/models",{});},"Ключ сохранён, каталог моделей загружен.");});
el("cloud-remove").addEventListener("click",()=>{if(confirm("Удалить сохранённый ключ и выбранные модели?"))void cloudAction(()=>request<CloudSettings>("/api/cloud/key/remove",{}),"Ключ удалён из текущих настроек.");});
el("cloud-models").addEventListener("click",()=>void cloudAction(()=>request<CloudSettings>("/api/cloud/models",{}),"Список моделей получен от Cloud.ru."));
el("cloud-model-form").addEventListener("submit",e=>{e.preventDefault();const models=Object.fromEntries(cloudRoles.map(role=>[role,(el("model-"+role) as HTMLSelectElement).value]));void cloudAction(()=>request<CloudSettings>("/api/cloud/settings",{models}),"Модели сохранены.");});
el("open-diagnostics").addEventListener("click",()=>{(el("cloud-settings") as HTMLDialogElement).close();(el("diagnostic") as HTMLDialogElement).showModal();void diagnostics();});
void autoCatalog().catch(()=>{});
el("close").addEventListener("click",()=> (el("diagnostic") as HTMLDialogElement).close());el("refresh").addEventListener("click",()=>void diagnostics());
el("new-chat").addEventListener("click",async()=>{const b=el("new-chat") as HTMLButtonElement;if(b.disabled)return;b.disabled=true;try{const c=await request<Chat>("/api/conversations",{});await reloadChats();await openChat(c.id);await update();if(selected==="chat")await showDetail("chat");}catch(e){el("chat-status").textContent=String(e);}finally{b.disabled=false;}});
el("composer").addEventListener("submit",async e=>{e.preventDefault();const input=el("message") as HTMLTextAreaElement,b=el("send") as HTMLButtonElement;if(b.disabled||!input.value.trim())return;b.disabled=true;const content=input.value;const model=cloudSettings.has_key?cloudSettings.models.chat:undefined;if(model&&!confirm("Отправить сообщение и до 20 предыдущих сообщений этого чата в Cloud.ru ("+model+")? Возможна оплата токенов.")){b.disabled=false;return;}try{let id=current;if(id===null){const c=await request<Chat>("/api/conversations",{});id=c.id;}if(model){el("chat-status").textContent="Cloud.ru готовит ответ…";await streamChat(id,content);}else await request("/api/messages",{id,content});if(input.value===content)input.value="";await reloadChats();await openChat(id);el("chat-status").textContent=model?"Ответ Cloud.ru сохранён.":"Сообщение сохранено локально. Выбери модель в настройках.";await update();if(selected==="chat")await showDetail("chat");}catch(err){el("chat-status").textContent=String(err);}finally{b.disabled=false;}});
void(async()=>{try{await reloadChats();const saved=Number(localStorage.getItem("amatsureina-current"));const first=chats.find(c=>c.id===saved)??chats[0];if(first)await openChat(first.id);else render([]);}catch(e){el("chat-status").textContent=String(e);}await update();})();setInterval(()=>void update(),10000);

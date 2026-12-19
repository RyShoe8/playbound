// Adapter boundary: games supply labels and normalized snapshots, never markup.
// Coordinates run from 0 to 100, north at the top. All text is untrusted.
export const companions={
  "ark-survival-evolved":{
    title:"The Island",roster:"Dino Companion",log:"Tribe log",group:"tribes",unit:"tames",
    normalize(data){
      return {
        saved:data.saved,warnings:data.warnings,
        markers:data.tames.map(t=>({name:t.name,type:t.species,x:t.lon,y:t.lat,group:t.tribe,
          details:[t.level&&"Level "+t.level,t.sex,t.tamer&&"Tamed by "+t.tamer,t.imprint&&"Imprinted on "+t.imprint].filter(Boolean)})),
        events:data.tribes.flatMap(t=>t.logs.map(message=>({group:t.name,message,at:t.at})))
      };
    }
  }
};
export function mountWorld(root,slug,request){
  const adapter=companions[slug];
  if(!adapter)return;
  const host=document.createElement("div");
  root.replaceChildren(host);
  const panel=host.attachShadow({mode:"open"});
  function el(tag,text,cls){
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  function button(label,fn){
    const b=el("button",label);b.type="button";b.onclick=fn;return b;
  }
  panel.append(el("style",`
    :host{display:block;color:#e8f3fc;background:#0e1825;border:1px solid #293f56;border-radius:18px;padding:clamp(12px,2vw,22px);font:14px/1.5 system-ui;container-type:inline-size}
    *{box-sizing:border-box;min-width:0}h2,h3,p{margin:0}h2{font-size:22px}small,p,summary{color:#adc2d6}small{font-size:12px;display:block}
    button,input,select{font:inherit;color:inherit;background:#162739;border:1px solid #34516a;padding:9px 13px;border-radius:10px;cursor:pointer}
    input{cursor:text;flex:1 1 180px}select{max-width:100%}button:hover,button[aria-pressed=true]{background:#193d55;color:#70dcff;border-color:#35b6ee}
    button:disabled{opacity:.55}button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffdc76}
    .line{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px}.head{justify-content:space-between}.accent{color:#66d4ff;text-transform:uppercase;font-weight:750;letter-spacing:.12em}
    .split{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(220px,1fr);gap:16px}
    .grid{position:relative;aspect-ratio:1;background-color:#0d2c40;background-image:linear-gradient(#87d8ff30 1px,transparent 1px),linear-gradient(90deg,#87d8ff30 1px,transparent 1px),radial-gradient(ellipse at center,#19585b,#092237 80%);background-size:10% 10%,10% 10%,cover;border:1px solid #49738a;border-radius:13px;margin:12px}
    .axis,.dot{position:absolute;transform:translate(-50%,-50%)}.axis{color:#a3cbe0;font:11px monospace;pointer-events:none}.dot{border-radius:50%;width:20px;height:20px;padding:0;background:#48e6c0;border:2px solid #112735;box-shadow:0 0 0 3px #51e3c333;font-size:11px;font-weight:800;color:#081824}
    .dot[aria-pressed=true]{background:#ffd16f;box-shadow:0 0 0 5px #ffd16f36;color:#101a28;z-index:2}
    .list{display:grid;gap:7px;max-height:460px;overflow:auto;align-content:start;scrollbar-gutter:stable}.list button,.log,.detail{text-align:left;overflow-wrap:anywhere;padding:12px;border-radius:10px}
    .log,.detail{background:#172638;border-left:3px solid #39bff8}.detail{margin-top:10px;border-color:#ffd16f}.log small{margin-bottom:5px}.warning{color:#ffce83;margin-bottom:10px}
    @container(max-width:620px){.split{grid-template-columns:1fr}.list{max-height:300px}.line button{flex:auto}.head button{flex:0 0 auto}}
  `));
  const header=el("div",null,"line head"),title=el("div"),status=el("p"),notice=el("div");
  status.setAttribute("role","status");
  title.append(el("small","Saved world","accent"),el("h2",adapter.title),status);
  const refresh=button("Refresh",load),nav=el("div",null,"line"),tools=el("div",null,"line"),content=el("div");
  header.append(title,refresh);
  const search=el("input"),group=el("select");
  search.type="search";search.setAttribute("aria-label","Search snapshot");
  group.setAttribute("aria-label","Filter by group");
  tools.append(search,group);
  panel.append(header,notice,nav,tools,content);
  let background="",zoom=1;
  let view=0,selected=null,data=null,alive=true,limit=50;
  const tabs=["World map",adapter.roster,adapter.log].map((name,i)=>button(name,()=>{
    if(view===i)return;
    if(view===2||i===2)search.value="";
    view=i;limit=50;render();
  }));
  nav.append(...tabs);
  function render(){
    if(!data)return;
    content.replaceChildren();
    tabs.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===view)));
    const isLog=view===2,query=search.value.toLowerCase().trim();
    search.placeholder=isLog?"Search events":"Find by name, type or owner";
    const rows=(isLog?data.events:data.markers).filter(m=>(!group.value||m.group===group.value)&&
      [m.name,m.type,m.group,m.message,...(m.details||[])].join(" ").toLowerCase().includes(query));
    const list=el("div",null,"list"),side=el("div");
    side.append(el("h3",rows.length+" "+(isLog?"events":adapter.unit)),list);
    if(!rows.length)list.append(el("p",query||group.value?"No results. Try another filter.":"Nothing recorded in this save yet."));
    if(!rows.includes(selected))selected=rows[0];
    const hasPos=r=>Number.isFinite(r.x)&&Number.isFinite(r.y);
    const coords=r=>hasPos(r)?"Lat "+r.y.toFixed(1)+" · Lon "+r.x.toFixed(1):"No saved position";
    if(view===0){
      const wrap=el("div",null,"split"),left=el("div"),grid=el("div",null,"grid");
      wrap.append(left,side);content.append(wrap);left.append(el("small","N ↑    Latitude ↓    Longitude →    •    GPS grid"),grid);
      function place(node,x,y){node.style.left=x+"%";node.style.top=y+"%";grid.append(node)}
      for(let i=10;i<100;i+=10){place(el("span",i,"axis"),i,3);place(el("span",i,"axis"),3,i)}
      const viewport=el("div");
      viewport.style.overflow="auto";
      viewport.style.maxHeight="min(65vh,680px)";
      grid.replaceWith(viewport);viewport.append(grid);
      grid.style.width="calc("+zoom*100+"% - 24px)";
      if(background){
        grid.style.backgroundImage="linear-gradient(#ffffff44 1px,transparent 1px),linear-gradient(90deg,#ffffff44 1px,transparent 1px),url("+background+")";
        grid.style.backgroundSize="10% 10%,10% 10%,100% 100%";
      }
      const controls=el("div",null,"line");
      const upload=el("input");
      upload.type="file";upload.accept="image/png,image/jpeg,image/webp";upload.hidden=true;
      upload.onchange=()=>{
        const f=upload.files?.[0];if(!f)return;
        if(f.size>8*1024**2||!["image/png","image/webp","image/jpeg"].includes(f.type)){notice.append(el("p","Choose a PNG, JPEG or WebP under 8 MB.","warning"));return}
        const file=new FileReader();
        file.onload=()=>{if(alive){background=String(file.result);render()}};
        file.readAsDataURL(f);
      };
      controls.append(button(zoom===1?"Zoom 2×":"Fit map",()=>{zoom=zoom===1?2:1;render()}),upload,button(background?"Remove layer":"Add map layer",()=>{
        if(background){background="";render()}else upload.click();
      }));
      left.append(controls,el("small","Optional square map image aligned to GPS 0–100. Stays on this device."));
      const cells=new Map();
      for(const r of rows){
        if(!hasPos(r)||r.x<0||r.y<0||r.x>100||r.y>100)continue;
        const cell=Math.floor(r.x*zoom/5)+":"+Math.floor(r.y*zoom/5);
        if(!cells.has(cell))cells.set(cell,[]);
        cells.get(cell).push(r);
      }
      for(const cluster of cells.values()){
        const r=cluster.includes(selected)?selected:cluster[0];
        const pin=button(cluster.length>1?String(cluster.length):"",()=>{
          selected=cluster[(cluster.indexOf(selected)+1)%cluster.length];render();
        });
        pin.className="dot";pin.title=r.name+" · "+coords(r)+(cluster.length>1?" · Click to cycle":"");
        pin.setAttribute("aria-label",pin.title);pin.setAttribute("aria-pressed",String(r===selected));
        place(pin,r.x,r.y);
      }
      if(selected){
        if(zoom>1&&hasPos(selected))requestAnimationFrame(()=>{viewport.scrollLeft=(viewport.scrollWidth*selected.x/100)-viewport.clientWidth/2;viewport.scrollTop=(viewport.scrollHeight*selected.y/100)-viewport.clientHeight/2});
        const detail=el("div",null,"detail");
        detail.append(el("strong",selected.name),el("p",[selected.type,selected.group,...selected.details].filter(Boolean).join(" · ")),el("small",coords(selected)));
        if(hasPos(selected))detail.append(button("Copy coordinates",async e=>{
          const b=e.currentTarget;
          try{await navigator.clipboard.writeText(coords(selected));b.textContent="Copied"}catch{b.textContent=coords(selected)}
        }));
        left.append(detail);
      }
      left.append(el("small","Numbers group nearby markers. Select again to cycle through them."));
    }else content.append(side);
    for(const r of rows.slice(0,limit)){
      if(isLog){
        const line=el("div",null,"log");
        line.append(el("small",r.group+" · File saved "+new Date(r.at).toLocaleString()),el("span",r.message));
        list.append(line);continue;
      }
      const b=button("",()=>{selected=r;view=0;render()});
      b.setAttribute("aria-pressed",String(selected===r&&view===0));
      b.append(el("strong",r.name),el("small",[r.type,r.group,...r.details].filter(Boolean).join(" · ")),el("small",coords(r)));
      list.append(b);
    }
    if(rows.length>limit)side.append(button("Show more",()=>{const pos=list.scrollTop;limit+=50;render();content.querySelector(".list").scrollTop=pos}));
  }
  search.oninput=group.onchange=()=>{limit=50;render()};
  async function load(){
    refresh.disabled=true;status.textContent="Reading the latest save…";
    try{
      const result=await request({action:"world-snapshot"});
      if(!alive)return;
      if(result.error)throw Error(result.error);
      const next=adapter.normalize(result);
      data=next;
      status.textContent=data.saved?"Saved "+new Date(data.saved).toLocaleString():"World save pending";
      notice.replaceChildren(...data.warnings.map(s=>el("p",s,"warning")));
      const old=group.value;
      group.replaceChildren(new Option("All "+adapter.group,""));
      for(const name of new Set([...data.markers,...data.events].map(m=>m.group).filter(Boolean)))group.add(new Option(name,name));
      group.value=old;if(group.selectedIndex<0)group.selectedIndex=0;
      render();
    }catch(e){status.textContent=(data?"Showing previous snapshot. ":"")+(e.message||"Could not read this save.")}
    finally{refresh.disabled=false}
  }
  void load();
  return ()=>{alive=false;host.remove()};
}

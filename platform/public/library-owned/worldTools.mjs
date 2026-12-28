// Never echo free-form settings (access lists, passwords or arbitrary text) into a summary.
export function describeRuleChange(def,previous,next){
  if(def.type==="string" || def.feature==="password" || /password|secret|token|allowedPlayers/i.test(def.key))
    return next===""?"Value cleared":"Value changed";
  function label(value){
    if(def.type==="boolean")return value?"On":"Off";
    if(def.type==="enum")return def.options.find(o=>o.value===value)?.label??"Unlisted option";
    return String(value);
  }
  return label(previous??def.default)+" → "+label(next);
}

export const panelTheme=`
  :host{
    --surface:var(--card,var(--bg-card));
    --field:var(--background,var(--bg-dark));
    --raised:var(--secondary,var(--bg-secondary));
    --ink:var(--foreground,var(--text-main));
    --sub:var(--muted-foreground,var(--text-muted));
    --active:var(--play,var(--success));
    --focus:var(--ring,var(--accent-light));
    display:block;min-width:0;box-sizing:border-box;color:var(--ink);color-scheme:dark;
    font:14px/1.5 var(--font-sans,system-ui);overflow-wrap:anywhere
  }
  *,*::before,*::after{box-sizing:border-box;min-width:0}
  button,input,select{max-width:100%;font:inherit;color:inherit;background:var(--raised);border:1px solid var(--border);padding:9px 12px;border-radius:9px;cursor:pointer}
  button{font-weight:600}
  input{cursor:text;flex:1 1 180px;background:var(--field)}
  input::placeholder{color:var(--sub)}
  select{appearance:none;text-overflow:ellipsis;padding-right:34px;background-color:var(--field);
    background-image:linear-gradient(45deg,transparent 50%,currentColor 50%),linear-gradient(135deg,currentColor 50%,transparent 50%);
    background-position:right 17px center,right 12px center;background-size:5px 5px;background-repeat:no-repeat}
  option{background:var(--field);color:var(--ink)}
  button:enabled:hover,select:hover{border-color:var(--focus)}
  button[aria-pressed=true]{background:color-mix(in srgb,var(--active) 10%,transparent);color:var(--active);border-color:color-mix(in srgb,var(--active) 50%,transparent)}
  :disabled{opacity:.55;cursor:default}
  :focus-visible{outline:2px solid var(--focus);outline-offset:-2px}
`;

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
const profiles={
  "terraria": ["Terraria", "Landmarks & residents", "Milestones", "locations", "Tile coordinates · east → depth ↓"],
  "project-zomboid": ["Project Zomboid", "Survivors", null, "characters", "Saved tiles · X east, Y south · auto-fit"],
  "luanti": ["Luanti", "Players", null, "players", "Saved nodes · X east, Z north · auto-fit"],
  "7-days-to-die": ["Navezgane", "Beds & claims", null, "locations", "X east, Z north · auto-fit"],
  "satisfactory": ["Satisfactory", "Factories"],
  "valheim": ["Valheim", "Worlds & boss keys"],
  "factorio": ["Factorio", "Factory archives"],
  "mindustry": ["Mindustry", "Maps & waves"],
  "core-keeper": ["Core Keeper", "World slots"],
  "palworld": ["Palworld", "World & trainer saves"],
  "enshrouded": ["Enshrouded", "Save generations"],
  "dont-starve-together": ["Don’t Starve Together", "Master shard"],
  "barotrauma": ["Barotrauma", "Campaign saves"],
  "necesse": ["Necesse", "World archives"],
  "openttd": ["OpenTTD", "Transport saves"],
  "freeciv": ["Freeciv", "Campaign saves"],
  "unturned": ["Unturned", "Level files"]
};
for(const [slug,[title,roster,log,unit="saves",mapHint]] of Object.entries(profiles)){
  companions[slug]={title,roster,log:mapHint?log:"Save history",unit,mapHint,hasMap:!!mapHint,
    group:mapHint?"categories":"save types",normalize:data=>data};
}
for(const slug of ["minecraft","minecraft-java","minecraft-bedrock"]){
  companions[slug]={title:"Minecraft",roster:"World settings",unit:"world",hasMap:false,summary:true,normalize:data=>data};
}
export function mountWorld(root,slug,request){
  const adapter=companions[slug];
  if(!Object.hasOwn(companions,slug))return;
  const hasMap=adapter.hasMap!==false;
  const host=document.createElement("div");
  host.dataset.worldTools="";
  root.replaceChildren(host);
  const panel=document.createElement("div");
  panel.className="world-panel";
  host.attachShadow({mode:"open"}).append(panel);
  function el(tag,text,cls){
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  }
  function button(label,fn){
    const b=el("button",label);b.type="button";b.onclick=fn;return b;
  }
  panel.append(el("style",panelTheme+`
    .world-panel{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:clamp(12px,2vw,22px);container-type:inline-size}
    h2,h3,p{margin:0}h2{font-size:20px}small,p,summary{color:var(--sub)}small{font-size:12px;display:block}
    section{border-top:1px solid var(--border);padding-top:16px;margin-top:16px}section small{margin-top:6px}section select{flex:auto}
    .player-id{display:none}
    @container(max-width:380px){.player-id{display:block;margin:0 0 8px;font-family:var(--font-mono,monospace)}}
    .line{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px}.head{justify-content:space-between}.accent{color:var(--active);text-transform:uppercase;font-weight:750;letter-spacing:.12em}
    .split{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(220px,1fr);gap:16px}
    .grid{position:relative;aspect-ratio:1;background-color:var(--field);background-image:linear-gradient(var(--border) 1px,transparent 1px),linear-gradient(90deg,var(--border) 1px,transparent 1px),radial-gradient(ellipse at center,color-mix(in srgb,var(--active) 14%,var(--field)),var(--field) 80%);background-size:10% 10%,10% 10%,cover;border:1px solid var(--border);border-radius:13px;margin:12px}
    .axis,.dot{position:absolute;transform:translate(-50%,-50%)}.axis{color:var(--sub);font:11px monospace;pointer-events:none}.dot{border-radius:50%;width:20px;height:20px;padding:0;background:var(--active);border:2px solid #112735;box-shadow:0 0 0 3px #51e3c333;font-size:11px;font-weight:800;color:#081824}
    .dot[aria-pressed=true]{background:#ffd16f;box-shadow:0 0 0 5px #ffd16f36;color:#101a28;z-index:2}
    .list{display:grid;gap:7px;max-height:460px;overflow:auto;align-content:start;scrollbar-gutter:stable}.list button,.log,.detail{text-align:left;overflow-wrap:anywhere;padding:12px;border-radius:10px}
    .log,.detail{background:var(--raised);border-left:3px solid var(--active)}.detail{margin-top:10px;border-color:var(--focus)}.log small{margin-bottom:5px}.warning{color:#ffce83;margin-bottom:10px}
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
  const inventory=el("section");
  function inventoryTools(){
    panel.append(inventory);
    inventory.replaceChildren();
    const ask=async(player,b,done)=>{
      b.disabled=true;
      const error=el("p","","warning");
      try{
        const result=await request({action:"world-snapshot",player});
        if(result.error)throw Error(result.error);
        if(alive && b.isConnected)done(result);
      }catch(e){if(b.isConnected){error.textContent=e.message;inventory.append(error)}}
      finally{b.disabled=false}
    };
    const open=button("Inspect saved inventory",()=>ask("list",open,({players})=>{
      const picker=el("select"),result=el("div",null,"list");
      picker.setAttribute("aria-label","Saved player UUID");
      for(const id of players)picker.add(new Option(id,id));
      const inspect=button("View items",()=>{
        result.replaceChildren();
        picker.disabled=true;
        void ask(picker.value,inspect,({items})=>{
          if(!items.length)result.append(el("p","No supported items found in this save."));
          for(const item of items)result.append(el("div", [item.group,item.name,item.type,...item.details].join(" · "),"log"));
        }).finally(()=>{picker.disabled=false});
      });
      const selectedId=el("small",picker.value,"player-id");
      picker.onchange=()=>{
        selectedId.textContent=picker.value;
        result.replaceChildren();
      };
      const controls=el("div",null,"line");
      controls.append(picker,inspect);
      if(players.length)inventory.replaceChildren(selectedId,controls,result);
      else inventory.replaceChildren(el("p","No saved players yet."));
    }));
    inventory.append(open,el("small","Java players by UUID · Last save only. No item editing."));
  }
  let background="",zoom=1;
  let view=hasMap?0:1,selected=null,data=null,alive=true,limit=50;
  const tabs=["World map",adapter.roster,adapter.log].map((name,i)=>button(name,()=>{
    if(view===i)return;
    if(view===2||i===2)search.value="";
    view=i;limit=50;render();
  }));
  nav.append(...tabs.filter((_,i)=>i===0?hasMap:i===1||adapter.log));
  const sort=el("select");
  sort.setAttribute("aria-label","Sort saves");
  sort.add(new Option("Newest first","recent"));
  sort.add(new Option("Largest first","size"));
  sort.add(new Option("Name A–Z","name"));
  sort.onchange=()=>{limit=50;render()};
  if(!hasMap&&!adapter.summary)tools.append(sort);
  if(adapter.summary){tools.hidden=true;nav.hidden=true;tools.style.display=nav.style.display="none"}
  function render(){
    if(!data)return;
    content.replaceChildren();
    tabs.forEach((b,i)=>b.setAttribute("aria-pressed",String(i===view)));
    const isLog=view===2,query=search.value.toLowerCase().trim();
    search.placeholder=isLog?"Search "+adapter.log.toLowerCase():hasMap?"Find by name, type or owner":"Search saves";
    sort.hidden=isLog;
    const old=group.value;
    group.replaceChildren(new Option("All "+adapter.group,""));
    for(const name of new Set((isLog?data.events:data.markers).map(m=>m.group).filter(Boolean)))group.add(new Option(name,name));
    group.value=old;if(group.selectedIndex<0)group.selectedIndex=0;
    group.hidden=group.options.length<3;
    const rows=(isLog?data.events:data.markers).filter(m=>(!group.value||m.group===group.value)&&
      [m.name,m.type,m.group,m.message,m.position,...(m.details||[])].join(" ").toLowerCase().includes(query));
    if(!isLog&&!hasMap){
      if(sort.value==="size")rows.sort((a,b)=>(b.bytes||0)-(a.bytes||0));
      if(sort.value==="name")rows.sort((a,b)=>a.name.localeCompare(b.name));
    }
    const list=el("div",null,"list"),side=el("div");
    const unit=isLog?"events":adapter.unit;
    const label=rows.length===1?unit.replace(/s$/,""):unit;
    side.append(el("h3",adapter.summary?adapter.roster:rows.length+" "+label),list);
    if(!hasMap&&!adapter.summary&&!isLog&&rows.length){
      const size=rows.reduce((n,r)=>n+(r.bytes||0),0);
      side.insertBefore(el("small",(size/1048576).toLocaleString(undefined,{maximumFractionDigits:2})+" MiB shown · Save files can change while the server runs. These are not backups."),list);
    }
    if(!rows.length)list.append(el("p",query||group.value?"No results. Try another filter.":"Nothing recorded in this save yet."));
    if(!rows.includes(selected))selected=rows[0];
    const hasPos=r=>Number.isFinite(r.x)&&Number.isFinite(r.y);
    const coords=r=>r.position?r.position:hasPos(r)?"Lat "+r.y.toFixed(1)+" · Lon "+r.x.toFixed(1):"No saved position";
    if(view===0){
      const wrap=el("div",null,"split"),left=el("div"),grid=el("div",null,"grid");
      wrap.append(left,side);content.append(wrap);left.append(el("small",adapter.mapHint||"N ↑    Latitude ↓    Longitude →    •    GPS grid"),grid);
      function place(node,x,y){node.style.left=x+"%";node.style.top=y+"%";grid.append(node)}
      if(!adapter.mapHint)for(let i=10;i<100;i+=10){place(el("span",i,"axis"),i,3);place(el("span",i,"axis"),3,i)}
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
      if(adapter.mapHint){controls.lastChild.remove();upload.remove();left.append(controls)}
      else left.append(controls,el("small","Optional square map image aligned to GPS 0–100. Stays on this device."));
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
      if(!hasMap){
        const card=el("article",null,"log");
        card.append(el("strong",r.name),el("small",[r.group,r.type,...r.details].filter(Boolean).join(" · ")));
        if(r.at)card.append(el("time",new Date(r.at).toLocaleString()));
        list.append(card);continue;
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
      if(data.canInspect)inventoryTools();else inventory.remove();
      status.textContent=data.saved?"Saved "+new Date(data.saved).toLocaleString():adapter.summary?"From the latest level.dat":"World save pending";
      notice.replaceChildren(...data.warnings.map(s=>el("p",s,"warning")));
      render();
    }catch(e){status.textContent=(data?"Showing previous snapshot. ":"")+(e.message||"Could not read this save.")}
    finally{refresh.disabled=false}
  }
  void load();
  return ()=>{alive=false;host.remove()};
}

// Derive filters from the same bounded, credential-scrubbed lines as Logs.
// Keep matches local to the current panel. Counts refer to lines, not players.
const signals = [
  ["Problems", /\b(?:exception|fatal|error|failed|crash|timeout|warn(?:ing)?)\b/i],
  ["Mods & plugins", /\b(?:mods?|modpack|plugins?|workshop|addons?|modloader|bepinex|sourcemod|fabricloader|neoforge)\b/i],
  ["Players", /\b(?:joined the game|left the game|disconnected|clientconnect|clientdisconnect|entered the game|logged in|connected from|kicked|player connected|player disconnected)\b/i],
  ["Rounds", /\b(?:kill:|killed|fragged|round_start|round_end|initgame|exit:|mapchange|changelevel|captured|scored|won the round|world triggered|loading map)\b/i],
  ["World saves", /\b(?:saving world|world saved|autosave|saved the (?:game|world)|saving chunks|saving players|save complete|backup completed|saved world|saving map)\b/i]
];
export function logGroups(lines){
  const groups=new Map([["All lines",lines]]);
  for(const [label,pattern] of signals){
    const matches=lines.filter(line=>pattern.test(line));
    if(matches.length)groups.set(label,matches);
  }
  return groups;
}
// Include nearby lines only on request. Keep original positions so overlapping
// windows never duplicate lines, and separate unrelated excerpts visibly.
export function logExcerpt(lines,active,query,context,collapse){
  const pattern=signals.find(([name])=>name===active)?.[1];
  const q=query.toLowerCase().trim();
  const matches=lines.map(line=>(!pattern||pattern.test(line)) && line.toLowerCase().includes(q));
  const nearby=context && (pattern||q);
  const rows=[];
  let last=-2, repeats=0;
  lines.forEach((line,i)=>{
    if(!matches[i] && !(nearby && matches.slice(Math.max(0,i-2),i+3).some(Boolean)))return;
    if(nearby && last>=0 && last!==i-1)rows.push("···");
    const prefix=nearby?(matches[i]?"› ":"  "):"";
    if(collapse && last===i-1 && lines[last]===line){
      rows[rows.length-1]=prefix+line+"  ×"+(++repeats);
    }else{
      rows.push(prefix+line);
      repeats=1;
    }
    last=i;
  });
  return rows.join("\n");
}

export function mountLogFilters(root,output){
  const panel=root.attachShadow({mode:"open"});
  const style=document.createElement("style");
  style.textContent=panelTheme+"div{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}";
  const bar=document.createElement("div"),search=document.createElement("input");
  search.type="search";search.placeholder="Search server output";search.setAttribute("aria-label",search.placeholder);
  bar.append(search);panel.append(style,bar);
  const options=document.createElement("div");
  function toggle(label,title){
    const b=document.createElement("button");
    b.type="button";
    b.textContent=label;
    b.title=title;
    b.setAttribute("aria-pressed","false");
    b.onclick=()=>{
      b.setAttribute("aria-pressed",String(b.getAttribute("aria-pressed")!=="true"));
      filter();
    };
    options.append(b);
    return b;
  }
  const context=toggle("Show context","Include two lines before and after each match");
  const collapse=toggle("Group repeats","Combine identical consecutive lines");
  panel.append(options);
  let active="All lines",groups=new Map();
  const controls=new Map();
  function filter(){
    const q=search.value.toLowerCase().trim();
    context.disabled=active==="All lines"&&!q;
    output.textContent=logExcerpt(groups.get("All lines")||[],active,q,context.getAttribute("aria-pressed")==="true",collapse.getAttribute("aria-pressed")==="true")||"No matching lines in the latest output.";
    for(const [key,b] of controls)b.setAttribute("aria-pressed",String(key===active));
  }
  for(const key of ["All lines",...signals.map(([label])=>label)]){
    const b=document.createElement("button");
    b.type="button";b.onclick=()=>{active=key;filter()};
    controls.set(key,b);bar.insertBefore(b,search);
  }
  search.oninput=filter;
  return lines=>{
    groups=logGroups(lines);
    root.hidden=!lines.length;
    for(const [key,b] of controls){
      b.hidden=!groups.has(key)&&key!==active;
      b.textContent=key+" ("+(groups.get(key)?.length||0)+")";
    }
    if(lines.length)filter();
  };
}

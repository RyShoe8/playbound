/** Exactly what one person may do on a server. One copy for the website and the launcher. */
import {panelTheme} from "./worldTools.mjs";

export const RIGHTS=[
  ["Running it",[["start","Start"],["stop","Stop"],["restart","Restart"],["configure","Change settings"]]],
  ["The game",[["change_map","Change maps"],["kick_players","Kick players"],["ban_players","Ban players"],["view_insights","See player history"],["console","Use the console"],["read_logs","Read logs"]]],
  ["Saved data",[["create_backup","Make backups"],["restore_backup","Restore and delete backups"],["read_files","Read files"],["write_files","Change files"]]],
];

/** `save(rights)` stores a list like ["server:start"], or null for the role's own rights. */
export function mountRights(root,person,save){
  const host=document.createElement("div"),panel=document.createElement("details");
  host.dataset.rights="";
  root.replaceChildren(host);
  host.attachShadow({mode:"open"}).append(panel);
  function el(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n}
  const style=el("style",panelTheme+`
    summary{cursor:pointer;color:var(--sub);font-size:13px}form{display:grid;gap:12px;padding-top:12px}
    fieldset{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px 16px}legend{font-size:12px;color:var(--sub);padding:0 0 6px}
    label{display:flex;align-items:center;gap:8px;cursor:pointer;min-height:28px}input{flex:none;width:18px;height:18px;margin:0;accent-color:var(--active)}
    div{display:flex;flex-wrap:wrap;gap:8px;align-items:center}p{margin:0;color:var(--sub);font-size:13px}`);
  const form=el("form"),boxes=[];
  for(const [title,rows] of RIGHTS){
    const f=el("fieldset");f.append(el("legend",title));
    for(const [id,label] of rows){
      const l=el("label"),i=el("input");
      i.type="checkbox";i.value="server:"+id;i.checked=person.rights.includes(i.value);
      l.append(i,label);f.append(l);boxes.push(i);
    }
    form.append(f);
  }
  const line=el("div"),ok=el("button","Save rights"),status=el("p");
  status.setAttribute("role","status");
  async function store(rights){
    for(const b of form.querySelectorAll("button,input"))b.disabled=true;
    status.textContent="Saving…";
    try{await save(rights)}
    catch(e){status.textContent=e.message;for(const b of form.querySelectorAll("button,input"))b.disabled=false}
  }
  form.onsubmit=e=>{e.preventDefault();void store(boxes.filter(b=>b.checked).map(b=>b.value))};
  line.append(ok);
  if(person.custom){
    const reset=el("button","Use the "+person.role+" defaults");
    reset.type="button";reset.onclick=()=>void store(null);line.append(reset);
  }
  line.append(status);form.append(line);
  panel.append(style,el("summary",person.custom?"Custom rights":"Change what "+(person.username||"they")+" can do"),form);
}

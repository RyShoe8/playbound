import { uiIcon } from "./uiIcons.js";

// Build a small, inert DOM from Markdown tokens. Never pass submitted HTML
// to the Electron renderer or let links navigate the privileged window.
function append(parent, tag, text) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  parent.append(el);
  return el;
}

function render(parent, tokens, depth=0) {
  if (depth > 32) return;
  const tags = { paragraph:"p", strong:"strong", em:"em", del:"del", blockquote:"blockquote", list_item:"li" };
  for (const t of tokens) {
    const children = (target, items=t.tokens) => render(target,items || [],depth+1);
    if (Object.hasOwn(tags,t.type)) children(append(parent,tags[t.type]));
    else if (t.type === "heading") children(append(parent,t.depth<=2?"h2":"h3"));
    else if (t.type === "list") children(append(parent,t.ordered?"ol":"ul"),t.items);
    else if (t.type === "table") {
      const table = append(parent,"table");
      for (const row of [t.header,...t.rows]) {
        const tr = append(table,"tr");
        for (const cell of row) children(append(tr,cell.header?"th":"td"),cell.tokens);
      }
    } else if (t.type === "code") append(append(parent,"pre"),"code",t.text);
    else if (t.type === "codespan") append(parent,"code",t.text);
    else if (t.type === "hr" || t.type === "br") append(parent,t.type);
    else if (t.type === "link" || t.type === "image") {
      const label = t.text || (t.type === "image" ? "View image" : t.href);
      if (/^https:\/\//i.test(t.href) && URL.canParse(t.href)) {
        const link = append(parent,"button",label);
        link.type="button";
        link.onclick=()=>window.playbound.openExternal(t.href);
      } else parent.append(label);
    } else if (t.tokens) children(parent);
    else if(t.type !== "space") parent.append(t.text || t.raw || "");
  }
}

export function mountGuides(root, guides, path) {
  root.replaceChildren();
  const header = append(root,"div");
  header.className = "tab-panel-header";
  append(header,"h2","Community Guides");
  const write = append(header,"button","Write or import a guide ↗");
  write.type="button";
  write.className="btn-secondary";
  write.onclick=()=>window.playbound.openExternal("https://playbound.club"+path+"?tab=guides");
  if (!guides.length) append(root,"p","No guides published yet.").className="view-sub";
  for (const guide of guides) {
    const card=append(root,"details");
    card.className="pb-guide";
    const summary=append(card,"summary");
    summary.innerHTML=uiIcon("book");
    const title=append(summary,"span");
    append(title,"strong",guide.title);
    const date=guide.editedAt || guide.createdAt;
    append(title,"small",(guide.username || "Community") + (date?" · "+new Date(date).toLocaleDateString():""));
    summary.insertAdjacentHTML("beforeend",uiIcon("chevronDown"));
    const content=append(card,"article");
    content.className="community-body pb-guide-prose";
    const body=guide.body || guide.excerpt || "";
    content.textContent=body;
    card.addEventListener("toggle",async()=>{
      if(!card.open)return;
      try{
        const {lexer}=await import("./library-owned/marked.mjs");
        const fragment=document.createDocumentFragment();
        render(fragment,lexer(body));
        content.replaceChildren(fragment);
      }catch{content.textContent=body;}
    },{once:true});
  }
}

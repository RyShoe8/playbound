// A Gamepad index is a connection slot. Store model + occurrence instead, so two
// identical pads can both be linked without confusing other models on reconnect.
export function connectedInputs(pads) {
  const seen=new Map();
  return Array.from(pads||[]).filter(p=>p && p.connected!==false).map(p=>{
    const id=p.id||"Generic controller";
    const ordinal=(seen.get(id)||0)+1;
    seen.set(id,ordinal);
    return {key:JSON.stringify([id,ordinal]),name:id+(ordinal>1?" #"+ordinal:""),pad:p,
      kind:/flight|hotas|joystick|throttle|rudder|t[.-]?16000|x5[256]|vkb|virpil/i.test(id)?"Flight stick":"Controller"};
  });
}

export function mountInputs(host, owner, sync, phoneSlot) {
  const phoneKey="pb.phone.v1."+owner;
  let phoneId=null;
  if (sync && phoneSlot && (matchMedia("(pointer:coarse)").matches || /android|iphone|ipad/i.test(navigator.userAgent))) {
    try {
      phoneId=localStorage.getItem(phoneKey) || "phone-"+crypto.randomUUID();
      localStorage.setItem(phoneKey,phoneId);
    } catch {phoneId=null;}
  }
  const storageKey="pb.inputLinks.v1."+owner;
  const events=new AbortController();
  const {signal}=events;
  let memory=[];
  try {
    const list=JSON.parse(localStorage.getItem(storageKey)||"[]");
    if(!sync && Array.isArray(list))memory=list.filter(v=>typeof v?.key==="string" && typeof v.name==="string" && ["Controller","Flight stick"].includes(v.kind));
  } catch { /* Browsers can disallow storage. A link attempt explains this. */ }
  const el=(tag,text,cls)=>{
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  };
  const button=(label,run)=>{
    const b=el("button",label); b.type="button"; b.onclick=run; return b;
  };
  const list=el("div","","pb-input-list");
  const status=el("p"); status.setAttribute("role","status");
  const header=el("div","","pb-kit-line");
  header.append(el("h2","Controllers & flight sticks"),button("Scan inputs",()=>{paint(true);if(sync)void change("refresh");}));
  const summary=el("p");
  host.replaceChildren(header,el("p","Connect by USB or Bluetooth and press a button. "+(sync?"Link a model to your account to remember it across devices.":"Sign in to save links across devices.")),status,summary,list);
  let timer=null;
  let busy=false;
  async function change(action,device) {
    if(busy)return;
    const rows=action==="link"?[...memory,device]:memory.filter(v=>v.key!==device.key);
    busy=true;
    try {
      if(sync){
        const result=await sync(action==="link"?{action,device}:action==="unlink"?{action,key:device.key}:undefined);
        if(!Array.isArray(result))throw Error();
        if(signal.aborted)return;
        memory=result;
      }else{
        localStorage.setItem(storageKey,JSON.stringify(rows));
        memory=rows;
      }
      summary.textContent="";
    }catch{
      summary.textContent=sync?"Couldn’t sync device links. Check your connection and try again.":"Local device storage is unavailable.";
    }finally{
      busy=false;
      if(!signal.aborted)paint();
    }
  }
  function read() {return connectedInputs(navigator.getGamepads?.());}
  function stop(){ clearInterval(timer);timer=null; }
  function paint(manual=false){
    stop();
    let devices;
    try {devices=read();} catch {status.textContent="Input access is blocked. Allow controller access and scan again.";return;}
    list.replaceChildren();
    if(phoneId){
      const phone=memory.find(d=>d.key===phoneId);
      const link=button(phone?"Unlink this phone":"Link this phone",()=>change(phone?"unlink":"link",phone || {
        key:phoneId,kind:"Phone",name:/android/i.test(navigator.userAgent)?"Android phone":/iPhone/i.test(navigator.userAgent)?"iPhone":"Mobile device"
      }));
      phoneSlot.replaceChildren(link);
    }
    status.textContent=!navigator.getGamepads?"Controller discovery is unavailable here. Try the desktop launcher.":
      devices.length?devices.length+" connected":manual?"No inputs found. Press a button with this screen open, then scan again.":"Waiting for input";
    for(const device of [...devices,...memory.filter(v=>v.key!==phoneId && !devices.some(d=>d.key===v.key))]){
      const {pad,key,name}=device;
      const saved=memory.find(v=>v.key===key);
      const row=el("div","","pb-input-row");
      const label=el("div");
      label.append(el("strong",name),el("p",pad?(saved?"Linked · ":"")+pad.buttons.length+" buttons · "+pad.axes.length+" axes":device.kind==="Phone"?"Linked phone · Code required to play":device.kind+" · Disconnected"));
      row.append(label);
      if(pad){
        const test=button("Test",()=>{
          const active=test.getAttribute("aria-pressed")==="true";
          const output=el("output");
          paint();
          if(active)return;
          const fresh=[...list.children][devices.indexOf(device)];
          fresh.querySelector("button").setAttribute("aria-pressed","true");
          fresh.querySelector("button").textContent="Stop test";
          fresh.append(output);
          timer=setInterval(()=>{
            if(!host.isConnected || !host.getClientRects().length){stop();return;}
            if(document.hidden)return;
            let live;
            try {live=read().find(d=>d.key===key)?.pad;} catch {stop();return;}
            if(!live){paint();return;}
            const pressed=live.buttons.flatMap((b,i)=>b.pressed?[i+1]:[]);
            output.textContent="Buttons "+(pressed.join(", ")||"—")+"   ·   Axes "+(live.axes.map((n,i)=>(i+1)+" = "+n.toFixed(2)).join("   ")||"—");
          },90);
        });
        test.setAttribute("aria-pressed","false");
        row.append(test);
      }
      if(saved)row.append(button("Unlink",()=>change("unlink",saved)));
      else {
        const kind=el("select");
        kind.setAttribute("aria-label","Type of "+name);
        kind.add(new Option("Controller","Controller"));
        kind.add(new Option("Flight stick","Flight stick"));
        kind.value=device.kind;
        row.append(kind,button("Link",()=>change("link",{key,name,kind:kind.value})));
      }
      list.append(row);
    }
  }
  for(const type of ["gamepadconnected","gamepaddisconnected"])window.addEventListener(type,()=>paint(),{signal});
  if(sync)void change("refresh");
  else paint();
  return ()=>{stop();events.abort();host.replaceChildren();phoneSlot?.replaceChildren();};
}

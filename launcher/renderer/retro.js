export async function retroPanel(container,slug,title){
  const slot=document.createElement("div");
  container.append(slot);
  const {mountRetro}=await import("./library-owned/retroProfile.mjs").catch(()=>import("../../platform/public/library-owned/retroProfile.mjs"));
  if(!slot.isConnected)return;
  mountRetro(slot,input=>input?.action==="awards"?window.playbound.experience("retro-progress",input):window.playbound.experience("retro-profile",input||{}),slug,title);
}

// Use the same server identity and display values in packaged and development builds.
const tools = await import("../library-owned/serverTools.mjs").catch(()=>import("../../../platform/public/library-owned/serverTools.mjs"));
export const {address,uniqueServers,serverInfo,createPanelDemo}=tools;

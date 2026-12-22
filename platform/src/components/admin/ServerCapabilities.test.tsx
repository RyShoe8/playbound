import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {ServerCapabilities} from "./ServerCapabilities";
import {adminCapabilities} from "../../lib/gameHost/adminCapabilities";
it("distinguishes startup verification, match history and the host switches",()=>{
  const slug="wolfenstein-enemy-territory";
  const row=adminCapabilities({slug,recipe:slug,edition:"et-legacy",key:slug+":et-legacy",title:"Enemy Territory",name:"ET: Legacy",
    reason:"Ready",ready:true,verified:true,version:"2.86.2",testedAt:"2026-01-02T03:00:00Z",occupancy:true,
    eligible:true,eventHosting:false,published:true,archived:false});
  const render=(reports:Record<string,string>)=>renderToStaticMarkup(<ServerCapabilities rows={[row]} reports={reports} stale={false} hostEnabled={false} siteEnabled/>);
  expect(render({})).toContain("No accepted match");
  const html=render({[row.pilot!.evidenceKey]:"2026-01-03T01:00:00Z"});
  for(const text of ["Startup verified","Last accepted result · 2026-01-03","Host disabled","Change map","Search server data","Campaign rooms","Kills","Battery"])expect(html).toContain(text);
  expect(html).not.toContain("rconpassword");
});

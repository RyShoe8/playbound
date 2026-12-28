import {it,expect,vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {GuideList} from "./GuideList";

vi.mock("@/components/MultiPassBadge",()=>({MultiPassBadge:()=>null}));
const items=[{_id:"123",userId:"owner",title:"My guide",username:"Author",createdAt:"2026-01-01",body:"## The beginning\n\n**Take cover**\n\n<script>alert(1)</script>\n\n[Link](javascript:alert(1))\n\nThe very end."}];
it("renders the entire formatted post safely and only shows its owner the edit action",()=>{
  const list=(account?:string)=>renderToStaticMarkup(<GuideList gameSlug="test" items={items} account={account}/>);
  const html=list("owner");
  expect(html).toContain("<strong>Take cover</strong>");
  expect(html).toContain("The very end.");
  expect(html).not.toMatch(/<script|javascript:/);
  expect(html).toContain("Edit guide");
  expect(list("other")).not.toContain("Edit guide");
  expect(list()).toContain("Sign in to write");
});

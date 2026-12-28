import { expect, it } from "vitest";
import { GUIDE_LIMIT, importGuide } from "./guideImport";
import { guideFields } from "./guidePost";

it("extracts Markdown titles and keeps the steps and formatting intact",async()=>{
  const guide=await importGuide(new File(["# First steps\r\n\r\n1. Hold **the point**.\r\n2. Wait."],"guide.MD"));
  expect(guide.title).toBe("First steps");
  expect(guide.text).toBe("1. Hold **the point**.\n2. Wait.");
  expect(guideFields.safeParse({title:guide.title,body:guide.text}).success).toBe(true);
});
it("keeps plain text and derives a readable filename",async()=>{
  expect(await importGuide(new File(["Welcome to the game!"],"on-foot_tips.txt"))).toMatchObject({title:"on foot tips",text:"Welcome to the game!"});
});
it("rejects empty, binary, unsupported, oversized and overlong files",async()=>{
  for (const file of [new File(["  "],"empty.txt"),new File(["\0invalid"],"data.txt"),new File(["hello"],"attack.html"),
    new File([new Uint8Array(8388609)],"long.pdf"),new File(["x".repeat(GUIDE_LIMIT+1)],"test.md")])
    await expect(importGuide(file)).rejects.toThrow();
});
it("only accepts editable fields, valid guide IDs and bounded bodies",()=>{
  const draft = {title:"On foot",body:"x".repeat(GUIDE_LIMIT),userId:"someone else"};
  expect(guideFields.parse(draft)).not.toHaveProperty("userId");
  expect(guideFields.safeParse({...draft,body:draft.body+"1"}).success).toBe(false);
  expect(guideFields.safeParse({...draft,guideId:"123"}).success).toBe(false);
  expect(guideFields.safeParse({...draft,guideId:"a".repeat(24)}).success).toBe(true);
});

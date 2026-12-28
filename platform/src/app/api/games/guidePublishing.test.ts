import {beforeEach, expect, it, vi} from "vitest";
import {POST as publishGame} from "./[slug]/guides/route";
import {POST as publishMod} from "../mods/[slug]/guides/route";

const db = vi.hoisted(()=>({create:vi.fn(),updateOne:vi.fn(),session:vi.fn()}));
vi.mock("next-auth/next",()=>({getServerSession:db.session}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("@/lib/auth",()=>({authOptions:{}}));
vi.mock("@/lib/db",()=>({default:vi.fn()}));
vi.mock("@/lib/models/GuidePost",()=>({default:db}));
vi.mock("@/lib/catalog",()=>({getGame:async()=>({slug:"base"})}));
vi.mock("@/lib/editions",()=>({getEditionBySlug:async(_:unknown,slug:string)=>slug==="example"?{slug}:null}));
vi.mock("@/lib/mods",()=>({getMod:async()=>({baseGameSlug:"base"})}));

const draft={title:"My guide",body:"## The first step\n\nKeep the flag."};
const guideId="a".repeat(24);
const send=(post:typeof publishGame, extra:object={})=>post(new Request("https://example.test",{
  method:"POST",body:JSON.stringify({...draft,userId:"someone else",...extra})
}),{params:Promise.resolve({slug:post===publishGame?"base":"test-mod"})});

beforeEach(()=>{
  vi.clearAllMocks();
  db.session.mockResolvedValue({user:{id:"owner",username:"Writer"}});
  db.updateOne.mockResolvedValue({matchedCount:1});
});
it("only publishes under the signed-in author and requested edition",async()=>{
  expect((await send(publishGame,{editionSlug:"example"})).status).toBe(201);
  expect(db.create).toHaveBeenCalledWith({...draft,userId:"owner",username:"Writer",gameSlug:"base",modSlug:null,editionSlug:"example"});
  expect((await send(publishGame,{editionSlug:"unknown"})).status).toBe(400);
  expect(db.create).toHaveBeenCalledTimes(1);
});
it("never turns a missing or unauthorized edit into a new guide",async()=>{
  db.updateOne.mockResolvedValue({matchedCount:0});
  expect((await send(publishGame,{guideId})).status).toBe(404);
  expect(db.updateOne.mock.calls[0][0]).toEqual({_id:guideId,userId:"owner",gameSlug:"base",modSlug:null,editionSlug:null});
  expect((await send(publishMod,{guideId})).status).toBe(404);
  expect(db.updateOne.mock.calls[1][0]).toMatchObject({_id:guideId,userId:"owner",gameSlug:"base",modSlug:"test-mod"});
  expect(db.create).not.toHaveBeenCalled();
});
it("requires sign-in on both paths",async()=>{
  db.session.mockResolvedValue(null);
  for(const post of [publishGame,publishMod])expect((await send(post)).status).toBe(401);
  expect(db.create).not.toHaveBeenCalled();
});

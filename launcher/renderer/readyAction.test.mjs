import test from "node:test";
import assert from "node:assert/strict";
import { readyAction } from "./readyAction.mjs";

const ctx = {action:"play", slug:"demo", entry:{title:"Demo"}, installed:true};
const games = [{slug:"demo", editionSlug:"deluxe"}];

test("ready handoffs require a confirmed installation and the requested edition", () => {
  assert.ok(readyAction(ctx, games));
  assert.ok(readyAction({...ctx,editionSlug:"deluxe"}, games));
  for (const patch of [{installed:false},{editionSlug:"another"},{entry:null},{modSlugs:["more"]},
    {action:"install"},{action:"saves"},{action:"install-mod"},{modError:"error"}]) {
    assert.equal(readyAction({...ctx,...patch},games), false);
  }
  for (const items of [null,[],[{slug:"demo",pending:true}]]) assert.equal(readyAction(ctx,items),false);
});

test("a join that needs server selection or missing information stays explicit", () => {
  const join = {host:"example.invalid",port:1234};
  const ready = options => readyAction({...ctx,action:"join",join:options},games);
  assert.ok(ready(join));
  for (const patch of [{host:""},{port:0},{port:65536},{port:1.2},{autoPick:true}]) {
    assert.equal(ready({...join,...patch}),false);
  }
  assert.equal(ready(undefined),false);
});

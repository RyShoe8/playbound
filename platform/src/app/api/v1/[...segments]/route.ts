import { z } from "zod";
import { buildKey, buildSchema, exchange, launchGrant, nativeActor, RoomError } from "@/lib/multiplayer/native/access";
import * as rooms from "@/lib/multiplayer/native/rooms";

const headers = { "Cache-Control":"private, no-store" };
const ok = (data?:unknown) => data===undefined ? new Response(null,{status:204,headers}) : Response.json(data,{headers});
const fail = (code:string,status:number) => Response.json({
  code, message:code.replaceAll("_"," ").toLowerCase(), retryable:[429,503].includes(status) || code==="STALE",
},{status,headers});
const revision = z.number().int().nonnegative();
const context = z.object({build:buildSchema}).strict();
const create = context.extend({
  title:z.string().trim().min(1).max(100), capacity:z.number().int().min(2).max(64),
  hosting:z.literal("peer"), visibility:z.literal("public"), hostParticipates:z.literal(true).optional(),
});
const signal = z.object({
  toMember:z.string().uuid(),kind:z.enum(["offer","answer","candidate"]),payload:z.string().min(1).max(16384),
}).strict();

type Context = {params: Promise<{segments:string[]}>};
async function handle(req:Request,{params}:Context) {
  if (process.env.PLAYBOUND_NATIVE_READ!=="1") return fail("NOT_FOUND",404);
  const method = req.method;
  const segments = (await params).segments;
  const [area,id,op,attempt] = segments;
  const path = segments.join("/");
  const action = method+" "+op;
  const query = new URL(req.url).searchParams;
  try {
    const body = async () => {
      if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new RoomError("INVALID_REQUEST",400);
      const text = await req.text();
      if (text.length>65536) throw new RoomError("INVALID_REQUEST",413);
      return JSON.parse(text);
    };
    const key = () => z.string().min(8).max(128).parse(req.headers.get("idempotency-key"));
    if (method==="POST" && path==="auth/launch-grant") {
      return ok(await launchGrant(req,context.parse(await body()).build));
    }
    if (method==="POST" && path==="auth/exchange") {
      const grant = context.extend({launchGrant:z.string().length(43)}).parse(await body());
      return ok(await exchange(grant.launchGrant,grant.build));
    }
    const actor = await nativeActor(req);
    const writes = process.env.PLAYBOUND_NATIVE_WRITE==="1";
    if (!writes && method!=="GET" && method!=="DELETE" && op!=="preview") return fail("UNAVAILABLE",503);
    const sameBuild = (input:z.infer<typeof buildSchema>) => {
      if (buildKey(input)!==buildKey(actor.build)) throw new RoomError("INCOMPATIBLE");
    };
    if (area==="games" && segments.length===3) {
      if (id!==actor.build.game) return fail("FORBIDDEN",403);
      if (method==="GET") {
        sameBuild(buildSchema.parse({...Object.fromEntries(query),game:id}));
        if (op==="capabilities") return ok({build:actor.build,identity:"game",maxPlayers:actor.maxPlayers,
          supported:writes && !actor.grouped ? ["browse","create","join","ready","signal","roster","confirmArrival"] : ["browse"],
          hosting:writes && !actor.grouped ? ["peer"] : [],
          ...(actor.grouped?{reason:"PARTY_REQUIRED"}:!writes?{reason:"UNAVAILABLE"}:{})});
        if (op==="rooms") return ok(await rooms.discover(actor));
      }
      if (action==="POST rooms") {
        const input = create.parse(await body());
        sameBuild(input.build);
        return ok(await rooms.createRoom(actor,input.title,input.capacity,key()));
      }
    }
    if (area!=="rooms" || !/^[a-f0-9]{64}$/.test(id || "")) return fail("NOT_FOUND",404);
    if (segments.length===2) {
      if (method==="GET") return ok(await rooms.getRoom(id,actor));
      if (method==="DELETE") return ok(await rooms.leave(id,actor,true));
    }
    if (segments.length===4) {
      if (action==="DELETE members" && attempt==="me") return ok(await rooms.leave(id,actor));
      if (action==="POST arrivals") {
        key();
        z.object({revision}).strict().parse(await body());
        return ok(await rooms.arrive(id,actor,attempt));
      }
    }
    if (segments.length!==3) return fail("NOT_FOUND",404);
    switch (action) {
      case "POST preview": {
        sameBuild(context.parse(await body()).build);
        const decision = await rooms.preview(id,actor);
        return ok(writes ? decision : {...decision,action:"unavailable",reason:"UNAVAILABLE",commit:"none"});
      }
      case "POST join": {
        const input = z.object({context,roomRevision:revision}).strict().parse(await body());
        sameBuild(input.context.build);
        return ok(await rooms.reserve(id,[actor],input.roomRevision,key()));
      }
      case "GET handoff": return ok(await rooms.recover(id,actor));
      case "GET members": return ok(await rooms.roster(id,actor));
      case "PUT ready": return ok(await rooms.ready(id,actor,z.object({ready:z.boolean()}).strict().parse(await body()).ready));
      case "PUT heartbeat": {
        const input = z.object({revision,phase:z.enum(["waiting","running"]),observedOccupancy:revision.optional()}).strict().parse(await body());
        return ok(await rooms.heartbeat(id,actor,input.phase));
      }
      case "POST signal": return ok(await rooms.sendSignal(id,actor,signal.parse(await body()),key()));
      case "GET signal": return ok(await rooms.inbox(id,actor,z.coerce.number().int().nonnegative().parse(query.get("cursor") || 0)));
      default: return fail("NOT_FOUND",404);
    }
  } catch (err) {
    if (err instanceof RoomError) return fail(err.code,err.status);
    if (err instanceof z.ZodError || err instanceof SyntaxError) return fail("INVALID_REQUEST",400);
    return fail("SERVICE_UNAVAILABLE",503);
  }
}
export {handle as GET, handle as POST, handle as PUT, handle as DELETE};

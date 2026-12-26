import { z } from "zod";
import { buildKey, buildSchema, exchange, launchGrant, nativeActor, RoomError } from "@/lib/multiplayer/native/access";
import * as queue from "@/lib/multiplayer/native/queue";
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
  hosting:z.literal("peer"), visibility:z.enum(["public","invite"]), hostParticipates:z.literal(true).optional(),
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
    const matching = process.env.PLAYBOUND_NATIVE_MATCH === "1";
    const writes = process.env.PLAYBOUND_NATIVE_WRITE==="1";
    if (!writes && method!=="GET" && method!=="DELETE" && op!=="preview") return fail("UNAVAILABLE",503);
    const sameBuild = (input:z.infer<typeof buildSchema>) => {
      if (buildKey(input)!==buildKey(actor.build)) throw new RoomError("INCOMPATIBLE");
    };
    if (method==="GET" && path==="me/offers") {
      const invitations=await rooms.invitations(actor);
      return ok({items:[...invitations,...(matching?await queue.pendingMatches(actor):[])]});
    }
    if (area==="offers" && segments.length===3 && action==="POST response") {
      const response=z.object({choice:z.enum(["accept","decline"]),revision}).strict().parse(await body());
      if (z.string().uuid().safeParse(id).success) {
        if (!matching) return fail("UNSUPPORTED",409);
        return ok(await queue.respondMatch(actor,id,response.choice,response.revision));
      }
      return ok(await rooms.respondInvite(actor,id,response.choice,response.revision));
    }
    if (area==="queue" && (matching || method==="DELETE")) {
      if (segments.length===2 && method==="GET") return ok(await queue.pollTicket(actor,id));
      if (segments.length===2 && method==="DELETE") return ok(await queue.cancelTicket(actor,id));
      if (segments.length===3 && action==="PUT heartbeat") return ok(await queue.pollTicket(actor,id,true));
    }
    if (area==="games" && segments.length===3) {
      if (id!==actor.build.game) return fail("FORBIDDEN",403);
      if (method==="GET") {
        sameBuild(buildSchema.parse({...Object.fromEntries(query),game:id}));
        if (op==="capabilities") return ok({build:actor.build,identity:"game",maxPlayers:actor.maxPlayers,
          supported:writes && !actor.grouped ? ["browse","create","join","ready","signal","roster","confirmArrival","invite",...(matching?["quickMatch"]:[])] : ["browse"],
          hosting:writes && !actor.grouped ? ["peer"] : [],
          ...(actor.grouped?{reason:"PARTY_REQUIRED"}:!writes?{reason:"UNAVAILABLE"}:{})});
        if (op==="rooms") return ok(await rooms.discover(actor));
      }
      if (action==="POST queue" && matching) {
        const label=z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
        const input=z.object({context,playlist:label,region:label,skillMode:z.enum(["casual","ranked"]).optional()}).strict().parse(await body());
        sameBuild(input.context.build);
        if (input.skillMode==="ranked") return fail("UNSUPPORTED",409);
        return ok(await queue.enqueue(actor,input.playlist,input.region,key()));
      }
      if (action==="POST rooms") {
        const input = create.parse(await body());
        sameBuild(input.build);
        return ok(await rooms.createRoom(actor,input.title,input.capacity,key(),input.visibility));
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
      case "POST invites": {
        const {recipientId}=z.object({recipientId:z.string().regex(/^[0-9a-f]{24}$/)}).strict().parse(await body());
        return ok(await rooms.invite(id,actor,recipientId,key()));
      }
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

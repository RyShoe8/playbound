import {mediaEnabled} from "../mediaConfig";
import { isIPv4 } from "node:net";
import type { PartyDoc } from "@/lib/models/Party";

export type Visitor = {ticket:string;label:string;entered:Date;expires:Date;lastMessage?:Date};
export type VisitorParty = Pick<PartyDoc,"_id"|"name"|"visibility"|"passwordHash"|"status"|"gameSlug"|"editionSlug"|"voiceEnabled"|"discord"|"publicServer"|"hostMode">;

export function openToVisitors(p:VisitorParty) {
  return p.visibility === "public" && !p.passwordHash && ["forming","ready","launching","playing"].includes(p.status);
}
function publicAddress(host:string) {
  if (!isIPv4(host)) return false;
  const [a,b] = host.split(".").map(Number);
  return a > 0 && a < 224 && ![10,127].includes(a) && !(a===100 && b>=64 && b<=127) &&
    !(a===169 && b===254) && !(a===172 && b>=16 && b<=31) &&
    !(a===192 && [0,88,168].includes(b)) && !(a===198 && [18,19,51].includes(b)) && !(a===203 && b===0);
}
// The host can select a public listing. Never serialize a private host, password,
// subscription, LAN address, raw server config or PlayBound Connect room code.
export function roomForVisitor(p:VisitorParty) {
  if (!openToVisitors(p)) return null;
  const server = p.hostMode==="public" ? p.publicServer : null;
  const port = server?.port;
  const address = server?.id && !server.protected && !server.accessId && !server.orbitMachine &&
    server.host && publicAddress(server.host) && port && Number.isInteger(port) && port>0 && port<=65535 ?
    server.host+":"+port : null;
  const voice = !mediaEnabled() && p.voiceEnabled && p.discord?.voiceChannelId && !p.discord.cleanedAt ? p.discord.inviteUrl : null;
  const build = p.editionSlug && p.editionSlug!=="official" ? "/editions/"+encodeURIComponent(p.editionSlug) : "";
  return {
    name:p.name || "Open party",
    game:p.gameSlug ? "/games/"+encodeURIComponent(p.gameSlug)+build : null,
    address,
    voice:voice && /^https:\/\/(?:discord\.gg\/|discord\.com\/invite\/)[a-zA-Z0-9_-]+$/.test(voice) ? voice : null,
  };
}

/**
 * Tell a server's owner when it needs them: it stayed down, it came back, or
 * its world backups stopped working. Shown in PlayBound, sent by email, and
 * forwarded by the Discord bot to owners who turned Discord messages on.
 */
import Notification from "@/lib/models/Notification";
import User from "@/lib/models/User";
import { sendMail } from "@/lib/mailer";
import { SITE_URL } from "@/lib/site";

export const DOWN_ALERT_MS = 14 * 60_000;

type AlertServer = { _id: unknown; name: string; ownerId?: unknown; alerts?: { enabled?: boolean; email?: boolean } | null };

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Never throws: an alert that cannot be sent must not stop the recovery it reports. */
export async function alertOwner(server: AlertServer, alert: { key: string; title: string; body: string }): Promise<boolean> {
  if (server.alerts?.enabled === false || !server.ownerId) return false;
  const href = `/hosting/servers/${String(server._id)}`;
  try {
    // The unique key is the claim: a repeated pass finds the row and sends nothing.
    await Notification.create({
      userId: server.ownerId, type: "server_alert", title: alert.title.slice(0, 200), body: alert.body.slice(0, 1000), href,
      dedupeKey: `server-alert:${String(server._id)}:${alert.key}`, meta: { serverId: String(server._id) },
    });
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) console.warn("[dedicated-hosting] owner alert not saved:", error instanceof Error ? error.message : error);
    return false;
  }
  if (server.alerts?.email === false) return true;
  try {
    const owner = await User.findById(server.ownerId).select({ email: 1 }).lean();
    if (owner?.email) await sendMail(owner.email, alert.title, `<p>${escapeHtml(alert.body)}</p><p><a href="${SITE_URL}${href}">Open your server</a></p><p>You can turn these emails off in the server's Maintenance tab.</p>`);
  } catch (error) {
    console.warn("[dedicated-hosting] owner alert email not sent:", error instanceof Error ? error.message : error);
  }
  return true;
}

type DownServer = AlertServer & { downSince?: Date | null; downAlertedAt?: Date | null };

/** Call while a server that should be online is not. The caller saves the server. */
export async function noteServerDown(server: DownServer, now: Date) {
  server.downSince ??= now;
  if (server.downAlertedAt || now.getTime() - server.downSince.getTime() < DOWN_ALERT_MS) return;
  server.downAlertedAt = now;
  await alertOwner(server, {
    key: `down:${server.downSince.toISOString()}`, title: `${server.name} is down`,
    body: `${server.name} has been offline for about ${Math.max(15, Math.round((now.getTime() - server.downSince.getTime()) / 60_000))} minutes. PlayBound keeps trying to start it. The Logs tab shows what the game last said.`,
  });
}

/** Call once the server is confirmed online. The caller saves the server. */
export async function noteServerUp(server: DownServer) {
  if (!server.downSince) return;
  const { downSince, downAlertedAt } = server;
  server.downSince = null;
  server.downAlertedAt = null;
  if (downAlertedAt) await alertOwner(server, { key: `up:${downSince.toISOString()}`, title: `${server.name} is back online`, body: `${server.name} is running again and players can join.` });
}

import { randomUUID } from "node:crypto";
import { unstable_rethrow } from "next/navigation";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { processAvatar } from "@/lib/avatar";
import { screenAvatar } from "@/lib/avatarScreening";
import { avatarUrl, craftedPicture } from "@/lib/avatarUrl";
import dbConnect from "@/lib/db";
import { checkRateLimit } from "@/lib/discussion/rateLimit";
import { userFromLauncherBearer } from "@/lib/library";
import User from "@/lib/models/User";
import { readPictureTicket } from "@/lib/pictureTicket";
import { PICTURE_TICKET_HEADER } from "@/lib/pictureTicketHeader";
import { readLimited, sameSiteChange } from "@/lib/profileUpload";
import { normalizeUsername } from "@/lib/username";

export const maxDuration = 60;
const error = (error: string, status: number) => Response.json({ error }, { status });

export async function PATCH(req: Request) {
  try {
    if (!sameSiteChange(req)) return error("Invalid origin.", 403);
    // Someone finishing sign-up holds a ticket for one picture. It wins over a session,
    // which could belong to someone else using the same browser.
    const ticket = req.headers.get(PICTURE_TICKET_HEADER);
    const newcomer = ticket ? readPictureTicket(ticket) : null;
    if (ticket && !newcomer) return error("This step has expired. Sign in and choose a picture from your profile.", 401);
    // The launcher signs in with its own token, which a browser never sends by itself.
    const id = newcomer ?? (await getServerSession(authOptions))?.user?.id ??
      String((await userFromLauncherBearer(req, { launcherOnly: true }))?._id ?? "");
    if (!id) return error("Sign in required.", 401);
    const type = req.headers.get("content-type") ?? "";
    const multipart = /^multipart\/form-data;/i.test(type);
    const raw = await readLimited(req, multipart ? 4_010_000 : 4096);
    if (!raw) return error("Choose a picture up to 4 MB.", 413);

    let form: FormData;
    try {
      if (multipart) {
        form = await new Response(new Uint8Array(raw), { headers: { "content-type": type } }).formData();
      } else {
        // Existing username-only clients send JSON.
        form = new FormData();
        const { username, preset, removePicture } = JSON.parse(raw.toString());
        if (typeof username === "string") form.set("username", username);
        if (typeof preset === "string") form.set("preset", preset);
        if (removePicture === true) form.set("removePicture", "1");
      }
    } catch {
      return error("Invalid profile update.", 400);
    }
    const name = form.get("username");
    const picture = form.get("picture");
    const remove = form.get("removePicture") === "1";
    const preset = form.get("preset");
    const crafted = craftedPicture(preset);
    const position = Number(form.get("position") ?? 50);
    if ((picture !== null && (!(picture instanceof File) || remove)) ||
        (preset !== null && (!crafted || remove || picture !== null)) ||
        !Number.isInteger(position) || position < 0 || position > 100) return error("Invalid picture.", 400);

    await dbConnect();
    const active = { _id: id, disabled: { $ne: true } };
    const account = await User.findOne(active).select("username image").lean();
    if (!account) return error("Account unavailable.", 403);
    // A picture-only change leaves the name alone.
    const pictureOnly = name === null && (picture !== null || preset !== null || remove);
    if (newcomer && (!pictureOnly || remove || avatarUrl(account.image, id))) {
      return error("Sign in to change your profile.", 403);
    }
    const username = typeof name === "string" ? name.trim() : pictureOnly ? account.username : "";
    const changes: Record<string, unknown> = {};
    if (username !== account.username) {
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return error("Use 3–20 letters, numbers or underscores.", 400);
      const usernameNormalized = normalizeUsername(username);
      if (/^(pb_[0-9a-f]{12}|admin|playbound|support|api|null|undefined)$/i.test(username) ||
          await User.exists({ _id: { $ne: id }, $or: [{ usernameNormalized }, { username: new RegExp(`^${username}$`, "i") }] })) {
        return error("That username isn’t available.", 409);
      }
      Object.assign(changes, { username, usernameNormalized });
    }
    if (picture instanceof File) {
      if (picture.size > 4_000_000) return error("Choose a picture up to 4 MB.", 413);
      if (!(await checkRateLimit("avatar:" + id, { max: 8, windowMs: 3600000 })).ok) {
        return error("Too many uploads. Try again in an hour.", 429);
      }
      const bytes = await processAvatar(Buffer.from(await picture.arrayBuffer()), picture.type, position);
      if (!bytes) return error("Choose a still JPEG, PNG or WebP, at least 64 pixels on each side and up to 16 megapixels.", 422);
      const verdict = await screenAvatar(bytes);
      if (verdict === "BLOCK") return error("This picture didn’t pass the safety check. Choose one suitable for everyone.", 422);
      if (verdict !== "SAFE") return error("We couldn’t check this picture. Try again shortly.", 503);
      changes.avatarBytes = bytes;
      changes.image = `/api/avatars/${id}?v=${randomUUID()}`;
    }
    if (crafted) changes.image = crafted;
    // Only the player's own picture is theirs to clear; a photo is dropped with its bytes.
    const clear = remove && avatarUrl(account.image, id) ? { image: 1, avatarBytes: 1 } :
      crafted ? { avatarBytes: 1 } : null;
    // One conditional write keeps a rejected picture from partially saving a rename
    // and prevents an in-flight scan from reversing a moderator's removal.
    const updated = await User.findOneAndUpdate(
      { ...active, username: account.username, image: account.image ?? null },
      { $set: changes, ...(clear ? { $unset: clear } : {}) },
      { returnDocument: "after" }
    ).select("username image").lean();
    if (!updated) return error("Your profile changed. Refresh and try again.", 409);
    return Response.json({ success: true, username: updated.username, image: avatarUrl(updated.image, id) });
  } catch (cause) {
    unstable_rethrow(cause);
    if ((cause as { code?: number })?.code === 11000) return error("That username isn’t available.", 409);
    return error("Couldn’t save your profile. Try again.", 500);
  }
}

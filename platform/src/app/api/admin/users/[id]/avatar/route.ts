import mongoose from "mongoose";
import { sameSiteChange } from "@/lib/profileUpload";
import { requireAdminSession } from "@/lib/requireAdmin";
import ModeratorAuditLog from "@/lib/models/ModeratorAuditLog";
import Notification from "@/lib/models/Notification";
import User from "@/lib/models/User";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameSiteChange(req)) return Response.json({ error: "Invalid origin." }, { status: 403 });
  const { session, error } = await requireAdminSession();
  if (error || !session) return error!;
  const { id } = await params;
  const revision = new URL(req.url).searchParams.get("v");
  if (!/^[a-f0-9]{24}$/.test(id) || !revision || !/^[a-f0-9-]{36}$/.test(revision) || id === session.user.id) {
    return Response.json({ error: "Invalid picture." }, { status: 400 });
  }
  try {
    const removed = await mongoose.connection.transaction(async (tx) => {
      const result = await User.updateOne(
        { _id: id, image: `/api/avatars/${id}?v=${revision}` },
        { $unset: { image: 1, avatarBytes: 1 } },
        { session: tx }
      );
      if (!result.modifiedCount) return false;
      await Notification.create([{
        userId: id, type: "profile_picture_removed", title: "Profile picture removed",
        body: "Your profile picture was removed because it was inappropriate. Choose a new picture suitable for everyone.",
        href: "/profile?edit=1", dedupeKey: "avatar-removed:" + revision,
      }], { session: tx });
      await ModeratorAuditLog.create([{
        actorId: session.user.id, actorUsername: session.user.username, action: "avatar_removed",
        targetType: "user", targetId: id, meta: { revision },
      }], { session: tx });
      return true;
    });
    if (!removed) return Response.json({ error: "This picture has changed. Refresh and try again." }, { status: 409 });
    return Response.json({ removed: true });
  } catch {
    return Response.json({ error: "Couldn’t remove the picture and notify the user. Try again." }, { status: 500 });
  }
}

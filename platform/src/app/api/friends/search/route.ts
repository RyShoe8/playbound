import { NextResponse } from "next/server";
import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import { getFriendsUserId } from "@/lib/friendsAuth";

export async function GET(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const query = searchParams.get("q")?.trim().replace(/^@/, "").toLowerCase();

  if (!query || query.length < 3 || query.length > 64) {
    return NextResponse.json({ users: [] });
  }

  try {
    await dbConnect();

    // Search by username only — never match or expose email.
    // Rank before limiting, so a full username can never be buried by
    // substring matches. Treat user input as literal text, including "$".
    const term = { $literal: query };
    const users = await User.aggregate<{
      _id: Types.ObjectId; username: string; image?: string;
      connectedAccounts?: { discord?: { discordUserId?: string } };
    }>([
      { $match: { _id: { $ne: new Types.ObjectId(userId) }, disabled: { $ne: true }, needsUsername: { $ne: true } } },
      { $project: { username: 1, image: 1, "connectedAccounts.discord.discordUserId": 1,
        name: { $ifNull: ["$usernameNormalized", { $toLower: "$username" }] } } },
      { $set: { position: { $indexOfCP: ["$name", term] }, exact: { $eq: ["$name", term] } } },
      { $match: { position: { $gte: 0 } } },
      { $sort: { exact: -1, position: 1, name: 1 } },
      { $limit: 20 },
    ]);

    if (users.length === 0) {
      return NextResponse.json({ users: [] });
    }

    const userIds = users.map((u) => u._id);

    // Get relationships between current user and found users
    const friendships = await Friend.find({
      $or: [
        { requesterId: userId, recipientId: { $in: userIds } },
        { requesterId: { $in: userIds }, recipientId: userId },
      ],
    }).lean();

    const friendshipMap = new Map();
    for (const f of friendships) {
      const otherId = f.requesterId.toString() === userId ? f.recipientId.toString() : f.requesterId.toString();
      if (friendshipMap.get(otherId)?.status === "blocked") continue;
      friendshipMap.set(otherId, {
        id: f._id,
        status: f.status,
        isRequester: f.requesterId.toString() === userId,
      });
    }

    const results = users.map((u) => {
      const relationship = friendshipMap.get(u._id.toString());
      let friendStatus = "none";
      if (relationship) {
        if (relationship.status === "accepted") friendStatus = "friends";
        else if (relationship.status === "pending" && relationship.isRequester) friendStatus = "outgoing_request";
        else if (relationship.status === "pending" && !relationship.isRequester) friendStatus = "incoming_request";
        else if (relationship.status === "blocked") friendStatus = "blocked";
      }

      return {
        id: u._id,
        username: u.username,
        image: u.image,
        discordLinked: !!u.connectedAccounts?.discord?.discordUserId,
        friendStatus,
        requestId: friendStatus === "incoming_request" ? relationship.id : undefined,
      };
    });

    return NextResponse.json({ users: results.filter(u => u.friendStatus !== "blocked") });
  } catch (error) {
    console.error("Error searching friends:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

import { NextResponse } from "next/server";
import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import User from "@/lib/models/User";
import Friend from "@/lib/models/Friend";
import LibraryEntry from "@/lib/models/LibraryEntry";
import { listGames } from "@/lib/catalog";
import { getFriendsUserId } from "@/lib/friendsAuth";

/**
 * GET /api/friends/discover?game=<slug>  |  ?genre=<Genre>
 *
 * Find players by what they have in their library, which the username search
 * cannot answer — that only matches on username. Only players who turned on
 * "Let players find me by game" are listed.
 *
 * Only the games shared with the requester are returned, never a person's full
 * library: the question being answered is "who else plays this", so the rest of
 * what someone owns is not this endpoint's business to reveal.
 */
export async function GET(req: Request) {
  const userId = await getFriendsUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const game = searchParams.get("game")?.trim() || "";
  const genre = searchParams.get("genre")?.trim() || "";

  if (!game && !genre) {
    return NextResponse.json({ users: [] });
  }

  try {
    await dbConnect();

    // A genre is expanded to the slugs it covers, so both modes reduce to the
    // same "library contains one of these slugs" query.
    let slugs: string[];
    if (game) {
      slugs = [game];
    } else {
      const all = await listGames();
      slugs = all.filter((g) => g.genres.includes(genre as never)).map((g) => g.slug);
      if (slugs.length === 0) return NextResponse.json({ users: [] });
    }

    const me = new Types.ObjectId(userId);
    const friendships = await Friend.find({
      $or: [{ requesterId: me }, { recipientId: me }],
    })
      .select("requesterId recipientId status")
      .lean();

    // Mirrors the shape and status vocabulary of /api/friends/search so the
    // client can render both result sets with one component.
    const statusById = new Map<string, string>();
    for (const f of friendships) {
      const isRequester = String(f.requesterId) === userId;
      const other = isRequester ? String(f.recipientId) : String(f.requesterId);
      if (statusById.get(other) === "blocked") continue;
      statusById.set(
        other,
        f.status === "accepted"
          ? "friends"
          : f.status === "blocked"
            ? "blocked"
            : isRequester
              ? "outgoing_request"
              : "incoming_request"
      );
    }
    const hidden = [...statusById].filter(([, status]) => status === "blocked").map(([id]) => new Types.ObjectId(id));

    // Only people who turned this on. The check runs before the limit, so a
    // popular game cannot fill the page with players who must stay hidden.
    const [users, catalog] = await Promise.all([
      LibraryEntry.aggregate<{
        _id: Types.ObjectId;
        slugs: string[];
        user: {
          username: string;
          image?: string;
          connectedAccounts?: { discord?: { discordUserId?: string } };
        };
      }>([
        {
          $match: {
            gameSlug: { $in: slugs },
            userId: { $nin: [me, ...hidden] },
            $or: [{ installed: true }, { saved: true }],
          },
        },
        { $group: { _id: "$userId", slugs: { $addToSet: "$gameSlug" } } },
        {
          $lookup: {
            from: User.collection.name,
            localField: "_id",
            foreignField: "_id",
            pipeline: [
              {
                $match: {
                  "preferences.findableByGames": true,
                  "preferences.appearOffline": { $ne: true },
                  "preferences.hideActivityFromFriends": { $ne: true },
                  disabled: { $ne: true },
                  needsUsername: { $ne: true },
                },
              },
              { $project: { username: 1, image: 1, "connectedAccounts.discord.discordUserId": 1 } },
            ],
            as: "user",
          },
        },
        { $unwind: "$user" },
        // Most overlap first: the strongest reason to connect.
        { $set: { overlap: { $size: "$slugs" } } },
        { $sort: { overlap: -1, _id: 1 } },
        { $limit: 40 },
      ]),
      listGames(),
    ]);

    const titleBySlug = new Map(catalog.map((g) => [g.slug, g.title]));

    const results = users.map(({ _id, slugs: matched, user }) => {
      const shared = matched.map((slug) => titleBySlug.get(slug) ?? slug);
      return {
        id: _id,
        username: user.username,
        image: user.image,
        discordLinked: Boolean(user.connectedAccounts?.discord?.discordUserId),
        friendStatus: statusById.get(String(_id)) ?? "none",
        sharedGames: shared.slice(0, 4),
        sharedCount: shared.length,
      };
    });

    return NextResponse.json({ users: results });
  } catch (error) {
    console.error("Error discovering players:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

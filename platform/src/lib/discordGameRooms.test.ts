import { describe, expect, it } from "vitest";
import { selectGameRooms } from "../../discord-bot/gameRooms.js";

const cat = (id: string, name: string) => ({ id, name, type: 4, parent_id: null });
const text = (id: string, name: string, parent_id: string | null) => ({ id, name, type: 0, parent_id });

describe("choosing the Discord rooms to retire", () => {
  const result = selectGameRooms({
    channels: [
      cat("c1", "Playbound"), cat("c2", "GAME CHANNELS — 0–C"), cat("c3", "EverQuest"), cat("c4", "PlayBound Parties"), cat("c5", "Event Rooms"),
      text("general", "general", "c1"), text("events", "events", null), text("help", "dedicated-server-support", null),
      text("custom", "off-topic", "c1"), text("bucket", "0-ad", "c2"), text("orphan", "old-game", "c2"), text("invite", "battle-for-wesnoth", "c2"),
      text("eq", "everquest", "c3"), text("quarm", "project-quarm", "c3"), text("hand", "guild-planning", "c3"),
      { ...text("renamed", "old-pack", "c3"), topic: "Old Pack · EverQuest — https://playbound.club/games/everquest/editions/old-pack" },
      text("stray", "openra", "c1"), text("night", "💬-openra-game-night", "c5"),
      { id: "v1", name: "party-abc", type: 2, parent_id: "c3" }, { id: "v2", name: "party-def", type: 2, parent_id: "c4" },
    ],
    games: [
      { slug: "everquest", title: "EverQuest", communityLinks: { playboundDiscord: { channelId: "eq" } } },
      { slug: "openra", title: "OpenRA", communityLinks: { playboundDiscord: { channelId: "stray" } } },
      { slug: "misfiled", title: "Playbound", communityLinks: { playboundDiscord: { channelId: "general" } } },
    ],
    keepId: "invite",
    editions: [{ slug: "project-quarm", playboundDiscord: { channelId: null } }],
  });

  it("takes stored, bucketed and edition rooms", () => {
    expect(result.rooms.map((r: { id: string }) => r.id)).toEqual(["bucket", "orphan", "eq", "quarm", "renamed", "stray"]);
    expect(result.categories.map((c: { id: string }) => c.id)).toEqual(["c2", "c3"]);
  });

  it("never removes the room behind the public invite", () => {
    expect(result.kept?.id).toBe("invite");
  });

  it("leaves shared rooms, hand-made rooms and party voice alone", () => {
    expect(result.leftAlone.map((r: { id: string }) => r.id)).toEqual(["general", "events", "help", "custom", "hand", "night", "v2"]);
    expect(result.voice.map((r: { id: string }) => r.id)).toEqual(["v1"]);
  });
});

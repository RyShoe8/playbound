import { create } from "zustand";

export type FriendUser = {
  id: string;
  username: string;
  image?: string | null;
  discordLinked: boolean;
  friendshipId: string;
  presence: {
    status: string;
    platform?: string;
    currentGameId?: string | null;
    currentEditionId?: string | null;
    currentPartyId?: string | null;
    currentPage?: string | null;
    currentGameTitle?: string | null;
    lastHeartbeat?: Date;
    lastSeen?: Date;
    lookingForPlayers?: boolean;
    lookingForPlayersGameIds?: string[];
    lookingForPlayersGameId?: string | null;
    /** Resolved server-side; the id alone is a slug and reads as one in the UI. */
    lookingForPlayersGameTitle?: string | null;
  };
  join?: {
    capability: string;
    label: string;
    href: string | null;
    reason?: string;
  };
  sharedGames?: { slug: string; title: string; editionSlug?: string }[];
};

export type FriendRequestUser = {
  id: string;
  username: string;
  image?: string | null;
  discordLinked: boolean;
};

export type FriendRequest = {
  id: string;
  user: FriendRequestUser;
  createdAt: Date;
  card?: { minutes: number; sharedGames: string[]; rank?: { percentile: number; game: string } };
};

type FriendsState = {
  friends: FriendUser[];
  playingFriends: FriendUser[];
  awayFriends: FriendUser[];
  onlineFriends: FriendUser[];
  offlineFriends: FriendUser[];
  lookingFriends: FriendUser[];
  inPartyFriends: FriendUser[];
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  blockedUsers: FriendUser[]; // If we decide to fetch blocks
  loading: boolean;
  refreshError: boolean;
  selectedFriend: FriendUser | null;
  
  fetchFriends: () => Promise<void>;
  fetchRequests: () => Promise<void>;
  /**
   * Apply friends/request slices from `/api/party-sync` without wiping
   * previous values when a section was omitted after a partial failure.
   */
  applyPartySync: (data: {
    friends?: FriendUser[];
    incoming?: FriendRequest[];
    outgoing?: FriendRequest[];
  }) => void;
  sendRequest: (targetUserId: string, shareStats?: boolean) => Promise<{ success: boolean; error?: string; autoAccepted?: boolean }>;
  respond: (action: "accept" | "decline" | "cancel", requestId: string) => Promise<boolean>;
  acceptRequest: (requestId: string) => Promise<void>;
  declineRequest: (requestId: string) => Promise<void>;
  cancelRequest: (requestId: string) => Promise<void>;
  unblockUser: (targetUserId: string) => Promise<void>;
  removeFriend: (friendId: string) => Promise<void>;
  blockUser: (targetUserId: string) => Promise<void>;
  setSelectedFriend: (friend: FriendUser | null) => void;
  startPolling: (intervalMs?: number) => void;
  stopPolling: () => void;
  /** Requests-only poll for badge counts. Cheap: skips the full friends/presence query. */
  startRequestsPolling: (intervalMs?: number) => void;
  stopRequestsPolling: () => void;
};

/*
 * Both store polls run for as long as a subscriber is mounted, which for the
 * requests badge means every authenticated page for the life of the tab. A tab
 * nobody is looking at does not need either: the tick is skipped while the
 * document is hidden, and becoming visible refetches immediately so the badge
 * is right by the time it can be read.
 */
function documentHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/**
 * Catch up the moment the tab is looked at again, so a skipped tick never
 * shows as a stale badge. Installed once, on the first poller to start, and
 * left in place — it does nothing while no poll is subscribed.
 */
let visibilityHooked = false;
function hookVisibilityCatchUp(refetch: () => void) {
  if (visibilityHooked || typeof document === "undefined") return;
  visibilityHooked = true;
  document.addEventListener("visibilitychange", () => {
    if (!documentHidden()) refetch();
  });
}

let pollInterval: ReturnType<typeof setInterval> | null = null;
let pollSubscribers = 0;

let requestsPollInterval: ReturnType<typeof setInterval> | null = null;
let requestsPollSubscribers = 0;

function groupFriends(friends: FriendUser[]): Pick<
  FriendsState,
  | "friends"
  | "playingFriends"
  | "awayFriends"
  | "onlineFriends"
  | "offlineFriends"
  | "lookingFriends"
  | "inPartyFriends"
> {
  const playing = friends.filter((f) => f.presence.status === "playing");
  const away = friends.filter((f) => f.presence.status === "away");
  const online = friends.filter((f) =>
    ["online", "browsing", "viewing_game", "installing", "launching"].includes(f.presence.status)
  );
  const looking = friends.filter((f) => Boolean(f.presence.lookingForPlayers));
  const inParty = friends.filter((f) => Boolean(f.presence.currentPartyId));
  const offline = friends.filter(
    (f) =>
      f.presence.status === "offline" ||
      ![
        "playing",
        "online",
        "browsing",
        "away",
        "viewing_game",
        "installing",
        "launching",
      ].includes(f.presence.status)
  );
  return {
    friends,
    playingFriends: playing,
    awayFriends: away,
    onlineFriends: online,
    offlineFriends: offline,
    lookingFriends: looking,
    inPartyFriends: inParty,
  };
}

export const useFriendsStore = create<FriendsState>((set, get) => ({
  friends: [],
  playingFriends: [],
  awayFriends: [],
  onlineFriends: [],
  offlineFriends: [],
  lookingFriends: [],
  inPartyFriends: [],
  incomingRequests: [],
  outgoingRequests: [],
  blockedUsers: [],
  loading: false,
  refreshError: false,
  selectedFriend: null,

  applyPartySync: (data) => {
    const patch: Partial<FriendsState> = {};
    if (Array.isArray(data.friends)) {
      Object.assign(patch, groupFriends(data.friends), { refreshError:false });
    }
    if (Array.isArray(data.incoming)) patch.incomingRequests = data.incoming;
    if (Array.isArray(data.outgoing)) patch.outgoingRequests = data.outgoing;
    if (Object.keys(patch).length > 0) set(patch);
  },

  fetchFriends: async () => {
    try {
      const res = await fetch("/api/friends");
      if (res.ok) {
        const data = await res.json();
        const friends: FriendUser[] = data.friends || [];
        set({ ...groupFriends(friends), refreshError:false });
      } else set({refreshError:true});
    } catch (err) {
      set({refreshError:true});
      console.error("Failed to fetch friends", err);
    }
  },

  fetchRequests: async () => {
    try {
      const res = await fetch("/api/friends/requests");
      if (res.ok) {
        const data = await res.json();
        set({
          incomingRequests: data.incoming || [],
          outgoingRequests: data.outgoing || [],
        });
      }
    } catch (err) {
      console.error("Failed to fetch requests", err);
    }
  },

  sendRequest: async (targetUserId, shareStats = false) => {
    try {
      const res = await fetch("/api/friends/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId, shareStats }),
      });
      const data = await res.json();
      if (!res.ok) return { success: false, error: data.error };
      await Promise.all([get().fetchRequests(), data.autoAccepted && get().fetchFriends()]);
      return { success: true, autoAccepted: data.autoAccepted };
    } catch (err) {
      console.error("Failed to send request", err);
      return { success: false, error: "Network error" };
    }
  },

  respond: async (action, requestId) => {
    try {
      const res = await fetch(`/api/friends/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId }),
      });
      if (!res.ok) return false;
      set(s => ({
        incomingRequests: s.incomingRequests.filter(r => r.id !== requestId),
        outgoingRequests: s.outgoingRequests.filter(r => r.id !== requestId),
      }));
      await Promise.all([get().fetchRequests(), action === "accept" && get().fetchFriends()]);
      return true;
    } catch {
      return false;
    }
  },
  acceptRequest: async id => { await get().respond("accept", id); },
  declineRequest: async id => { await get().respond("decline", id); },
  cancelRequest: async id => { await get().respond("cancel", id); },

  removeFriend: async (friendId: string) => {
    try {
      const res = await fetch("/api/friends/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ friendId }),
      });
      if (res.ok) {
        await get().fetchFriends();
      }
    } catch (err) {
      console.error("Failed to remove friend", err);
    }
  },

  blockUser: async (targetUserId: string) => {
    try {
      const res = await fetch("/api/friends/block", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId }),
      });
      if (res.ok) {
        await Promise.all([get().fetchFriends(), get().fetchRequests()]);
      }
    } catch (err) {
      console.error("Failed to block user", err);
    }
  },

  unblockUser: async (targetUserId: string) => {
    try {
      const res = await fetch("/api/friends/unblock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId }),
      });
      if (res.ok) {
        await Promise.all([get().fetchFriends(), get().fetchRequests()]);
      }
    } catch (err) {
      console.error("Failed to unblock user", err);
    }
  },

  setSelectedFriend: (friend) => set({ selectedFriend: friend }),

  startPolling: (intervalMs = 30000) => {
    pollSubscribers += 1;
    // Always refresh when a subscriber mounts.
    get().fetchFriends();
    get().fetchRequests();
    if (pollInterval) return;

    hookVisibilityCatchUp(() => {
      if (pollSubscribers > 0) {
        get().fetchFriends();
        get().fetchRequests();
      } else if (requestsPollSubscribers > 0) {
        get().fetchRequests();
      }
    });
    pollInterval = setInterval(() => {
      if (documentHidden()) return;
      get().fetchFriends();
      get().fetchRequests();
    }, intervalMs);
  },

  stopPolling: () => {
    pollSubscribers = Math.max(0, pollSubscribers - 1);
    if (pollSubscribers === 0 && pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
  },

  startRequestsPolling: (intervalMs = 30000) => {
    requestsPollSubscribers += 1;
    get().fetchRequests();
    if (requestsPollInterval) return;

    hookVisibilityCatchUp(() => {
      if (pollSubscribers > 0) {
        get().fetchFriends();
        get().fetchRequests();
      } else if (requestsPollSubscribers > 0) {
        get().fetchRequests();
      }
    });
    requestsPollInterval = setInterval(() => {
      if (documentHidden()) return;
      get().fetchRequests();
    }, intervalMs);
  },

  stopRequestsPolling: () => {
    requestsPollSubscribers = Math.max(0, requestsPollSubscribers - 1);
    if (requestsPollSubscribers === 0 && requestsPollInterval) {
      clearInterval(requestsPollInterval);
      requestsPollInterval = null;
    }
  },
}));

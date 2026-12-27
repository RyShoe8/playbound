import { create } from "zustand";

interface DiscordProfile {
  username: string;
  globalName?: string | null;
  avatar?: string | null;
  linkedAt: string;
  pings: boolean;
  pingsBlocked: boolean;
}

interface DiscordState {
  discordLinked: boolean;
  discordProfile: DiscordProfile | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  unlink: () => Promise<void>;
  /** Returns what went wrong, or null. */
  setPings: (on: boolean) => Promise<{ error: string; joinServer?: boolean } | null>;
}

export const useDiscordStore = create<DiscordState>((set) => ({
  discordLinked: false,
  discordProfile: null,
  loading: true,
  error: null,
  refresh: async () => {
    set({ loading: true, error: null });
    try {
      const res = await fetch("/api/account/discord");
      if (!res.ok) {
        throw new Error("Failed to fetch Discord status");
      }
      const data = await res.json();
      if (data.linked) {
        set({
          discordLinked: true,
          discordProfile: {
            username: data.username,
            globalName: data.globalName,
            avatar: data.avatar,
            linkedAt: data.linkedAt,
            pings: Boolean(data.pings),
            pingsBlocked: Boolean(data.pingsBlocked),
          },
          loading: false,
        });
      } else {
        set({ discordLinked: false, discordProfile: null, loading: false });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An error occurred";
      set({ error: message, loading: false });
    }
  },
  setPings: async (on) => {
    try {
      const res = await fetch("/api/account/discord", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pings: on }),
      });
      const data = await res.json();
      if (!res.ok) return { error: data.error || "Couldn’t save that. Try again.", joinServer: data.joinServer };
      set(({ discordProfile }) => ({
        discordProfile: discordProfile && { ...discordProfile, pings: on, pingsBlocked: false },
      }));
      return null;
    } catch {
      return { error: "Couldn’t save that. Try again." };
    }
  },
  unlink: async () => {
    set({ loading: true, error: null });
    try {
      const res = await fetch("/api/account/discord/unlink", { method: "POST" });
      if (!res.ok) {
        throw new Error("Failed to unlink Discord");
      }
      set({ discordLinked: false, discordProfile: null, loading: false });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "An error occurred";
      set({ error: message, loading: false });
    }
  },
}));

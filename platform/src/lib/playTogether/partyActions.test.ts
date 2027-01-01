import { describe, it, expect } from "vitest";
import { computePartyActions, PARTY_COPY, type PartyActionsInput } from "./partyActions";

/*
 * These encode the launcher's party card, which is the surface that was ahead.
 * Each case is a rule that existed only there — the web panel had none of them
 * — so if the resolver stops matching, this is what says so.
 */

const base = (over: Partial<PartyActionsInput> = {}): PartyActionsInput => ({
  viewerId: "u1",
  leaderId: "u1",
  status: "forming",
  gameSlug: "openra",
  members: [{ userId: "u1", ready: false }],
  ...over,
});

describe("ready button", () => {
  it("is inert with no game, and says why", () => {
    const a = computePartyActions(base({ gameSlug: null }));
    expect(a.ready.enabled).toBe(false);
    expect(a.ready.title).toBe(PARTY_COPY.pickGameFirst);
  });

  it("flips to cancel once readied, and changes tone with it", () => {
    const off = computePartyActions(base());
    const on = computePartyActions(base({ members: [{ userId: "u1", ready: true }] }));
    expect(off.ready.label).toBe(PARTY_COPY.readyUp);
    expect(off.ready.tone).toBe("success");
    expect(on.ready.label).toBe(PARTY_COPY.cancelReady);
    expect(on.ready.tone).toBe("secondary");
  });

  it("disappears once the party is in a game", () => {
    expect(computePartyActions(base({ status: "playing" })).ready.visible).toBe(false);
  });
});

describe("join button", () => {
  it("reads Start Game for the leader and Join Game for a ready member", () => {
    const leader = computePartyActions(base({ members: [{ userId: "u1", ready: true }] }));
    expect(leader.join.label).toBe(PARTY_COPY.startGame);
    expect(leader.join.enabled).toBe(true);

    const member = computePartyActions(
      base({
        viewerId: "u2",
        leaderId: "u1",
        status: "playing",
        members: [
          { userId: "u1", ready: true },
          { userId: "u2", ready: true },
        ],
      })
    );
    expect(member.join.label).toBe(PARTY_COPY.joinGame);
  });

  it("disables Start Game until every member has readied", () => {
    const a = computePartyActions(
      base({
        members: [
          { userId: "u1", ready: true },
          { userId: "u2", ready: false },
        ],
      })
    );
    expect(a.join.visible).toBe(true);
    expect(a.join.label).toBe(PARTY_COPY.startGame);
    expect(a.join.enabled).toBe(false);
    expect(a.join.title).toBe(PARTY_COPY.waitingForPartyReady);
  });

  it("enables Start Game once the whole party is ready", () => {
    const a = computePartyActions(
      base({
        members: [
          { userId: "u1", ready: true },
          { userId: "u2", ready: true },
        ],
      })
    );
    expect(a.join.enabled).toBe(true);
    expect(a.join.title).toBe("");
  });

  it("holds a member on Waiting for host until the host has started", () => {
    const a = computePartyActions(
      base({ viewerId: "u2", members: [{ userId: "u2", ready: true }] })
    );
    expect(a.join.label).toBe(PARTY_COPY.waitingForHost);
    expect(a.join.enabled).toBe(false);
    expect(a.join.title).toBe(PARTY_COPY.hostMustStart);
    expect(a.join.icon).toBe("loader");
  });

  /*
   * A virtual-LAN party has no listen server to probe, so selfHostReady is a
   * flag nothing ever sets. HoloCure sat on "Waiting for host" forever.
   */
  it("does not wait on selfHostReady when the party is on a virtual LAN", () => {
    const a = computePartyActions(
      base({
        viewerId: "u2",
        status: "playing",
        hostMode: "self",
        selfHostReady: false,
        lan: { enabled: true, status: "ready" },
        members: [{ userId: "u2", ready: true }],
      })
    );
    expect(a.join.label).toBe(PARTY_COPY.joinGame);
    expect(a.join.enabled).toBe(true);
  });

  it("waits for the direct-IP listener even after the party network connects", () => {
    const session = base({
      viewerId: "u2", status: "launching", hostMode: "self", selfHostReady: false,
      lan: { enabled: true, requiresHostReady: true, status: "ready" },
      members: [{ userId: "u2", ready: true }],
    });
    expect(computePartyActions(session).join).toMatchObject({ label: PARTY_COPY.waitingForHost, enabled: false });
    const listening = { ...session, selfHostReady: true, status: "playing" };
    expect(computePartyActions(listening).join).toMatchObject({ label: PARTY_COPY.joinGame, enabled: true });
    expect(computePartyActions({ ...listening, lan: { ...listening.lan, status: "pending" } }).join.enabled).toBe(false);
  });

  it("says Server Starting… while a hosted room is still coming up", () => {
    const a = computePartyActions(
      base({
        viewerId: "u2",
        status: "playing",
        hosted: { enabled: true, status: "pending" },
        members: [{ userId: "u2", ready: true }],
      })
    );
    expect(a.join.label).toBe(PARTY_COPY.serverStarting);
    expect(a.join.title).toBe(PARTY_COPY.serverStillStarting);
  });

  /*
   * Whether a join is armed is client-side state the server cannot see, so the
   * resolver emits both readings and the client picks. That is what stops the
   * launcher writing its own labels for the armed case.
   */
  it("offers an armed reading that stays clickable, so the wait can be called off", () => {
    const a = computePartyActions(
      base({
        viewerId: "u2",
        hosted: { enabled: true, status: "pending" },
        members: [{ userId: "u2", ready: true }],
      })
    );
    expect(a.join.enabled).toBe(false);
    expect(a.joinArmed.enabled).toBe(true);
    expect(a.joinArmed.label).toBe(PARTY_COPY.joinArmed);
    expect(a.joinArmed.title).toBe(PARTY_COPY.joinArmedTitle);
    expect(a.joinArmed.icon).toBe("loader");
    // Both readings appear and disappear together.
    expect(a.joinArmed.visible).toBe(a.join.visible);
  });

  it("surfaces the connect error rather than a generic one", () => {
    const a = computePartyActions(
      base({
        viewerId: "u2",
        status: "playing",
        hosted: { enabled: true, status: "failed", error: "VPS out of slots" },
        members: [{ userId: "u2", ready: true }],
      })
    );
    expect(a.join.title).toBe("VPS out of slots");
    expect(a.join.enabled).toBe(false);
  });

  it("is hidden until the viewer readies up", () => {
    expect(computePartyActions(base()).join.visible).toBe(false);
    expect(
      computePartyActions(base({ members: [{ userId: "u1", ready: true }] })).join.visible
    ).toBe(true);
  });
});

describe("couch parties", () => {
  const couchInput = (over: Partial<PartyActionsInput> = {}) =>
    base({
      gameSlug: "streets-of-rage-remake",
      couch: { enabled: true, status: "none" },
      members: [
        { userId: "u1", ready: true },
        { userId: "u2", ready: true },
      ],
      ...over,
    });

  it("gives the leader Start Game and members Join online when the link is ready", () => {
    expect(computePartyActions(couchInput()).join.visible).toBe(true);
    expect(
      computePartyActions(couchInput({ viewerId: "u2", leaderUsername: "Ry" })).join.visible
    ).toBe(true);
    expect(
      computePartyActions(couchInput({ viewerId: "u2" })).join.label
    ).toBe(PARTY_COPY.joinOnline);
    expect(computePartyActions(couchInput({viewerId:"u2"})).join.enabled).toBe(true);
    expect(
      computePartyActions(
        couchInput({
          viewerId: "u2",
          status: "playing",
          couch: { enabled: true, status: "ready", joinCode: "AB3D" },
        })
      ).join.label
    ).toBe(PARTY_COPY.joinOnline);
  });

  it("never says no online play", () => {
    expect(PARTY_COPY.couchBadge).not.toMatch(/no online play/i);
    expect(computePartyActions(couchInput()).couch?.badge).toBe(PARTY_COPY.couchBadge);
  });

  it("names whose machine runs it, from the viewer's side", () => {
    expect(computePartyActions(couchInput()).couch?.where).toMatch(/your PC/);
    expect(
      computePartyActions(couchInput({ viewerId: "u2", leaderUsername: "Ry" })).couch?.where
    ).toMatch(/Ry's PC/);
  });

  it("tells each role what happens next", () => {
    expect(computePartyActions(couchInput()).couch?.note).toBe(PARTY_COPY.couchLeaderNext);
    expect(computePartyActions(couchInput({ viewerId: "u2" })).couch?.note).toBe(
      PARTY_COPY.couchMemberNext
    );
  });

  it("derives the controller link when only a code was published", () => {
    const a = computePartyActions(
      couchInput({ couch: { enabled: true, status: "ready", joinCode: "AB3D" } })
    );
    expect(a.couch?.joinUrl).toBe("https://playbound.club/c/AB3D");
  });

  it("never waits on a server a couch party does not have", () => {
    const a = computePartyActions(couchInput({ viewerId: "u2", hostMode: "self" }));
    expect(a.join.visible).toBe(true);
    expect(a.join.label).toBe(PARTY_COPY.joinOnline);
    expect(a.notes).toEqual([]);
  });

  it("is null for an online game", () => {
    expect(computePartyActions(base()).couch).toBeNull();
  });
});

describe("notes", () => {
  it("asks a public party to pick a server before anything else", () => {
    const a = computePartyActions(
      base({ hostMode: "public", hosted: { enabled: true, status: "none" } })
    );
    expect(a.notes).toEqual([{ tone: "info", text: PARTY_COPY.hostedPickServer }]);
  });

  it("reports a LAN failure as an error, with the reason when there is one", () => {
    const a = computePartyActions(
      base({ lan: { enabled: true, status: "failed", error: "reflector down" } })
    );
    expect(a.notes).toContainEqual({ tone: "error", text: "reflector down" });
  });

  it("falls back to the standard wording when no reason came back", () => {
    const a = computePartyActions(base({ lan: { enabled: true, status: "failed" } }));
    expect(a.notes).toContainEqual({ tone: "error", text: PARTY_COPY.lanFailed });
  });
});

describe("the two panels cannot disagree", () => {
  it("hands both clients the same member-row words", () => {
    const a = computePartyActions(base());
    expect(a.memberReadyLabel).toBe("Ready");
    expect(a.memberNotReadyLabel).toBe("Not ready");
  });

  it("shows the playing pill only when there is no join button to show", () => {
    const playing = computePartyActions(
      base({ viewerId: "u2", status: "playing", members: [{ userId: "u2", ready: false }] })
    );
    expect(playing.join.visible).toBe(true);
    expect(playing.playingPill).toBe(false);

    /*
     * Couch members keep Join online while the party is playing — they still
     * need the controller link. The playing pill is for members who already
     * have nothing left to press.
     */
    const couchMember = computePartyActions(
      base({
        viewerId: "u2",
        status: "playing",
        gameSlug: "streets-of-rage-remake",
        couch: { enabled: true, status: "ready", joinCode: "AB3D" },
        members: [{ userId: "u2", ready: true }],
      })
    );
    expect(couchMember.join.visible).toBe(true);
    expect(couchMember.join.label).toBe(PARTY_COPY.joinOnline);
    expect(couchMember.playingPill).toBe(false);
  });
});

describe("server control note", () => {
  const withControl = (phase: "live" | "pre-launch" | null, over = {}) =>
    computePartyActions(
      base({ serverControl: { supported: true, phase }, ...over })
    );

  it("says nothing when the game has no controls", () => {
    expect(computePartyActions(base()).serverControl).toBeNull();
    expect(
      computePartyActions(base({ serverControl: { supported: false, phase: null } })).serverControl
    ).toBeNull();
  });

  it("tells a pre-launch host to set the room up before it starts", () => {
    const note = withControl("pre-launch").serverControl;
    expect(note?.phase).toBe("pre-launch");
    expect(note?.lead).toBe(PARTY_COPY.serverControlPreLaunch);
  });

  it("switches to the live wording once the room is running", () => {
    expect(withControl("live").serverControl?.lead).toBe(PARTY_COPY.serverControlLive);
  });

  /*
   * The launcher's controls are behind an overlay chord and the web's are on
   * the page, so the tails cannot match — but both are authored here, so
   * neither surface can be reworded on its own.
   */
  it("carries a tail for each surface, with the chord left to the launcher", () => {
    const note = withControl("pre-launch").serverControl;
    expect(note?.launcherTail).toContain("{key}");
    expect(note?.webTail).not.toContain("{key}");
  });

  it("goes quiet once the party has ended", () => {
    expect(withControl("live", { status: "ended" }).serverControl).toBeNull();
  });
});

import { assertPartyChoice } from "./partyChoice.mjs";

// Keep the same disclosure, draft and confirmation flow in both clients.
export function groupPicker(friends, api) {
  const node = (tag, text) => {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    return item;
  };
  const button = (label, fn) => {
    const item = node("button", label);
    item.type = "button";
    item.addEventListener("click", fn);
    return item;
  };
  const root = node("details");
  root.className = "pb-group-picker";
  const roster = node("div"),
    result = node("div"),
    status = node("p"),
    tools = node("div");
  const selected = new Set();
  const timing = node("p");
  let when = 0,
    availability = [],
    revision = 0;
  function describeTime() {
    timing.hidden = !when || !selected.size;
    if (timing.hidden) return;
    const available = [...selected].filter((id) => availability.includes(id)).length;
    const start = new Date(when).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
    timing.textContent =
      start +
      " · " +
      available +
      " of " +
      selected.size +
      " friends marked free at the start. Invite to an unlisted two-hour party.";
  }
  root.setTime = (next, freeIds = []) => {
    availability = freeIds;
    if (next !== when) {
      revision++;
      when = next;
      // An expired planned invitation must never become an immediate one.
      if (!when) {
        games = [];
        result.replaceChildren();
        status.textContent = "";
      } else if (games.length) show();
      else {
        result.replaceChildren();
        status.textContent = "";
      }
    }
    describeTime();
    update();
  };
  status.setAttribute("role", "status");
  roster.className = "pb-group-list";
  tools.className = "pb-group-actions";
  let busy = false,
    games = [],
    previous,
    index = 0;
  function update() {
    for (const input of roster.querySelectorAll("input"))
      input.disabled = busy || (!input.checked && selected.size === 3);
    for (const control of root.querySelectorAll("button")) control.disabled = busy;
    find.disabled = busy || !selected.size;
    find.textContent = selected.size ? "Find games for " + (selected.size + 1) : "Find games";
  }
  async function run(work) {
    const start = revision;
    if (busy) return;
    busy = true;
    update();
    try {
      await work();
    } catch (error) {
      if (start === revision) status.textContent = error.message || "Try again.";
    } finally {
      busy = false;
      update();
    }
  }
  function show() {
    const game = games[index];
    if (!game) return;
    const card = node("div");
    card.className = "pb-group-game";
    if (game.cover) {
      try {
        const url = new URL(game.cover, "https://playbound.club");
        if (url.protocol === "https:") {
          const img = node("img");
          img.alt = "";
          img.referrerPolicy = "no-referrer";
          img.onerror = () => img.remove();
          img.src = url.href;
          card.append(img);
        }
      } catch {
        /* The title and controls do not depend on an image. */
      }
    }
    const text = node("div");
    text.append(
      node("strong", game.title),
      node("small", game.edition + " · In all " + (selected.size + 1) + " PC libraries"),
    );
    card.append(text);
    const actions = node("div");
    actions.className = "pb-group-actions";
    actions.append(
      button((when ? "Schedule & invite " : "Invite ") + selected.size, () =>
        run(async () => {
          const ids = [...selected];
          const start = revision;
          const current = () => start === revision && root.isConnected;
          status.textContent = "Checking your group…";
          const fresh = await api.find(ids);
          if (!current()) return;
          if (!fresh.games.some((g) => g.slug === game.slug && g.editionSlug === game.editionSlug)) {
            games = [];
            result.replaceChildren();
            throw Error("The group’s options changed. Find games again.");
          }
          if (when) {
            const draft = await api.planner.plan(
              when,
              {
                gameSlug: game.slug,
                editionSlug: game.editionSlug,
                title: game.title + " · " + game.edition,
              },
              ids,
            );
            if (!current()) return;
            await Promise.allSettled(ids.map((id) => api.planner.invite(draft, id)));
            if (!current()) return;
            const sent = ids.filter((id) => draft.sent.has(id)).length;
            const complete = sent === ids.length;
            status.textContent = complete
              ? "Invited " + sent + " to " + game.title + "."
              : sent + " of " + ids.length + " invited. Review the plan or retry the remaining invitations.";
            if (complete) {
              games = [];
              result.replaceChildren(card);
            } else actions.querySelector("button").textContent = "Retry remaining";
            result.querySelector("[data-open-group-plan]")?.remove();
            const open = button("Open plan", () => api.openPlan(draft.id));
            open.dataset.openGroupPlan = "";
            open.className = "pb-plan-link";
            result.append(open);
            return;
          }
          const party = await api.party(game);
          if (!current()) return;
          assertPartyChoice(party, game.slug, game.editionSlug);
          if (!party.selection) throw Error("Refresh the party before inviting.");
          const { results } = await api.invite(party, ids);
          if (!current()) return;
          games = [];
          const present = results.filter((r) => r.alreadyMember).length;
          const sent = results.filter((r) => r.status === 201).length;
          status.textContent =
            present === ids.length
              ? "Everyone you selected is already in your party."
              : sent + present === ids.length
                ? "Invited to " + game.title + ". Open your party to check setup."
                : sent +
                  " of " +
                  (ids.length - present) +
                  " invited. Check the remaining invites in your party.";
          result.replaceChildren();
        }),
      ),
    );
    if (games.length > 1) {
      const move = (step) => {
        previous = index;
        index = (index + step + games.length) % games.length;
        show();
      };
      actions.append(
        button("Next game", () => move(1)),
        button("Pick for us", () => move(1 + Math.floor(Math.random() * (games.length - 1)))),
      );
      if (previous !== undefined)
        actions.append(
          button("Undo", () => {
            index = previous;
            previous = undefined;
            show();
          }),
        );
    }
    result.replaceChildren(card, actions);
    status.textContent = index + 1 + " of " + games.length + " shared games. Check this PC before launch.";
  }
  for (const friend of friends) {
    const label = node("label"),
      input = node("input");
    input.type = "checkbox";
    input.addEventListener("change", () => {
      if (input.checked) selected.add(friend.id);
      else selected.delete(friend.id);
      games = [];
      describeTime();
      result.replaceChildren();
      status.textContent = "";
      update();
    });
    label.append(input, document.createTextNode(friend.username));
    roster.append(label);
  }
  const find = button("Find games", () =>
    run(async () => {
      status.textContent = "Checking shared editions…";
      result.replaceChildren();
      games = [];
      const start = revision;
      const fresh = await api.find([...selected]);
      if (start !== revision || !root.isConnected) return;
      games = fresh.games;
      previous = undefined;
      index = 0;
      if (!games.length)
        status.textContent = "No shared PC edition found. Try another group or choose a game in your party.";
      else show();
    }),
  );
  tools.append(find);
  root.append(
    node("summary", "Find a game for the group"),
    node("p", "Choose up to three friends. Browse shared games before you invite anyone."),
    roster,
    timing,
    tools,
    result,
    status,
  );
  describeTime();
  update();
  return root;
}

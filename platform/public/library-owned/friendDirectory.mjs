// Shared by the site and Electron. Account reads and actions stay in each shell.
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(label, action, primary = false) {
  const node = element("button", primary ? "fd-primary" : "fd-button", label);
  node.type = "button";
  node.onclick = action;
  return node;
}
function avatar(user) {
  const face = element("span", "fd-face", user.username.slice(0, 1).toUpperCase());
  face.setAttribute("aria-hidden", "true");
  if (/^(https:\/\/|\/(?!\/))/i.test(user.image || "")) {
    const img = element("img");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => img.remove();
    img.src = user.image;
    face.append(img);
  }
  return face;
}
function identity(user, hint, profile) {
  const label = element("div", "fd-name");
  label.append(button(user.username, () => profile(user.username)), element("small", "", hint));
  const row = element("div", "fd-person");
  row.append(avatar(user), label);
  return row;
}

export function mountUsername(host, { search, send, accept, profile, requests }) {
  const input = element("input", "fd-input");
  input.type = "search";
  input.placeholder = "Search by username";
  input.setAttribute("aria-label", "Username");
  input.maxLength = 65;
  input.autocomplete = "off";
  const message = element("small");
  message.setAttribute("role", "status");
  const list = element("div", "fd-results");
  const footer = button("View requests →", requests);
  host.replaceChildren(input, message, list, footer);
  let timer, read, version = 0;
  const pending = new Set();
  const confirmed = new Map();
  function show(users) {
    list.replaceChildren();
    message.textContent = users.length ? users.length + (users.length === 1 ? " player found" : " players found") : "No players found. Check the spelling.";
    for (const user of users) {
      const row = element("div", "fd-match");
      const line = element("div", "fd-line");
      line.append(identity(user, user.sharedGames?.join(" · "), profile));
      const status = confirmed.get(user.id) || user.friendStatus;
      const incoming = status === "incoming_request";
      if (status === "friends" || status === "outgoing_request") {
        line.append(element("strong", "fd-done", status === "friends" ? "✓ Friends" : "✓ Request sent"));
      } else if (incoming && !user.requestId) {
        line.append(button("Review request", requests));
      } else {
        const consent = element("input");
        consent.type = "checkbox";
        const error = element("small", "fd-error");
        error.setAttribute("role", "alert");
        const action = button(incoming ? "Accept" : "Add friend", async () => {
          if (pending.has(user.id)) return;
          pending.add(user.id);
          action.disabled = consent.disabled = true;
          error.textContent = "";
          try {
            const result = await (incoming ? accept(user.requestId) : send(user.id, consent.checked));
            if (result?.error || result?.success === false) throw Error(result.error || "Please try again.");
            confirmed.set(user.id, incoming || result?.autoAccepted ? "friends" : "outgoing_request");
          } catch (err) {
            error.textContent = err.message || "Please try again.";
          } finally {
            pending.delete(user.id);
            action.disabled = consent.disabled = false;
            if (confirmed.has(user.id) && row.isConnected) show(users);
            else if (!row.isConnected && host.isConnected) lookup();
          }
        }, true);
        action.disabled = pending.has(user.id);
        line.append(action);
        if (!incoming) {
          const label = element("label", "fd-consent");
          label.append(consent, "Include my hours, playtime rank and shared games with this request");
          row.append(label);
        }
        row.append(error);
      }
      row.prepend(line);
      list.append(row);
    }
  }
  function lookup() {
    const id = ++version;
    clearTimeout(timer);
    read?.abort();
    list.replaceChildren();
    const query = input.value.trim().replace(/^@/, "");
    if (query.length < 3) {
      message.textContent = "Type at least 3 characters.";
      return;
    }
    message.textContent = "Searching…";
    read = new AbortController();
    timer = setTimeout(async () => {
      try {
        const data = await search(query, read.signal);
        if (id !== version) return;
        if (!Array.isArray(data?.users)) throw Error(data?.error || "Search unavailable.");
        show(data.users.filter(u => u.friendStatus !== "blocked"));
      } catch (err) {
        if (id !== version) return;
        message.textContent = err.message;
        list.append(button("Retry", lookup));
      }
    }, 240);
  }
  input.oninput = lookup;
  input.onkeydown = e => {
    if (e.key === "Escape" && input.closest("dialog")) {
      e.preventDefault();
      input.closest("dialog").close();
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      (list.querySelector(".fd-primary") || list.querySelector("button"))?.focus();
    }
  };
  lookup();
  input.focus();
  return () => { ++version; clearTimeout(timer); read?.abort(); host.replaceChildren(); };
}

export function requestCards(host, incoming, outgoing, { profile, respond }) {
  host.replaceChildren();
  for (const [sent, rows] of [[false, incoming], [true, outgoing]]) {
    host.append(element("h2", "", (sent ? "Sent" : "Incoming") + " requests (" + rows.length + ")"));
    if (!rows.length) {
      host.append(element("p", "fd-muted", sent ? "No sent requests pending." : "You’re all caught up."));
      continue;
    }
    const grid = element("div", "fd-cards");
    for (const { id, user, createdAt, card } of rows) {
      const panel = element("article", "fd-card");
      const age = Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 60000);
      const when = !Number.isFinite(age) ? "" : age < 1 ? "just now" : age < 60 ? Math.floor(age)+"m ago" :
        age < 1440 ? Math.floor(age/60)+"h ago" : Math.floor(age/1440)+"d ago";
      panel.append(identity(user, (sent ? "Sent " : "Requested ") + when, profile));
      if (card && !sent) {
        const stats = element("div", "fd-stats");
        if (card.minutes > 0) {
          const hours = element("div");
          hours.append(element("small", "", "Hours played"), element("strong", "", card.minutes < 60 ? "<1" :
            Math.floor(card.minutes / 60).toLocaleString()), element("small", "", "Across all games"));
          stats.append(hours);
        }
        if (card.rank?.percentile) {
          const rank = element("div", "fd-rank");
          rank.append(element("small", "", "Playtime rank"), element("strong", "", "Top " + card.rank.percentile + "%"), element("small", "", card.rank.game));
          stats.append(rank);
        }
        if (stats.childElementCount) panel.append(stats);
        const games = element("div", "fd-games");
        const count = card.sharedGames.length;
        games.append(element("strong", "", count+" shared game"+(count === 1 ? "" : "s")));
        for (const game of card.sharedGames.slice(0, 6)) games.append(element("span", "", game));
        if (count > 6) games.append(element("span", "", "+" + (count-6)));
        panel.append(games);
      }
      const actions = element("div", "fd-actions");
      const error = element("small", "fd-error");
      error.setAttribute("role", "alert");
      for (const verb of sent ? ["Cancel"] : ["Accept", "Decline"]) {
        actions.append(button(verb, async () => {
          for (const b of actions.children) b.disabled = true;
          try {
            const result = await respond(verb.toLowerCase(), id);
            if (result?.error || result === false) throw Error(result?.error || "Could not update this request. Try again.");
            panel.remove();
          } catch (err) {
            error.textContent = err.message;
            for (const b of actions.children) b.disabled = false;
          }
        }, verb === "Accept"));
      }
      actions.append(button("View profile →", () => profile(user.username)));
      panel.append(actions, error);
      grid.append(panel);
    }
    host.append(grid);
  }
}

export function compatibleGames(people, catalog) {
  if (!people.length || people.length >= 8) return [];
  return (people[0].sharedGames || []).filter(game => {
    const option = catalog.find(g => g.slug === game.slug);
    return option && (!option.maxPlayers || option.maxPlayers > people.length) &&
      people.every(p => p.sharedGames?.some(g => g.slug === game.slug && g.editionSlug === game.editionSlug));
  });
}

export function leadAction(friends, party, rooms, free, next, count, invite) {
  if (party) {
    const members = party.members || [];
    const ready = members.filter(m=>m.ready).length;
    return { title: party.gameTitle || party.name || "Your party",
      info: [party.editionSlug, party.campaign ? members.length + " in the campaign room" : ready + " of " + members.length + " ready"].filter(Boolean).join(" · "),
      action:"Return to party", type:"party" };
  }
  if (invite && friends.some(f=>f.id===invite.senderId)) {
    return { title:invite.senderUsername + " invited you to play", info:[invite.title || invite.gameSlug,
      invite.editionSlug, "Expires " + new Date(invite.expiresAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})].filter(Boolean).join(" · "),
      action:"Review invite", type:"invite" };
  }
  for (const room of rooms) {
    const friend = friends.find(f => f.presence?.currentPartyId === room.id && f.presence.status !== "offline");
    const seats = room.maxSize - (room.memberCount ?? room.members?.length);
    if (friend && !room.hasPassword && room.status !== "ended" && seats > 0 && ["friends","public"].includes(room.visibility)) {
      return { title: friend.username + " is in a party", info: [room.gameTitle || room.gameSlug, room.editionSlug, seats + " open seat" + (seats===1?"":"s")].filter(Boolean).join(" · "), action:"Join party", type:"join", id:room.id };
    }
  }
  if (free.length) return { title: free[0].username + (free.length > 1 ? " and " + (free.length-1) + " more are free" : " is free now"), info: "Choose who to invite and review your shared games.", action:"Choose a game", type:"choose" };
  if (next) return { title: "Play with " + next.username, info: next.label, action:"Plan a party", type:"time", id:next.id };
  if (!friends.length && count) return { title:"New friend requests", info:"See who wants to connect.", action:"Review requests", type:"requests" };
  return friends.length ? { title:"When can you play?", info:"Share a window and see when your friends are free.", action:"Find a time", type:"time" } :
    { title:"Find your first teammate", info:"Search by username or find players who share your games.", action:"Add friends", type:"add" };
}

const local = d => new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0,16);

const minutes = text => Number(text.slice(0,2))*60 + Number(text.slice(3,5));

// A temporary window follows device time. Weekly slots follow the player's
// saved schedule zone (including when the device is travelling).
export function editWindow(saved, save, quick = false) {
  const dialog = element("dialog", "fd-modal");
  dialog.setAttribute("aria-label","Set availability");
  const current = saved.window && Date.parse(saved.window.endsAt) > Date.now() ? saved.window : null;
  const start = quick ? new Date() : current ? new Date(current.startsAt) : new Date(Math.ceil((Date.now()+1)/1800000)*1800000);
  const end = current && !quick ? new Date(current.endsAt) : new Date(+start+7200000);
  const form = element("form", "fd-editor");
  form.innerHTML = `<h2>Set availability</h2>
    <label>Day<input class="fd-input" type="date" required></label>
    <div class="fd-line"><label>Start time<input class="fd-input" type="time" required></label>
    <label>End time<input class="fd-input" type="time" required></label></div>
    <label><input type="checkbox"> Repeat weekly</label><small></small>
    <small class="fd-error" role="alert"></small><div class="fd-actions"><button class="fd-primary" type="submit">Save availability</button></div>`;
  const [day, from, to, weekly] = form.querySelectorAll("input");
  day.value = local(start).slice(0,10);
  from.value = local(start).slice(-5);
  to.value = local(end).slice(-5);
  const note = form.querySelector("small");
  function describe() {
    note.textContent = (weekly.checked ? saved.timezone+" · Repeats on the selected weekday. " :
      Intl.DateTimeFormat().resolvedOptions().timeZone + " · An earlier end means the next day. " +
      (current ? "Replaces your one-time window. " : "")) +
      (saved.publishLooking ? "Looking to Party is on during play windows." : "Only friends can see this.");
  }
  weekly.onchange = describe;
  describe();
  form.querySelector(".fd-actions").append(button("Cancel", () => dialog.close()));
  form.onsubmit = async e => {
    e.preventDefault();
    const error = form.querySelector(".fd-error");
    const date = new Date(day.value+"T"+from.value);
    const finish = new Date(day.value+"T"+to.value);
    let next;
    if (weekly.checked) {
      const slot = { day: date.getDay(), startMinute: minutes(from.value), endMinute: minutes(to.value) || 1440 };
      if (slot.endMinute <= slot.startMinute) { error.textContent = "For overnight repeats, add a window on each day."; return; }
      if (saved.weekly.some(s => s.day === slot.day && slot.startMinute < s.endMinute && slot.endMinute > s.startMinute)) {
        error.textContent = "This overlaps a saved weekly time. Edit it in Weekly schedule."; return;
      }
      next = { ...saved, weekly: [...saved.weekly, slot] };
    } else {
      if (finish < date) finish.setDate(finish.getDate()+1);
      if (+finish <= Date.now() || +finish === +date || +finish - +date > 86400000 || +finish > Date.now()+8*86400000) {
        error.textContent = "Choose a window of up to 24 hours that ends within the next week."; return;
      }
      next = { ...saved, window: { startsAt:date.toISOString(), endsAt:finish.toISOString() } };
    }
    form.querySelector("button").disabled = true;
    try {
      const failure = await save(next);
      if (failure) error.textContent = failure;
      else dialog.close();
    } finally { form.querySelector("button").disabled = false; }
  };
  dialog.append(form);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
}

// Compute each person's week once per refresh. Compare local schedule minutes
// in real time, including short one-off windows and daylight-saving changes.
export function nextWindows(data, now, availableAt) {
  if (!data?.availability) return [];
  const start = Math.floor(now/60000)*60000;
  const end = start + 7*86400000;
  const schedule = a => {
    const times = [];
    if (a.window && Date.parse(a.window.endsAt)>now) times.push([Math.max(now, Date.parse(a.window.startsAt)),Date.parse(a.window.endsAt)]);
    if (a.weekly.length) {
      const weekly = {...a,window:null};
      const fmt = new Intl.DateTimeFormat("en-US",{timeZone:a.timezone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
      // Jump to each boundary instead of formatting all 10,080 minutes.
      for (let t=start; t<end;) {
        const parts = fmt.formatToParts(t);
        const part = key => parts.find(p=>p.type===key).value;
        const day = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].indexOf(part("weekday"));
        const minute = +part("hour")*60 + Number(part("minute"));
        const boundaries = a.weekly.filter(slot => slot.day===day).flatMap(s=>[s.startMinute,s.endMinute]).filter(m=>m>minute);
        const until = Math.min(end, t + Math.min(60-minute%60, ...boundaries.map(m=>m-minute))*60000);
        if (availableAt(weekly,t)) times.push([t,until]);
        t = until;
      }
    }
    const merged = [];
    for (const slot of times.sort((a,b)=>a[0]-b[0])) {
      const prev = merged.at(-1);
      if (prev && prev[1]>=slot[0]) prev[1]=Math.max(prev[1],slot[1]);
      else merged.push(slot);
    }
    return merged.filter(([,until])=>until>now);
  };
  const mine = schedule(data.availability);
  return data.friends.flatMap(friend => {
    const windows = schedule(friend.availability);
    if (!windows.length) return [];
    const match = windows.flatMap(([s,e])=>mine.map(([a,b])=>[Math.max(s,a),Math.min(e,b)])).find(([s,e])=>e-s>=1800000);
    const [from,to] = match || windows[0];
    const label = new Date(from).toLocaleString([], {weekday:"short",hour:"numeric",minute:"2-digit"})+" – "+new Date(to).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"});
    return [{id:friend.id,username:friend.username,label,from,to,match:!!match,free:availableAt(friend.availability,now)}];
  }).sort((a,b)=>Number(b.match)-Number(a.match) || a.from-b.from);
}

// The Inbox owns the response. A suggestion never marks an invitation read.
export function watchInvites(read, emit, host) {
  let disposed = false;
  let timer, expiry;
  function stop() {
    disposed = true;
    clearTimeout(timer);
    clearTimeout(expiry);
  }
  async function refresh() {
    if (host && !host.isConnected) return stop();
    if (!document.hidden && (!host || host.getClientRects().length)) {
      try {
        const data = await read();
        if (disposed || (host && !host.isConnected)) return stop();
        const item = data?.invites?.find(i => i.direction === "incoming" && i.status === "pending" && Date.parse(i.expiresAt)>Date.now());
        clearTimeout(expiry);
        emit(item || null);
        if (item) expiry = setTimeout(()=>emit(null),Date.parse(item.expiresAt)-Date.now());
      } catch { if (!disposed) emit(null); }
    }
    if (!disposed) timer = setTimeout(refresh,30000);
  }
  void refresh();
  return stop;
}

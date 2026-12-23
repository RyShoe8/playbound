// The demo is deliberately local. It has no event ID or tournament action client.
export const tournamentGuide = {
  title: "Who takes the title?",
  intro: "Pick a game, set a time and share one link. Run a head-to-head knockout or bring whole teams. PlayBound builds the bracket and advances the winners.",
  steps: [
    ["Get on the roster", "Register on the event page. For team play, form a full squad. Check in before the organizer seeds the bracket."],
    ["Meet your opponent", "Open your pairing and enter the match party when it’s ready. Your next opponent appears as results come in."],
    ["Settle the score", "Organizers record winners and scores. Players can flag a disputed result for review before the next match."],
  ],
  sizes: [1,2,3,4,5],
};

export function mountBracketDemo(host) {
  const add = (parent, tag, text, cls) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    node.textContent = text;
    parent.append(node);
    return node;
  };
  host.replaceChildren();
  const header = add(host,"div","","pb-demo-title");
  add(header,"h3","Sample bracket");
  const reset = add(header,"button","Reset");
  reset.type = "button";
  const grid = add(host,"div","","pb-demo-grid");
  const semis = add(grid,"div","","pb-semis");
  const final = add(grid,"div","","pb-final");
  const status = add(host,"p","");
  status.setAttribute("role","status");
  const winners = [null,null,null];
  const matches = [];
  // The same 1–4, 2–3 first round as the live four-entry bracket.
  const seeds = [[1,4],[2,3]];
  const names = ["Fox","Ghost","Dragon","Kraken"];
  const teams = ["Fox Club","Ghost Crew","Red Dragons","Krakens"];
  const avatarRoot = location.protocol==="file:" ? "https://playbound.club/avatars/" : "/avatars/";
  let size = 1;
  const label = seed => (size===1?names:teams)[seed-1];
  function paint() {
    matches.forEach((buttons,round) => buttons.forEach((button,slot) => {
      const seed = round===2 ? winners[slot] : seeds[round][slot];
      const won = !!seed && winners[round]===seed;
      button.disabled = round===2 && !(winners[0] && winners[1]);
      button.setAttribute("aria-pressed",String(won));
      const [image,name,check] = button.children;
      image.hidden = !seed;
      if(seed) image.src = avatarRoot + names[seed-1].toLowerCase() + ".svg";
      name.textContent = seed ? label(seed) : "Winner "+(slot+1);
      check.textContent = won ? "✓" : seed ? "#"+seed : "";
    }));
    reset.disabled = !winners[0] && !winners[1];
    status.textContent = winners[2] ? label(winners[2])+" won the tournament!" :
      winners[0] && winners[1] ? "Both finalists are in. Pick your champion." :
      winners[0] || winners[1] ? "Pick the other semifinal winner." :
      (size===1 ? "4 players" : "4 teams · "+size*4+" players")+" · Pick a winner in each semifinal.";
    host.classList.toggle("pb-crowned",!!winners[2]);
  }
  for (const [round,title] of ["Semifinal 1","Semifinal 2","Final"].entries()) {
    const group = add(round===2 ? final : semis,"div","","pb-demo-match");
    group.setAttribute("role","group");
    group.setAttribute("aria-label",title);
    add(group,"h4",title);
    matches.push([0,1].map(slot => {
      const button = add(group,"button","");
      button.type = "button";
      const image = add(button,"img","");
      image.alt = "";
      add(button,"span","");
      add(button,"b","").setAttribute("aria-hidden","true");
      button.onclick = () => {
        const seed = round===2 ? winners[slot] : seeds[round][slot];
        if (!seed || winners[round]===seed) return;
        winners[round] = seed;
        if (round!==2) winners[2]=null;
        paint();
      };
      return button;
    }));
  }
  reset.onclick = () => { winners.fill(null); paint(); matches[0][0].focus({preventScroll:true}); };
  paint();
  return next => {
    if (next===size) return;
    size=next;
    winners.fill(null);
    paint();
  };
}

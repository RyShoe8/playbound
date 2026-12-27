// The packaged launcher and web use the same page boundaries and controls.
const { connectCardRow } = await import("./library-owned/cardRow.mjs")
  .catch(() => import("../../platform/public/library-owned/cardRow.mjs"));

let rowId = 0;

export function addRowNavigation(track, heading, label) {
  track.id ||= "card-row-" + (++rowId);
  if (!track.hasAttribute("role")) track.setAttribute("role", "region");
  if (!track.hasAttribute("aria-label")) track.setAttribute("aria-label", label);
  const controls = document.createElement("div");
  controls.hidden = true;
  controls.className = "pb-row-nav";
  for (const action of ["Previous", "Next"]) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", action + " " + label);
    button.setAttribute("aria-controls", track.id);
    controls.append(button);
  }
  heading.append(controls);
  connectCardRow(track, controls);
}

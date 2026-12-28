import { cardInfo } from "./library-owned/cardInfo.mjs";

export function addCardInfo(card, item) {
  const info = cardInfo(item);
  if (!info) return;
  card.setAttribute("data-pb-info", info);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "pb-info-button";
  button.textContent = "i";
  button.setAttribute("aria-label", "More about " + item.title);
  button.setAttribute("aria-expanded", "false");
  card.appendChild(button);
}

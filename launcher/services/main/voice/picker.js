"use strict";
const el = (id) => document.getElementById(id);
const choose = window.voicePicker.choose;
el("cancel").onclick = () => window.close();
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") window.close();
});
window.voicePicker.init().then((model) => {
  if (model.sources) {
    el("title").textContent = "Choose what to share";
    el("hint").textContent = "Share a single window or an entire screen. Audio stays private.";
    model.sources.forEach(({ name, image }, index) => {
      const item = document.createElement("button"),
        img = document.createElement("img");
      img.src = image;
      img.alt = "";
      item.append(img, name);
      item.title = name;
      item.onclick = () => choose(index);
      el("options").append(item);
    });
    return;
  }
  el("title").textContent = "Press a button for " + model.title;
  el("hint").textContent =
    "Press a key, a side or middle mouse button, or an Xbox-compatible controller button. Esc cancels.";
  el("current").hidden = false;
  el("current").textContent = model.current
    ? "Current button  ·  " + model.current
    : "Listening for a button…";
  el("clear").hidden = !model.clearable;
  el("clear").onclick = () => choose(0);
  function capture(code) {
    if (!model.labels[code]) el("hint").textContent = "Try another button. This key is reserved.";
    else if (model.used.includes(code)) el("hint").textContent = "Already assigned. Try a different button.";
    else choose(code);
  }
  window.addEventListener("keydown", (e) => {
    if (e.repeat || e.key === "Escape") return;
    e.preventDefault();
    const modifiers = {
      ShiftLeft: 160,
      ShiftRight: 161,
      ControlLeft: 162,
      ControlRight: 163,
      AltLeft: 164,
      AltRight: 165,
    };
    capture(modifiers[e.code] || e.keyCode);
  });
  window.addEventListener("mousedown", (e) => {
    if (e.button === 0) return;
    e.preventDefault();
    capture([0, 4, 2, 5, 6][e.button]);
  });
  window.addEventListener("contextmenu", (e) => e.preventDefault());
});

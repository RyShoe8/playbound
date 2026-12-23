// The profile picture chooser, shared by the site and the launcher. Each shell
// passes its own save(); nothing here talks to the network. It opens as a dialog,
// or sits in the page when given an `into` element (the last step of signing up).
import { PROFILE_PICTURES } from "./profilePictures.mjs";

const MAX_BYTES = 4_000_000;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}
function button(label, className, action) {
  const node = element("button", className, label);
  node.type = "button";
  node.onclick = action;
  return node;
}

export function openPicturePicker({ username, current, base = "", save, into, suggest = null, closeLabel = "Cancel", onClose }) {
  const url = id => base + "/avatars/" + id + ".svg";
  const dialog = element(into ? "section" : "dialog", into ? "pp-dialog pp-inline" : "pp-dialog");
  dialog.setAttribute("aria-label", "Choose a profile picture");
  let change = null, fileUrl = null, busy = false, saved = false;

  // --- what you have picked
  const face = element("div", "pp-face");
  const title = element("strong", "pp-title");
  const crop = element("label", "pp-crop");
  const cropText = element("span");
  const slider = element("input");
  Object.assign(slider, { type: "range", min: 0, max: 100, value: 50 });
  crop.append(cropText, slider);
  crop.hidden = true;
  const picker = element("input");
  Object.assign(picker, { type: "file", accept: TYPES.join(","), hidden: true });
  const upload = button("Upload a photo", "pp-button", () => picker.click());
  const remove = button("Use my initial", "pp-button pp-plain", () => pick({ remove: true }));
  const hint = element("small", "", "JPEG, PNG or WebP up to 4 MB. Photos are checked automatically before they go public.");
  const side = element("div", "pp-side");
  const tools = element("div", "pp-tools");
  tools.append(title, upload, remove, crop, hint, picker);
  side.append(face, tools);

  // --- the crafted set
  const gallery = element("div", "pp-gallery");
  const filters = element("div", "pp-filters");
  const groups = ["All", ...new Set(PROFILE_PICTURES.map(p => p.group))];
  const tiles = PROFILE_PICTURES.map(picture => {
    const tile = button(null, "pp-tile", () => pick({ preset: picture.id }));
    tile.title = picture.name;
    tile.setAttribute("aria-label", picture.name);
    const img = element("img");
    img.alt = "";
    img.loading = "lazy";
    img.width = img.height = 72;
    img.src = url(picture.id);
    tile.append(img);
    gallery.append(tile);
    return { tile, picture };
  });
  function filter(group) {
    for (const chip of filters.children) chip.setAttribute("aria-pressed", String(chip.textContent === group));
    for (const { tile, picture } of tiles) tile.hidden = group !== "All" && picture.group !== group;
    gallery.scrollTop = 0;
  }
  for (const group of groups) filters.append(button(group, "pp-chip", () => filter(group)));

  const error = element("p", "pp-error");
  error.setAttribute("role", "alert");
  const apply = button("Save picture", "pp-button pp-primary", submit);
  const cancel = button(closeLabel, "pp-button", close);
  const footer = element("div", "pp-footer");
  footer.append(error, cancel, apply);
  dialog.append(element("h2", "", "Choose your picture"), side, filters, gallery, footer);

  function show(src, label) {
    face.replaceChildren(src ? "" : username.slice(0, 1).toUpperCase());
    title.textContent = label;
    if (!src) return;
    const img = element("img");
    img.alt = "Picture preview";
    img.src = src;
    face.replaceChildren(img);
    return img;
  }
  function pick(next) {
    if (busy) return;
    error.textContent = "";
    crop.hidden = true;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl = null;
    change = next;
    const preset = next?.preset ?? (next ? null : PROFILE_PICTURES.find(p => current === url(p.id))?.id);
    for (const { tile, picture } of tiles) tile.setAttribute("aria-pressed", String(picture.id === preset));
    remove.hidden = !current || Boolean(next?.remove);
    apply.disabled = !next || (next.preset && url(next.preset) === current);
    if (next?.file) {
      fileUrl = URL.createObjectURL(next.file);
      const img = show(fileUrl, "Your photo");
      img.onload = () => {
        const { naturalWidth: w, naturalHeight: h } = img;
        crop.hidden = w === h;
        cropText.textContent = h > w ? "Move crop up or down" : "Move crop left or right";
      };
      img.onerror = () => { pick(null); error.textContent = "Couldn’t open this picture. Choose another file."; };
    } else if (preset) show(url(preset), PROFILE_PICTURES.find(p => p.id === preset).name);
    else show(next?.remove ? null : current, next?.remove || !current ? "Your initial" : "Your current picture");
  }
  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file) return;
    if (file.size > MAX_BYTES || !TYPES.includes(file.type)) {
      error.textContent = "Choose a JPEG, PNG or WebP up to 4 MB.";
      return;
    }
    slider.value = 50;
    pick({ file, position: 50 });
  };
  slider.oninput = () => {
    if (!change?.file) return;
    change.position = Number(slider.value);
    const img = face.querySelector("img");
    if (img) img.style.objectPosition = `${slider.value}% ${slider.value}%`;
  };

  function lock(on) {
    busy = on;
    for (const control of dialog.querySelectorAll("button,input")) control.disabled = on;
    apply.textContent = !on ? "Save picture" : change?.file ? "Checking photo…" : "Saving…";
  }
  async function submit() {
    if (busy || !change) return;
    error.textContent = "";
    lock(true);
    let failure;
    try {
      failure = (await save(change))?.error;
    } catch {
      failure = "Couldn’t reach PlayBound. Try again.";
    }
    lock(false);
    if (failure) error.textContent = failure;
    else {
      saved = true;
      close();
    }
  }
  function closed() {
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    dialog.remove();
    onClose?.(saved);
  }
  function close() {
    if (into) closed();
    else dialog.close();
  }
  // Closing midway would hide whether the picture was saved.
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  dialog.onclose = closed;

  filter("All");
  pick(suggest ? { preset: suggest } : null);
  if (into) into.append(dialog);
  else {
    document.body.append(dialog);
    dialog.showModal();
  }
  return dialog;
}

/** Only headings and lists are structural. Leave URLs, punctuation and HTML as text. */
export function catalogStory(text, summaries = [], title = "") {
  const key = value => (value || "").trim().replace(/\s+/g, " ");
  const seen = new Set(summaries.map(key));
  const blocks = [];
  const heading = /^##\s+(.+)$/;
  const bullet = /^[-•]\s+(.+)$/;
  let paragraph = [];
  let pending;
  const add = block => {
    if (pending) blocks.push({ kind: "heading", text: pending });
    pending = undefined;
    blocks.push(block);
  };
  const flush = () => {
    const value = paragraph.join(" ").trim();
    paragraph = [];
    if (!value || seen.has(key(value)) || (title && key(value) === "About " + key(title))) return;
    seen.add(key(value));
    add({ kind: "paragraph", text: value });
  };

  for (const line of (text || "").split(/\r?\n/)) {
    const value = line.trim();
    const section = value.match(heading);
    const item = value.match(bullet);
    if (!value || section || item) flush();
    if (section) {
      pending = section[1].trim();
    } else if (item) {
      const previous = blocks.at(-1);
      if (pending || previous?.kind !== "list") add({ kind: "list", items: [] });
      const content = item[1].trim();
      const divider = content.indexOf(" — ");
      blocks.at(-1).items.push(divider > 0 && divider < 55
        ? { label: content.slice(0, divider), text: content.slice(divider + 3) }
        : { text: content });
    } else if (value) {
      paragraph.push(value);
    }
  }
  flush();
  // Keep at least one paragraph on screen. Never strand a heading above Read more.
  let split = 0;
  while (split < 2 && blocks[split]?.kind === "paragraph") split++;
  if (!split || blocks.length < 3) split = blocks.length;
  return { intro: blocks.slice(0, split), more: blocks.slice(split) };
}

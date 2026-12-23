/** Editorial fields can repeat the tagline or the change summary verbatim. */
export function OverviewDescription({ title, heading = `About ${title}`, text, summaries }: {
  title: string;
  heading?: string;
  text?: string;
  summaries: Array<string | null | undefined>;
}) {
  const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const seen = new Set(summaries.map(value => normalize(value || "")));
  const paragraphs = (text || "").split(/\r?\n\s*\r?\n/).filter(paragraph => {
    const key = normalize(paragraph);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!paragraphs.length) return null;
  return (
    <section className="game-panel">
      <h2>{heading}</h2>
      {paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
    </section>
  );
}

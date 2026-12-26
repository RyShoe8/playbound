/** Editorial fields can repeat the tagline or the change summary verbatim. */
export function OverviewDescription({ title, initiallyOpen = false, text, summaries }: {
  title: string;
  initiallyOpen?: boolean;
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
    <details className="pb-fold" open={initiallyOpen}>
      <summary>About {title}</summary>
      {paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
    </details>
  );
}

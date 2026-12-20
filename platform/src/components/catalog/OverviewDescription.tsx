/** Editorial fields can repeat the tagline or the change summary verbatim. */
export function OverviewDescription({ title, text, summaries }: {
  title: string;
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
    <section className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-bold">About {title}</h2>
      <div className="mt-3 space-y-4 leading-relaxed text-muted-foreground">
        {paragraphs.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
      </div>
    </section>
  );
}

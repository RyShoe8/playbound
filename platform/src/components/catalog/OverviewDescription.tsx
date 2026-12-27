import { catalogStory, type StoryBlock } from "../../../public/library-owned/catalogStory.mjs";

function Blocks({ blocks }: { blocks: StoryBlock[] }) {
  return blocks.map((block, i) => {
    if (block.kind === "heading") return <h3 key={i}>{block.text}</h3>;
    if (block.kind === "list") return (
      <ul key={i}>
        {block.items.map((item, j) => (
          <li key={j}>{item.label && <strong>{item.label} — </strong>}{item.text}</li>
        ))}
      </ul>
    );
    return <p key={i}>{block.text}</p>;
  });
}

export function OverviewDescription({ title, initiallyOpen = false, text, summaries }: {
  title: string;
  initiallyOpen?: boolean;
  text?: string;
  summaries: Array<string | null | undefined>;
}) {
  const { intro, more } = catalogStory(text, summaries, title);
  if (!intro.length) return null;
  return (
    <section className="game-panel catalog-story">
      <h2>About {title}</h2>
      <Blocks blocks={intro} />
      {more.length > 0 && (
        <details open={initiallyOpen}>
          <summary><span className="story-expand">Read more</span><span className="story-collapse">Show less</span></summary>
          <Blocks blocks={more} />
        </details>
      )}
    </section>
  );
}

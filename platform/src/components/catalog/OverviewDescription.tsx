import type { ReactNode } from "react";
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

export function OverviewDescription({ title, text, summaries, children }: {
  title: string;
  children?: ReactNode;
  text?: string;
  summaries: Array<string | null | undefined>;
}) {
  const blocks = catalogStory(text, summaries, title);
  if (!blocks.length) return children || null;
  return (
    <section className="game-panel catalog-story">
      <h2>About {title}</h2>
      <Blocks blocks={blocks} />
      {children}
    </section>
  );
}

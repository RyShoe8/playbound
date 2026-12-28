import "./guideEditor.css";
import Link from "next/link";
import { BookOpen, ChevronDown } from "@/components/icons";
import { MultiPassBadge } from "@/components/MultiPassBadge";
import { BlogMarkdown } from "@/components/BlogMarkdown";
import { GuideButton } from "./GuideButton";

type Guide = {
  _id: unknown;
  userId?: unknown;
  username: string;
  title: string;
  body: string;
  createdAt: string | Date;
  editedAt?: string | Date;
  editionSlug?: string;
  modSlug?: string;
};

export function GuideList({ items, account, gameSlug, editionSlug, modSlug, name }: {
  items: Guide[];
  account?: string;
  gameSlug?: string;
  editionSlug?: string;
  modSlug?: string;
  name?: string;
}) {
  const path = modSlug ? "/mods/" + modSlug : "/games/" + gameSlug + (editionSlug ? "/editions/" + editionSlug : "");
  const endpoint = "/api/" + (modSlug ? "mods/" + modSlug : "games/" + gameSlug) + "/guides";
  return <section className="pb-guides">
    <header>
      <div><h2>{name ? "Guides for " + name : "Guides"}</h2>
        <p>{items.length ? "Open a guide to read it here." : "Share a walkthrough, a setup tip or a strategy that worked for you."}</p>
      </div>
      {account ? <GuideButton {...{ endpoint, account, editionSlug }} /> :
        <Link className="game-tool" href={"/login?callbackUrl=" + encodeURIComponent(path + "?tab=guides")}>Sign in to write a guide</Link>}
    </header>
    {items.map(g => {
      const id = String(g._id);
      const date = new Date(g.editedAt || g.createdAt);
      return <details className="pb-guide" key={id} id={"guide-" + id}>
        <summary><BookOpen /><span>
          <strong>{g.title}</strong>
          <small>{g.username}<MultiPassBadge name={g.username}/> · {g.editedAt ? "Updated " : ""}
            {date.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"})}
            {" · " + Math.max(1, Math.ceil(g.body.trim().split(/\s+/).length / 220)) + " min read"}</small>
        </span><ChevronDown /></summary>
        <article>
          {account && String(g.userId) === account && <GuideButton account={account}
            endpoint={g.modSlug ? "/api/mods/" + g.modSlug + "/guides" : endpoint}
            editionSlug={g.editionSlug || undefined} initial={{id, title:g.title, body:g.body}} />}
          <BlogMarkdown className="pb-guide-prose" content={g.body} />
        </article>
      </details>;
    })}
  </section>;
}

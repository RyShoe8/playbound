import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { guideFonts } from "./fonts";
import { GuideIcon } from "./GuideIcon";
import { GuideLink } from "./GuideLink";
import "./guides.css";

/** Building blocks shared by every guide page: versus, collection and alternatives. */

export function Shot({ name, alt = "" }: { name: string; alt?: string }) {
  return <Image src={`/guides/img/${name}.webp`} alt={alt} fill sizes="(max-width: 700px) 100vw, 25vw" />;
}

export function GuidePage({
  className = "",
  look,
  nav,
  children,
}: {
  className?: string;
  look: "versus" | "couch" | "diablo";
  nav: [id: string, label: string][];
  children: ReactNode;
}) {
  return (
    <article className={`guide ${look} ${className} ${guideFonts}`}>
      {nav.length > 0 && <nav className="jump" aria-label="On this page">
        {nav.map(([id, label]) => (
          <a key={id} href={`#${id}`}>{label}</a>
        ))}
      </nav>}
      {children}
    </article>
  );
}

export function GuideCrumbs({ trail, className = "" }: { trail: { name: string; path: string }[]; className?: string }) {
  return (
    <nav className={`crumb ${className}`} aria-label="Breadcrumb">
      {trail.map((step, i) =>
        i === trail.length - 1 ? (
          <span key={step.path} aria-current="page">{step.name}</span>
        ) : (
          <Link key={step.path} href={step.path}>{step.name}</Link>
        )
      )}
    </nav>
  );
}

export type GuideQuestion = { q: string; a: string };

export function GuideFaq({ items }: { items: GuideQuestion[] }) {
  return (
    <section className="band faq" id="faq">
      <div className="wrap">
        <h2>Quick questions</h2>
        <div className="qs">
          {items.map((item, i) => (
            <details key={item.q} open={i === 0}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Where the facts came from, then where to go next. */
export function GuideFooter({
  sources,
  title,
  links,
  tiles,
}: {
  sources: string[];
  title: string;
  links: [href: string, label: string][];
  tiles: [href: string, image: string, label: string][];
}) {
  return (
    <section className="band proof" id="proof">
      <div className="wrap">
        <h2>How we know this</h2>
        <ul className="known">
          {sources.map((source) => (
            <li key={source}><GuideIcon name="check" />{source}</li>
          ))}
        </ul>
        <h2 className="onward">{title}</h2>
        <ul className="next">
          {links.map(([href, label]) => (
            <li key={href}><GuideLink href={href}>{label}</GuideLink></li>
          ))}
        </ul>
        <div className="links">
          {tiles.map(([href, image, label]) => (
            <GuideLink key={href} href={href}><Shot name={image} /><span>{label}</span></GuideLink>
          ))}
        </div>
      </div>
    </section>
  );
}

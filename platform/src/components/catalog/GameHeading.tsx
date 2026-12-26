import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/** Breadcrumb, title and tools above the section tabs on game and edition pages. */
export function GameHeading({ crumbs, title, children, artwork, meta }: {
  crumbs: Array<{ label: string; href: string }>;
  title: string;
  meta?: ReactNode;
  artwork?: string | null;
  children?: ReactNode;
}) {
  return (
    <header className="game-heading">
      {artwork && <span aria-hidden="true" className="desk-backdrop" style={{ backgroundImage: "url("+JSON.stringify(artwork)+")" }} />}
      <div>
        <p className="game-kicker desk-crumbs">
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.href}>
              {index > 0 && <span aria-hidden> / </span>}
              <Link href={crumb.href}>{crumb.label}</Link>
            </Fragment>
          ))}
        </p>
        <h1>{title}</h1>
        {meta && <div className="desk-meta">{meta}</div>}
      </div>
      <div className="game-actions">{children}</div>
    </header>
  );
}

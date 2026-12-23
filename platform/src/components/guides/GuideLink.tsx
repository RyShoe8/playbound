import Link from "next/link";
import type { AnchorHTMLAttributes } from "react";
import { withOutboundUtm } from "@/lib/utm";

/** Site links stay in the app. Store links open beside it with PlayBound's campaign tags. */
export function GuideLink({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  if (href.startsWith("/api/")) return <a href={href} {...rest}>{children}</a>;
  if (href.startsWith("/")) return <Link href={href} {...rest}>{children}</Link>;
  return (
    <a href={withOutboundUtm(href, { campaign: "guide" })} target="_blank" rel="noreferrer" {...rest}>
      {children}
    </a>
  );
}

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "@/components/icons";
import type { ReactNode } from "react";

type Story = {
  src: string;
  alt: string;
  label: string;
  caption: string;
  href?: string;
  screenshot?: boolean;
  dialog?: boolean;
};

export function StoryImage({ src, alt, label, caption, href, screenshot, dialog, eager }: Story & { eager?: boolean }) {
  const media = (
    <figure className="min-w-0">
      <div className="relative aspect-video overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-lg">
        <Image fill src={src} alt={alt} loading={eager ? "eager" : "lazy"}
          sizes={dialog ? "(min-width: 1024px) 92vw, 180vw" : "(min-width: 1024px) 46vw, 94vw"}
          className={dialog ? "scale-[1.88] object-contain" : screenshot ? "object-contain" : "object-cover motion-safe:transition-transform motion-safe:duration-500 group-hover:scale-[1.03]"} />
      </div>
      <figcaption className="mt-3 flex items-start gap-3 text-sm leading-relaxed text-muted-foreground">
        <span><strong className="mr-2 font-bold text-foreground">{label}</strong>{caption}</span>
        {href && <ArrowUpRight aria-hidden className="mt-1 size-4 shrink-0 text-primary" />}
      </figcaption>
    </figure>
  );
  return href ? <Link href={href} className="group block min-w-0 rounded-2xl focus-visible:outline-2 focus-visible:outline-primary">{media}</Link> : media;
}

export function FeatureStory({ children, ...story }: (Story | { media: ReactNode }) & { children: ReactNode }) {
  return (
    <header className="grid items-center gap-6 rounded-3xl border border-border bg-gradient-to-br from-primary/15 via-card to-card p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:gap-10 xl:p-10">
      <div className="min-w-0">{children}</div>
      {"media" in story ? story.media : <StoryImage {...story} eager />}
    </header>
  );
}

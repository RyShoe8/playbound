import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Activity, ArrowRight, CalendarDays, Gamepad2, MonitorPlay, Users } from "@/components/icons";
import { JsonLd, graph, breadcrumbSchema } from "@/components/JsonLd";
import { absoluteUrl } from "@/lib/site";
import styles from "./story.module.css";

const products = {
  launcher: { name: "Launcher", Icon: MonitorPlay },
  controls: { name: "Controls", Icon: Gamepad2 },
  connect: { name: "Connect", Icon: Users },
  events: { name: "Events", Icon: CalendarDays },
  pulse: { name: "Pulse", Icon: Activity },
};

export function Hero({ product, title, highlight, description, actions, children }: {
  product: keyof typeof products;
  title: string;
  highlight: string;
  description: string;
  actions: ReactNode;
  children?: ReactNode;
}) {
  const { name, Icon } = products[product];
  return <div className={styles.top} data-product={product}>
    {product !== "events" && <JsonLd data={graph(
      { "@type": "WebPage", name: "PlayBound " + name, url: absoluteUrl("/" + product), description },
      breadcrumbSchema([{ name: "Home", path: "/" }, { name, path: "/" + product }])
    )} />}
    <nav aria-label="PlayBound products" className={styles.tabs}>
      {Object.entries(products).map(([slug, item]) =>
        <Link key={slug} href={"/" + slug} aria-current={product === slug ? "page" : undefined}>
          <item.Icon size={20}/>{item.name}
        </Link>)}
    </nav>
    <header className={styles.hero}>
      <div className={styles.copy}>
        <p className={styles.brand}><Icon size={26}/>PlayBound {name}{product === "pulse" && <span>Preview</span>}</p>
        <h1>{title} <em>{highlight}</em></h1>
        <p className={styles.description}>{description}</p>
        <div className={styles.actions}>{actions}</div>
      </div>
      <div className={styles.visual}>{children}</div>
    </header>
  </div>;
}

export function Action({ href, children, secondary = false }: { href: string; children: ReactNode; secondary?: boolean }) {
  return <Link href={href} className={secondary ? styles.secondary : styles.primary}>{children}<ArrowRight size={18}/></Link>;
}

export function Chapter({ label, title, children, media, flip, id }: {
  label: string; title: string; children: ReactNode; media: ReactNode; flip?: boolean; id?: string;
}) {
  return <section className={styles.chapter} id={id} data-flip={flip}>
    <div className={styles.prose}>
      <p className={styles.kicker}>{label}</p>
      <h2>{title}</h2>
      {children}
    </div>
    <div className={styles.art}>{media}</div>
  </section>;
}

export function Shot({ src, alt }: { src: string; alt: string }) {
  return <Image className={styles.shot} src={src} width={1440} height={900} alt={alt}
    sizes="(max-width: 800px) 96vw, (max-width: 1450px) 50vw, 720px" />;
}

export function End({ title, children }: { title: string; children: ReactNode }) {
  return <section className={styles.end}><h2>{title}</h2><div className={styles.actions}>{children}</div></section>;
}

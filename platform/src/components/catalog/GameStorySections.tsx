import { Check, X, ChevronDown, BookOpen, Users, Gamepad2, Monitor, HardDrive, Folder } from "@/components/icons";
import type { GameFaq } from "@/lib/data/types";

export function PlayerFit({ id, bestFor, notFor }: {
  id?: string;
  bestFor?: string[] | null;
  notFor?: string[] | null;
}) {
  if (!bestFor?.length && !notFor?.length) return null;
  return (
    <section id={id} className="game-panel game-fit scroll-mt-24">
      <h2>Who it’s for</h2>
      <div className="fit-grid">
        {bestFor?.length ? <div className="fit-card great">
          <h3 className="fit-card-label"><Check /> Great if you want</h3>
          <ul>{bestFor.map(item => <li key={item}>{item}</li>)}</ul>
        </div> : null}
        {notFor?.length ? <div className="fit-card skip">
          <h3 className="fit-card-label"><X /> Look elsewhere if</h3>
          <ul>{notFor.map(item => <li key={item}>{item}</li>)}</ul>
        </div> : null}
      </div>
    </section>
  );
}

export function GameQuestions({ items }: { items?: GameFaq[] | null }) {
  if (!items?.length) return null;
  return (
    <section className="game-panel pb-questions">
      <h2>Frequently asked questions</h2>
      {items.map(({ q, a }, index) => (
        <details key={index}>
          <summary>{q}<ChevronDown /></summary>
          <p>{a}</p>
        </details>
      ))}
    </section>
  );
}

const detailIcons = {
  "About this release": BookOpen, Multiplayer: Users, Controller: Gamepad2,
  Platforms: Monitor, Storage: HardDrive, "Save files": Folder,
};
export function DetailRow({label, value, children}:{
  label:keyof typeof detailIcons; value?:string | number | null; children:React.ReactNode;
}){
  const Icon = detailIcons[label];
  return <details className="pb-fact">
    <summary><Icon/><span>{label}</span><em>{value}</em><ChevronDown/></summary>
    <div>{children}</div>
  </details>;
}

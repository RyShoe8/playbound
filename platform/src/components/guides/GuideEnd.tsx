import { GuideFooter } from "./parts";

export const features = {
  compare: ["/compare/mindustry-vs-factorio", "mind-hero", "Mindustry vs Factorio"],
  collections: ["/collections/best-couch-coop", "bomb-3", "Best couch co-op games"],
  alternatives: ["/alternatives/diablo", "poe2-2", "Games like Diablo"],
} satisfies Record<string, [string, string, string]>;

export function GuideEnd({ current }: { current: keyof typeof features }) {
  return (
    <GuideFooter
      sources={[
        "Game details, platforms and download sizes come from the PlayBound catalog. Updates can change the space you need.",
        "Prices reflect the offers we track. Check your store for regional pricing and any required base game.",
        "Player counts appear when our activity tracker has a recent reading.",
      ]}
      title="Find your next game"
      links={[
        [`/${current}`, `Browse all ${current === "compare" ? "comparisons" : current}`],
        ["/standards", "How we choose games"],
        ["/discover", "Explore the catalog"],
      ]}
      tiles={Object.values(features)}
    />
  );
}

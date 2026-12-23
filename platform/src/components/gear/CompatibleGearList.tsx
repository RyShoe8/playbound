import dbConnect from "@/lib/db";
import GearRecommendation from "@/lib/models/GearRecommendation";
import Gear from "@/lib/models/Gear";
import { GearCard } from "./GearCard";

export async function CompatibleGearList({ gameSlug, gameTitle }: { gameSlug: string; gameTitle: string }) {
  if (process.env.NODE_ENV === "development" && !process.env.MONGODB_URI) return null;
  await dbConnect();
  
  // Find all recommendations for this game
  const recommendations = await GearRecommendation.find({ gameSlug }).lean();
  
  if (!recommendations || recommendations.length === 0) {
    return null;
  }

  // Fetch the actual gear items
  const gearSlugs = recommendations.map((r) => r.gearSlug);
  const gearItems = await Gear.find({ slug: { $in: gearSlugs }, status: "published" }).lean();

  if (gearItems.length === 0) {
    return null;
  }

  // Map them together
  const list = gearItems.map((gear) => {
    const rec = recommendations.find((r) => r.gearSlug === gear.slug);
    return {
      gear,
      rank: rec?.rank,
      notes: rec?.notes,
    };
  });

  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">Recommended Gear for {gameTitle}</h2>
      <div className="grid gap-4">
        {list.map((item) => (
          <GearCard key={item.gear.slug} gear={item.gear} rank={item.rank} notes={item.notes} />
        ))}
      </div>
    </section>
  );
}

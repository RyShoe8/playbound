/** Private input only. Never persist free-text queries in the generated scorecard. */
import { readFileSync } from "node:fs";
import { discoveryReport } from "../src/lib/publicFacts/discovery";
import { SITE_URL } from "../src/lib/site";
import { z } from "zod";

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const [audit, metrics, search, catalog] = process.argv.slice(2);
try {
  const performance = read(metrics);
  if (search) {
    const response = z.object({ rows: z.array(z.object({ keys: z.tuple([z.string(),z.string()]),
      impressions: z.number(), clicks: z.number(), position: z.number() })) }).parse(read(search));
    performance.search = response.rows.map(({ keys: [page,query], ...values }) => ({page, query, ...values}));
  }
  if (catalog) {
    const data = z.object({ games: z.array(z.object({ reviewedGuides: z.array(z.object({ url: z.url() })) })) }).parse(read(catalog));
    performance.publishedGuides = data.games.flatMap(game => game.reviewedGuides.map(g => new URL(g.url).pathname));
  }
  console.log(JSON.stringify(discoveryReport(read(audit), performance, SITE_URL),null,2));
} catch {
  console.error("Check the inventory, period totals, Search Console page/query export and optional catalog JSON.");
  process.exitCode = 1;
}

import { expect, it } from "vitest";
import { verifiedVideos } from "./videoMetadata";
import dates from "./data/youtubePublished.json";

it("matches the same trailer across watch and embed URLs only on verified hosts", () => {
  const rows = verifiedVideos("OpenRA", [
    "https://www.youtube.com/watch?v=aDTUf3AOydM",
    "https://www.youtube-nocookie.com/embed/aDTUf3AOydM",
    "https://youtu.be/aDTUf3AOydM",
    "https://www.youtube.com.example.org/watch?v=oUAeCwJVlck",
    "https://example.org/video.mp4?t=1689447106",
  ]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({uploadDate:"2026-06-01T09:24:32-07:00",embedUrl:"https://www.youtube.com/embed/aDTUf3AOydM"});
});

it("uses dated source posts for direct video and requires complete metadata", () => {
  const urls = Object.keys(dates).map(id => "https://youtu.be/" + id);
  urls.push("https://www.openra.net/images/news/20260222-d2keffects.mp4");
  const rows = verifiedVideos("Game", urls);
  expect(rows).toHaveLength(urls.length);
  for (const row of rows) {
    expect(row.name).toBeTruthy();
    expect(row.thumbnailUrl).toMatch(/^https:/);
    expect(Date.parse(row.uploadDate)).toBeLessThanOrEqual(Date.now());
  }
  expect(rows.at(-1)?.uploadDate).toBe("2026-02-22");
});

import { afterEach, expect, it, vi } from "vitest";
import { fetchWebsiteMedia } from "./fetchGameMedia";

afterEach(() => vi.unstubAllGlobals());

const item = "https://steamcommunity.com/sharedfiles/filedetails/?id=123";
const cdn = "https://images.steamusercontent.com/ugc";

it("uses creator previews instead of Workshop badges, avatars or tiny duplicates", async () => {
  const page = vi.fn(async () => new Response(
    '<title>Community patch</title>' +
    '<meta property="og:image" content="' + cdn + '/1/cover/?imw=512&amp;ima=fit">' +
    '<img src="https://community.fastly.steamstatic.com/public/images/awards/heart.png">' +
    '<img src="' + cdn + '/2/map/?imw=116"><a href="/news/">News</a>' +
    "<script>var previews = [{ 'previewid' : '1', 'url': '" + cdn + "/1/cover/?imw=268' }," +
    "{ 'previewid' : '2', 'url': '" + cdn + "/2/map/?imw=5000' }]</script>"
  ));
  vi.stubGlobal("fetch", page);
  const cover = cdn + "/1/cover/?imw=512&ima=fit";
  expect(await fetchWebsiteMedia(item)).toMatchObject({ coverImage: cover, screenshots: [cover, cdn + "/2/map/?imw=5000"] });
  expect(page).toHaveBeenCalledTimes(1);
});

it("keeps a Workshop page empty when it only has Steam decorations", async () => {
  vi.stubGlobal("fetch", async () => new Response('<title>Patch</title><img src="/awards/heart.png">'));
  expect(await fetchWebsiteMedia(item)).toMatchObject({ coverImage: null, screenshots: [] });
});

it("imports one image per responsive gallery shot and keeps usable fallbacks", async () => {
  vi.stubGlobal("fetch", async () => new Response(
    '<title>Project</title><img src="/small.webp" srcset="/small.webp 960w, /large.webp 1600w">' +
    '<img src="/fleet.webp" srcset="/logo.svg 2x"><img src="/planet.jpg">'
  ));
  expect(await fetchWebsiteMedia("https://example.org/")).toMatchObject({
    screenshots: ["https://example.org/large.webp", "https://example.org/fleet.webp", "https://example.org/planet.jpg"],
  });
});

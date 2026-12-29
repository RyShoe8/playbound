import { isScreenshotCandidate } from "../mediaImageFilter";
import { eligibleShots } from "./selection";

// Use only project-owned files and GitHub attachment links from the README
// already fetched for the draft. Never crawl the links to identify a picture.
export function projectScreenshots(repo: string, branch: string, text: string | null) {
  if (!text || !/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]+$/.test(branch)) return [];
  const root = "https://raw.githubusercontent.com/" + repo + "/" + branch + "/";
  const shots: string[] = [];
  for (const match of text.slice(0, 20000).matchAll(/!\[([^\]]*)\]\(([^)\s]+)\)|<img\s[^>]*?src=["']([^"']+)["'][^>]*>/gi)) {
    const raw = match[2] || match[3];
    if (!raw || !/(?:screen[-_ ]?shot|gameplay|in[-_ ]?game|screens\/)/i.test(match[0])) continue;
    try {
      const u = new URL(raw, root);
      if (!(u.href.startsWith(root) || u.href.startsWith("https://github.com/user-attachments/assets/") ||
          u.origin === "https://user-images.githubusercontent.com")) continue;
      if (isScreenshotCandidate(u.href)) shots.push(u.href);
    } catch { /* Skip malformed Markdown. */ }
  }
  return eligibleShots({ title: repo, shots }).slice(0, 20);
}

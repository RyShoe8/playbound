import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { NewSiteShell } from "./NewSiteShell";
import { MobileNav } from "@/components/shell/MobileNav";

const location = vi.hoisted(() => ({ path: "/" }));
const session = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ useSession: session }));
vi.mock("next/navigation", () => ({
  usePathname: () => location.path, useRouter: () => ({}), useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/shell/NotificationBell", () => ({ NotificationBell: () => null }));
vi.mock("@/components/SignOutButton", () => ({ SignOutButton: () => null }));
vi.mock("@/components/MultiPassBadge", () => ({ MultiPassBadge: () => null }));
vi.mock("@/components/GameCompatibilityToggle", () => ({ GameCompatibilityToggle: () => null }));
vi.mock("@/components/DiscoveryModeToggle", () => ({ DiscoveryModeToggle: () => null }));

function render(status: string) {
  session.mockReturnValue({ status, data: status === "authenticated" ? { user: { id: "1", name: "Alex" } } : null });
  return renderToStaticMarkup(<><NewSiteShell /><MobileNav /></>);
}

it("collapses the nested Games links on game and edition pages", () => {
  try {
    location.path = "/discover";
    expect(render("authenticated")).toContain('href="/editions"');
    for (const path of ["/games/rimworld", "/games/rimworld/editions/rimworld-together"]) {
      location.path = path;
      const page = render("authenticated");
      expect(page).toContain('href="/discover"');
      expect(page).not.toContain('href="/editions"');
    }
  } finally { location.path = "/"; }
});

it("keeps navigation and search available without flashing guest links on first paint", () => {
  const pending = render("loading");
  expect(pending).toContain('role="search"');
  expect(pending.toLowerCase()).toContain('enterkeyhint="search"');
  expect(pending).not.toContain('href="/signup"');
  expect(pending).not.toContain('href="/login');
  expect(render("unauthenticated")).toContain('href="/signup"');
  const signedIn = render("authenticated");
  expect(signedIn).toContain('href="/profile"');
  expect(signedIn).not.toContain('href="/signup"');
});

it("offers the catalog preferences in the mobile menu", () => {
  const page = render("unauthenticated");
  const menu = page.slice(page.indexOf("new-mobile-menu-panel"), page.indexOf("</details>", page.indexOf("new-mobile-menu-panel")));
  expect(menu).toContain('aria-label="Catalog preferences"');
});

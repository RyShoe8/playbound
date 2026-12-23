import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { SiteChrome } from "@/components/SiteChrome";
import AdminLayout from "./layout";

const session = vi.hoisted(() => ({ role: "admin", path: "/admin" }));
vi.mock("next-auth/next", () => ({ getServerSession: async () => ({ user: { role: session.role } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("next/navigation", () => ({
  usePathname: () => session.path,
  redirect: (url: string) => { throw new Error("redirect " + url); },
}));
vi.mock("@/components/admin/AdminTimezone", () => ({ AdminTimezoneCookie: () => null }));
vi.mock("@/components/shell/AdminNav", () => ({ AdminNav: () => <nav>Admin navigation</nav> }));
vi.mock("@/components/new/NewSiteShell", () => ({ NewSiteShell: () => <nav>Site navigation</nav> }));

it.each(["/admin", "/admin/events", "/admin/games/abc/edit"])("uses only the admin navigation at %s", async path => {
  session.path = path;
  session.role = "admin";
  const view = await AdminLayout({ children: <h1>Dashboard</h1> });
  const html = renderToStaticMarkup(<><SiteChrome />{view}</>);
  expect(html).toContain("admin-workspace");
  expect(html).toContain("Admin navigation");
  expect(html).toContain("Dashboard");
  expect(html).not.toContain("Site navigation");
});

it("restores normal navigation outside the admin route", () => {
  session.path = "/administration-guide";
  expect(renderToStaticMarkup(<SiteChrome />)).toContain("Site navigation");
});

it("keeps the read-only warning and rejects non-admin users", async () => {
  session.role = "admin_viewer";
  expect(renderToStaticMarkup(await AdminLayout({ children: null }))).toContain("Read-only access");
  session.role = "user";
  await expect(AdminLayout({ children: null })).rejects.toThrow("redirect /");
});

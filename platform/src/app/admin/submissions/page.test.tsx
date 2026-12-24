import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AdminSubmissionsPage from "./page";

const { find } = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next-auth/next", () => ({ getServerSession: async () => ({ user: { role: "admin" } }) }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/adminAccess", () => ({ canViewAdmin: () => true, canWriteAdmin: () => false }));
vi.mock("@/lib/models/CatalogGame", () => ({default:{}}));
vi.mock("@/components/submissions/SubmittedDetails", () => ({ SubmittedDetails: () => null }));
vi.mock("@/lib/db", () => ({ default: async () => {} }));
vi.mock("@/lib/models/GameSubmission", () => ({ default: { find } }));
vi.mock("@/components/SubmissionActions", () => ({ SubmissionActions: () => null }));
vi.mock("@/components/LocalTime", () => ({ LocalTime: () => null }));

async function renderQueue(view?: string) {
  const rows = [...Array.from({ length: 101 }, (_, i) => i % 2 ? "approved" : "rejected"), "pending"]
    .map((status, i) => ({ _id: i, title: `Request ${i}`, status, createdAt: new Date(0) }));
  find.mockImplementationOnce(({ status }) => ({
    sort: () => {
      const matches = rows.filter(row => typeof status === "string"
        ? row.status === status : status.$in.includes(row.status));
      return {
        lean: async () => matches,
        limit: (n: number) => ({ lean: async () => matches.slice(0, n) }),
      };
    },
  }));
  return renderToStaticMarkup(await AdminSubmissionsPage({ searchParams: Promise.resolve({ view }) }));
}

describe("catalog review queue", () => {
  it("filters before limiting so recent decisions cannot bury pending work", async () => {
    const html = await renderQueue();
    expect(html).toContain("1 pending");
    expect(html).toContain("Request 101");
    expect(html).not.toContain("Request 0<");
    expect(html).not.toContain("Request 1<");
  });

  it("only shows approved and rejected submissions in history", async () => {
    const html = await renderQueue("history");
    expect(html).toContain("approved");
    expect(html).toContain("rejected");
    expect(html).not.toContain("Request 101");
    expect(html.match(/<article/g)).toHaveLength(100);
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), subscription: vi.fn(), access: vi.fn() }));
vi.mock("next-auth/next", () => ({ getServerSession: mocks.session }));
vi.mock("@/lib/auth", () => ({ authOptions: {} }));
vi.mock("@/lib/dedicatedHosting/servers", () => ({ currentSubscription: mocks.subscription }));
vi.mock("@/lib/dedicatedHosting/entitlement", () => ({ RUNNABLE_STATUSES: ["active", "past_due"] }));
vi.mock("@/components/hosting/HostingDashboard", () => ({ HostingDashboard: () => "[dashboard]" }));
vi.mock("@/lib/selfHosted/billing", () => ({ machineAccess: mocks.access }));
vi.mock("@/components/hosting/SoftwareBilling", () => ({ SoftwareBilling: () => "[billing]" }));
vi.mock("@/components/hosting/ConnectedMachines", () => ({ ConnectedMachines: () => "[machines]" }));
vi.mock("@/components/hosting/OrbitRecovery", () => ({ OrbitRecovery: () => "[recovery]" }));
vi.mock("@/lib/dedicatedHosting/plannerData",()=>({plannerData:async()=>({plans:[],games:[],online:true})}));
vi.mock("../page", () => ({ default: () => "[plans]" }));
import HostingServersPage from "./page";
const render = async () => renderToStaticMarkup(await HostingServersPage());
beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ machinePilot: false, softwareBilling: false });
});
it("shows hosting plans signed out without querying a subscription", async () => {
  mocks.session.mockResolvedValue(null);
  expect(await render()).toBe("[plans]");
  expect(mocks.subscription).not.toHaveBeenCalled();
  expect(mocks.access).not.toHaveBeenCalled();
});
it.each([null, { status: "expired" }, { status: "canceled" }])("shows plans without an active subscription: %j", async (subscription) => {
  mocks.session.mockResolvedValue({ user: { id: "test" } });
  mocks.subscription.mockResolvedValue(subscription);
  expect(await render()).toBe("[plans]");
});
it.each(["active", "past_due"])("keeps the dashboard available to %s subscribers", async (status) => {
  mocks.session.mockResolvedValue({ user: { id: "test" } });
  mocks.subscription.mockResolvedValue({ status });
  const html = await render();
  expect(html).toContain("[dashboard]");
  expect(html).not.toContain("[plans]");
});
it("shows connected machines above the plans for machine license holders without a rental", async () => {
  mocks.session.mockResolvedValue({ user: { id: "test" } });
  mocks.subscription.mockResolvedValue(null);
  mocks.access.mockResolvedValue({ machinePilot: true, softwareBilling: true });
  expect(await render()).toBe("[billing][machines][recovery][plans]");
});

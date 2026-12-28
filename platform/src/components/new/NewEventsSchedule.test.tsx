import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { SerializedEvent } from "@/lib/events/serialize";
import { isTrial, previewCards } from "../../../public/library-owned/campaignSamples.mjs";
import { NewEventsSchedule } from "./NewEventsSchedule";

const query = vi.hoisted(() => new URLSearchParams());
vi.mock("next/navigation", () => ({ useSearchParams: () => query, useRouter: () => ({}) }));

const events = ["campaign", "tournament", "party"].map(eventType => ({
  eventType, id: eventType, title: "Fixture " + eventType,
  startsAt: "2030-01-01T20:00:00Z", endsAt: "2030-01-01T21:00:00Z",
})) as SerializedEvent[];

it.each(["all", "campaign", "tournament", "unknown"])("filters the entire schedule for %s", filter => {
  query.set("filter", filter);
  const html = renderToStaticMarkup(<NewEventsSchedule events={events} titles={{}}/>);
  expect(html.includes("Fixture tournament")).toBe(filter !== "campaign");
  expect(html.includes("Fixture campaign")).toBe(filter !== "tournament");
  expect(html.includes("View campaign")).toBe(filter === "campaign");
  expect(html.includes("See the missions")).toBe(filter !== "tournament");
  expect(html).not.toMatch(/data-sample|Watch sample recap|<video/);
  expect(html.includes("Tournament guide")).toBe(filter === "tournament");
  expect(html.includes("#tournament-schedule")).toBe(filter === "tournament");
  expect(html).not.toContain("Fixture party");
  expect(html).not.toContain("across five maps");
  expect(html.includes("Search campaigns")).toBe(filter === "campaign");
  const publicCount = previewCards.filter(card => !isTrial(card)).length;
  expect(html.includes("See all " + publicCount + " campaigns")).toBe(filter !== "campaign" && filter !== "tournament");
  for (const card of previewCards.filter(isTrial)) {
    expect(html).not.toContain(`data-operation="${card.key}"`);
    expect(html).not.toContain("/events/campaigns/" + card.key);
  }
});

it("distinguishes an empty bracket list from available campaign previews", () => {
  query.set("filter", "tournament");
  const empty = () => renderToStaticMarkup(<NewEventsSchedule events={[]} titles={{}}/>);
  expect(empty()).toContain("No tournaments scheduled yet");
  expect(empty()).toContain("Single elimination");
  expect(empty()).toContain("/events/create?teamSize=1");
  expect(empty()).not.toContain("#tournament-schedule");
  query.set("filter", "campaign");
  expect(empty()).not.toContain("No events scheduled");
  expect(empty()).toContain("3 missions");
  expect(empty()).toContain("5 missions");
  expect(empty()).toContain("saves your progress automatically after each finished mission");
});

it("opens a shared link with its filters applied", () => {
  query.set("filter", "campaign");
  query.set("game", "Freedoom");
  const html = renderToStaticMarkup(<NewEventsSchedule events={[]} titles={{}}/>);
  query.delete("game");
  expect(html.match(/data-operation="/g)).toHaveLength(2);
  expect(html).toContain("Clear filters");
  expect(html).not.toContain("data-spotlight");
});

it("offers inline creation with game options and keeps guest sign-in on the full page", () => {
  query.delete("filter");
  const guest = renderToStaticMarkup(<NewEventsSchedule events={[]} titles={{}}/>);
  expect(guest).toContain('href="/events/create"');
  expect(guest).not.toContain('aria-controls="event-editor"');
  const signedIn = renderToStaticMarkup(<NewEventsSchedule events={[]} titles={{}} gameOptions={[]}/>);
  expect(signedIn).toContain('href="/multiplayer?section=schedule"');
  expect(signedIn).toContain('aria-controls="event-editor"');
  expect(signedIn).toContain('id="event-editor" hidden=""');
  expect(signedIn).not.toContain("Create a community event");
});

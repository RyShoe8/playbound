import { describe, expect, it } from "vitest";
import { serializeEvent } from "./serialize";

const baseEvent = {
  _id: "event-1",
  title: "Luanti Game Night",
  description: "",
  startsAt: "2026-09-04T00:00:00.000Z",
};

describe("serializeEvent", () => {
  it("makes site-relative event covers absolute for launcher clients", () => {
    const event = serializeEvent({
      ...baseEvent,
      coverImage: "/games/luanti/cover.webp",
    });

    expect(event.coverImage).toMatch(/^https?:\/\//);
    expect(event.coverImage?.endsWith("/games/luanti/cover.webp")).toBe(true);
  });

  it("preserves absolute event covers", () => {
    const coverImage = "https://blob.example/events/luanti.webp";
    expect(serializeEvent({ ...baseEvent, coverImage }).coverImage).toBe(coverImage);
  });
});

it("leaves a saved campaign open until the last result arrives", () => {
  const campaign={...baseEvent,startsAt:"2020-01-01T00:00:00Z",eventType:"campaign",managedCampaign:true};
  expect(serializeEvent({...campaign,status:"live"})).toMatchObject({status:"live",endsAt:null});
  expect(serializeEvent({...campaign,status:"published"}).status).toBe("published");
  expect(serializeEvent({...campaign,status:"completed",endsAt:"2020-05-01T12:34:56Z"}))
    .toMatchObject({status:"completed",endsAt:"2020-05-01T12:34:56.000Z"});
});

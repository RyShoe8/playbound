import { describe, expect, it } from "vitest";
import { containsMediaSignal, iceServersIncludeTurn } from "./rtcSignal";

it("keeps phone input and ICE, rejects media from old stream viewers", () => {
  const input = "v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n";
  expect(containsMediaSignal({kind:"offer",sdp:{sdp:input}})).toBe(false);
  expect(containsMediaSignal({kind:"ice",candidate:"example"})).toBe(false);
  expect(containsMediaSignal({sdp:input+"m=audio 9 UDP/TLS/RTP/SAVPF 111"})).toBe(true);
  expect(containsMediaSignal({kind:"answer",sdp:{sdp:input+"m=video 9 UDP/TLS/RTP/SAVPF 96"}})).toBe(true);
});

describe("iceServersIncludeTurn", () => {
  it("detects turn entries", () => {
    expect(
      iceServersIncludeTurn([
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "turn:203.0.113.10:3478", username: "u", credential: "c" },
      ])
    ).toBe(true);
  });

  it("is false for stun-only", () => {
    expect(iceServersIncludeTurn([{ urls: "stun:stun.l.google.com:19302" }])).toBe(false);
  });
});

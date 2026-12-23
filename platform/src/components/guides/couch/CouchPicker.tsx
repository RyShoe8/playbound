"use client";

/* eslint-disable @next/next/no-img-element -- small decorative SVG faces */
import Image from "next/image";
import { useState, type ReactNode } from "react";
import { GuideIcon } from "../GuideIcon";
import { GuideMedia } from "../GuideMedia";
import { COUCH_GAMES, type CouchGame, type CouchKey } from "./couchGames";

const FACES = ["fox", "frog", "robot", "cat", "penguin", "bear", "ghost", "wizard"];
const COLORS = ["#ff6d84", "#ffcf55", "#46f4da", "#b39aff", "#ff8243", "#5df0bd", "#7352df", "#64a9ff"];
const DEVICES = ["controllers", "smartphone", "keyboard"] as const;
type Device = (typeof DEVICES)[number];
const DEVICE_NAMES: Record<Device, string> = { controllers: "controller", smartphone: "phone", keyboard: "keyboard" };
const COUNTS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const count = (n: number, thing: string) => `${COUNTS[n]} ${thing}${n === 1 ? "" : "s"}`;

type Mode = "together" | "against" | "either";
const MODES: [Mode, string][] = [["together", "Work together"], ["against", "Compete"], ["either", "Either"]];
const BUDGETS: [cents: number, label: string][] = [[0, "Nothing"], [1000, "Up to $10"], [1500, "Up to $15"]];
const KEYS = Object.keys(COUCH_GAMES) as CouchKey[];

function seatsFor(game: CouchGame, mode: Mode) {
  if (mode === "either") return Math.max(game.together ?? 0, game.against ?? 0);
  return game[mode] ?? 0;
}

/** The living room: fill the sofa, hand out controllers, and the TV shows what fits. */
export function CouchPicker({
  prices,
  heading,
}: {
  prices: Record<CouchKey, { cents: number; label: string }>;
  heading: ReactNode;
}) {
  const [players, setPlayers] = useState(4);
  const [mode, setMode] = useState<Mode>("together");
  const [budget, setBudget] = useState(0);
  const [chosen, setChosen] = useState<CouchKey | null>(null);
  const [devices, setDevices] = useState<Device[]>([
    "controllers", "controllers", "smartphone", "keyboard", "controllers", "smartphone", "smartphone", "controllers",
  ]);

  const games: Record<CouchKey, CouchGame> = COUCH_GAMES;
  const fits = KEYS.filter((key) => seatsFor(games[key], mode) >= players && prices[key].cents <= budget).sort(
    (a, b) => seatsFor(games[a], mode) - seatsFor(games[b], mode)
  );
  const showing = chosen && fits.includes(chosen) ? chosen : (fits[0] ?? "bombsquad");
  const onTv = games[showing];
  const inUse = devices.slice(0, players);
  const held = (device: Device) => inUse.filter((d) => d === device).length;

  let advice: string;
  if (!fits.length) {
    advice =
      mode === "together"
        ? "Real co-op for this many is rare. Try competing, or split into two teams."
        : "Raise the budget or try the other mode.";
  } else if (held("keyboard") > 1) {
    advice = `You have ${count(held("keyboard"), "keyboard")} on the sofa. Most games only take one, so hand someone a phone.`;
  } else if (held("smartphone") > 4) {
    advice = "PlayBound pairs up to four phones, so one of you needs a real controller.";
  } else {
    const parts = DEVICES.filter(held).map((device) => count(held(device), DEVICE_NAMES[device]));
    advice = `You have ${parts.join(", ").replace(/, ([^,]*)$/, " and $1")}. Everyone’s covered.`;
  }

  const seat = (n: number) => (
    <button
      key={n}
      type="button"
      className="seat"
      aria-label={`Player ${n + 1} has a ${DEVICE_NAMES[devices[n]]}. Swap it`}
      onClick={() =>
        setDevices(devices.map((d, i) => (i === n ? DEVICES[(DEVICES.indexOf(d) + 1) % DEVICES.length] : d)))
      }
    >
      <img className="hd" src={`/guides/faces/${FACES[n]}-cut.svg`} alt={FACES[n] + " player avatar"} />
      <i className="bd" style={{ background: COLORS[n] }} />
      <span className="dv"><GuideIcon name={devices[n]} /></span>
    </button>
  );
  const people = Array.from({ length: players }, (_, n) => n);
  const enoughTogether = mode !== "against" && (onTv.together ?? 0) >= players;

  return (
    <>
      <section className="room" id="couch">
        {heading}
        <svg className="plant" viewBox="0 0 120 300" aria-hidden="true">
          <g stroke="#101b32" strokeWidth="5" strokeLinejoin="round">
            <path d="M60 210Q8 170 14 92 62 120 60 210Z" fill="#3fb27a" />
            <path d="M60 210Q112 160 110 70 56 112 60 210Z" fill="#5fd694" />
            <path d="M60 210Q36 110 62 40 88 120 60 210Z" fill="#83efc3" />
            <path d="M26 204h68l-9 84H35Z" fill="#ff8243" />
            <path d="M22 200h76v18H22Z" fill="#ffb648" />
          </g>
        </svg>
        <svg className="lamp" viewBox="0 0 120 420" aria-hidden="true">
          <path d="M-60 420 34 92h52l94 328Z" fill="#ffe08a" opacity=".13" />
          <g stroke="#101b32" strokeWidth="5" strokeLinejoin="round">
            <path d="M56 90h8v292h-8Z" fill="#b6cbe5" />
            <path d="M30 382h60v16H30Z" fill="#8aa3c0" />
            <path d="M34 20h52l24 72H10Z" fill="#ffcf55" />
            <path d="M34 20h20L36 92H10Z" fill="#fff3cf" stroke="none" />
          </g>
        </svg>
        <div className="tv">
          <GuideMedia
            key={showing}
            images={onTv.images}
            alt={onTv.title}
            video={onTv.video}
            youtube={onTv.youtube}
            pixelated={onTv.pixelated}
            quiet
            priority
            sizes="600px"
          />
          <div className="cap" aria-live="polite">
            <b>{onTv.title}</b>
            <span>
              {onTv.style}, {prices[showing].label},{" "}
              {enoughTogether ? `up to ${onTv.together} together` : `up to ${onTv.against ?? onTv.together}`}
            </span>
          </div>
        </div>
        <div className="sofa">
          <i className="arm l" />
          <i className="arm r" />
          <div className="seats">{people.slice(0, 4).map(seat)}</div>
        </div>
        <div className="floor"><div className="seats">{people.slice(4).map(seat)}</div></div>
      </section>
      <section className="desk" aria-label="Choose your evening">
        <div className="wrap">
          <div className="g">
            <fieldset>
              <legend>Players</legend>
              <div className="seg">
                <button type="button" className="pm" aria-label="One fewer player" disabled={players < 2} onClick={() => setPlayers(players - 1)}>−</button>
                <output>{players}</output>
                <button type="button" className="pm" aria-label="One more player" disabled={players > 7} onClick={() => setPlayers(players + 1)}>+</button>
              </div>
            </fieldset>
            <fieldset>
              <legend>Tonight we want to</legend>
              <div className="seg">
                {MODES.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend>To spend</legend>
              <div className="seg">
                {BUDGETS.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={budget === value} onClick={() => setBudget(value)}>{label}</button>
                ))}
              </div>
            </fieldset>
          </div>
          <p className="ready" aria-live="polite">
            <b>{fits.length === 0 ? "Nothing fits that." : fits.length === 1 ? "One game fits." : `${fits.length} games fit.`}</b> {advice}
          </p>
          <div className="fits" role="group" aria-label="Games that fit">
            {fits.map((key) => (
              <button key={key} type="button" aria-pressed={key === showing} onClick={() => setChosen(key)}>
                <div className={`media ${games[key].pixelated ? "pix" : ""}`}>
                  <Image className="on" src={`/guides/img/${games[key].images[0]}.webp`} alt={games[key].title + " preview"} fill sizes="180px" />
                </div>
                <span>{games[key].title}<small>{prices[key].label}</small></span>
              </button>
            ))}
          </div>
          <p style={{ fontSize: "15px", marginTop: "6px" }}>
            Tap a player to swap their controller, phone or keyboard. Only the PC running the game needs a copy.
          </p>
        </div>
      </section>
    </>
  );
}

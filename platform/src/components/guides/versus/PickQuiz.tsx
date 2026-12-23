"use client";

import { useState } from "react";
import { GuideIcon } from "../GuideIcon";

/** Negative pulls the crate toward Mindustry, positive toward Factorio. */
type Answer = { text: string; pull: number; because: string };
const QUESTIONS: { ask: string; answers: [Answer, Answer] }[] = [
  {
    ask: "It’s 9 pm and you have an hour.",
    answers: [
      { text: "Finish a map before bed", pull: -1, because: "you want to finish something in one sitting" },
      { text: "Improve a thing I’ve been building for weeks", pull: 1, because: "you like coming back to one long project" },
    ],
  },
  {
    ask: "Something is attacking.",
    answers: [
      { text: "Good. That’s why I built this", pull: -1.4, because: "you want the building tested by a fight" },
      { text: "Can it wait? I was fixing a junction", pull: 1.4, because: "the machine interests you more than the enemy" },
    ],
  },
  {
    ask: "Your perfect Saturday is",
    answers: [
      { text: "Me against my friends", pull: -1, because: "you want to play against friends as well as with them" },
      { text: "All of us, one ridiculous factory", pull: 0.7, because: "you want one big shared project" },
    ],
  },
  {
    ask: "And the money?",
    answers: [
      { text: "Free, please", pull: -1.6, because: "free matters" },
      { text: "$35 is fine for a few hundred hours", pull: 1, because: "you’re happy to pay for depth" },
    ],
  },
];

export function PickQuiz() {
  const [picked, setPicked] = useState<Record<number, number>>({});
  const answers = Object.entries(picked).map(([q, a]) => QUESTIONS[+q].answers[a]);
  const total = answers.reduce((sum, answer) => sum + answer.pull, 0);
  const reasons = answers.filter((answer) => Math.sign(answer.pull) === Math.sign(total)).map((answer) => answer.because);
  const because = reasons.length > 1 ? `${reasons.slice(0, -1).join(", ")} and ${reasons.at(-1)}` : reasons[0];

  return (
    <>
      {QUESTIONS.map(({ ask, answers: options }, q) => (
        <div key={ask} className="q" role="group" aria-label={ask}>
          <p>{ask}</p>
          <div className="row">
            {options.map((option, a) => (
              <button
                key={option.text}
                type="button"
                className="btn"
                aria-pressed={picked[q] === a}
                onClick={() => setPicked({ ...picked, [q]: a })}
              >
                {option.text}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="scale">
        <span>Mindustry</span>
        <span>Factorio</span>
        <div className="track" />
        <div className="cr" style={{ left: `${50 + total * 9}%` }}><GuideIcon name="box" /></div>
      </div>
      <p id="out" aria-live="polite">
        {!answers.length ? (
          "Answer one and the crate starts moving."
        ) : Math.abs(total) < 0.45 ? (
          <>Dead level. Start with <b>Mindustry</b>, because it costs nothing to find out.</>
        ) : (
          <><b>{total < 0 ? "Mindustry" : "Factorio"}</b>{answers.length < QUESTIONS.length ? " so far" : ""}, because {because}.</>
        )}
      </p>
    </>
  );
}

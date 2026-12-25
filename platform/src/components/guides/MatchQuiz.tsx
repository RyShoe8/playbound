"use client";

import { useState } from "react";
import type { ComparisonRow } from "@/lib/data/comparisons";

type Side = "a" | "b";
export function MatchQuiz({
  questions,
  names,
  reasons,
}: {
  questions: ComparisonRow[];
  names: Record<Side, string>;
  reasons: Record<Side, string>;
}) {
  const [answers, setAnswers] = useState<Side[]>([]);
  const q = questions[answers.length];
  const score = answers.reduce((total, pick) => total + (pick === "a" ? 1 : -1), 0);
  const winner = score > 0 ? "a" : "b";
  if (!questions.length) return null;
  return (
    <section className="wrap band" id="quiz">
      <div className="decision" aria-live="polite">
        {q ? (
          <>
            <div className="kicker">
              Pick a side &nbsp; / &nbsp; {answers.length + 1} of {questions.length}
            </div>
            <h2>{q.aspect}</h2>
            {answers.length > 0 && <p>Which would you prefer?</p>}
            <div className="answers">
              {(["a", "b"] as const).map((side) => (
                <button key={side} type="button" onClick={() => setAnswers([...answers, side])}>
                  <span>{side.toUpperCase()}</span>
                  {q[side]}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="kicker">Your match</div>
            <h2>{score === 0 ? "A draw" : names[winner]}</h2>
            {score !== 0 && <p className="lead">{reasons[winner]}</p>}
            <p>
              You chose {answers.filter((x) => x === "a").length} answers for {names.a} and{" "}
              {answers.filter((x) => x === "b").length} for {names.b}.
            </p>
            <a className="btn go" href={score === 0 ? "#facts" : `#side-${winner}`}>
              {score === 0 ? "Compare both" : "See your pick"}
            </a>
          </>
        )}
      </div>
      <div className="row">
        {answers.length > 0 && (
          <button className="btn" onClick={() => setAnswers(answers.slice(0, -1))}>
            Back
          </button>
        )}
        {!q && (
          <button className="btn" onClick={() => setAnswers([])}>
            Try again
          </button>
        )}
      </div>
    </section>
  );
}

import { useId, useState } from "react";

/** A replacement becomes the saved goal only when the owner starts the next attempt. */
export function GoalChoices({ options, onRetry }: { options: string[]; onRetry: (goal?: string) => void }) {
  const group = useId();
  const [choice, setChoice] = useState<{ option: string } | "current" | "custom">("current");
  const [custom, setCustom] = useState("");
  const replacement = choice === "current" ? undefined : choice === "custom" ? custom.trim() : choice.option;

  return (
    <form className="goal-next" onSubmit={(e) => {
      e.preventDefault();
      if (replacement !== "") onRetry(replacement);
    }}>
      <fieldset>
        <legend className="work-caption">Which goal should Opal pursue next?</legend>
        <label><input type="radio" name={group} checked={choice === "current"} onChange={() => setChoice("current")} />Keep current goal</label>
        {options.map(option => (
          <label key={option}><input type="radio" name={group} checked={typeof choice === "object" && choice.option === option}
            onChange={() => setChoice({ option })} />{option}</label>
        ))}
        <div className="goal-custom">
          <input type="radio" name={group} aria-label="Write a new goal" checked={choice === "custom"} onChange={() => setChoice("custom")} />
          <input className="egg-input" aria-label="New goal" placeholder="Write a new goal…" value={custom}
            onFocus={() => setChoice("custom")} onChange={(e) => { setCustom(e.target.value); setChoice("custom"); }} />
        </div>
      </fieldset>
      <button type="submit" className="egg-button" data-tone="accent" disabled={replacement === ""}>
        {choice === "current" ? "Retry current goal" : "Replace goal and retry"}
      </button>
    </form>
  );
}

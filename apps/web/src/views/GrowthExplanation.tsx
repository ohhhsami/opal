import { growthWork, type GrowthPath } from "@egg/schema";

export function GrowthExplanation({ path, helper, owner }: { path: GrowthPath; helper: boolean; owner: string }) {
  const { task, benefit, check } = growthWork(path, helper ? "hatchling" : "module");
  return (
    <dl className="growth-explanation">
      {benefit && benefit !== path.title && <><dt>Why it helps</dt><dd>{benefit}</dd></>}
      <dt>What {owner} will do</dt><dd>{task}</dd>
      <dt>Maturity check</dt><dd>{check ?? "This earlier review did not record a maturity check for this idea."}</dd>
    </dl>
  );
}

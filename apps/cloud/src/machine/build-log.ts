/**
 * The few lines of a failed build's log that say why, for an error that has to stay short. apt's own reasons
 * come after its last "E:" line, indented, so those lines are kept whole; otherwise the last lines that read
 * as errors are.
 */
export function buildFailure(log: string): string {
  const lines = log.split("\n").map((l) => l.trim()).filter(Boolean);
  const lastE = lines.findLastIndex((l) => l.startsWith("E:"));
  const picked = lastE >= 0 && lastE < lines.length - 1 && /context:$/.test(lines[lastE]!)
    ? [lines[lastE - 1] ?? "", ...lines.slice(lastE + 1, lastE + 7)].filter(Boolean)
    : lines.filter((l) => /^(E:|npm error|dpkg: error)|error|cannot|failed|denied|not found|No such/i.test(l)).slice(-3);
  const why = picked.join(" | ") || log.slice(-200);
  return why.length > 420 ? `${why.slice(0, 417)}...` : why;
}

// Queue copy may predate the point format. Keep conditions, amounts and quoted text intact.
const sentences = new Intl.Segmenter("en", { granularity: "sentence" });
const number = /^\s*(\d+)[.)]\s+/;
const bullet = /^\s*[-*•]\s+/;

export function queuePoints(text: string): { ordered: boolean; start: number; points: string[] }[] {
  const lists: { ordered: boolean; start: number; points: string[] }[] = [];
  for (const line of text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    const step = number.exec(line);
    const ordered = !!step;
    let list = lists.at(-1);
    if (!list || list.ordered !== ordered) {
      list = { ordered, start: step ? Number(step[1]) : 1, points: [] };
      lists.push(list);
    }
    const words = line.replace(step ? number : bullet, "");
    for (const { segment } of sentences.segment(words)) {
      const point = segment.trim();
      if (point) list.points.push(point);
    }
  }
  return lists;
}

export function QueuePoints({ text, className = "" }: { text: string; className?: string }) {
  return <>{queuePoints(text).map(({ ordered, start, points }, i) => {
    const items = points.map((p, j) => <li key={j}>{p}</li>);
    return ordered ? <ol key={i} start={start} className={`egg-queue-points ${className}`}>{items}</ol>
      : <ul key={i} className={`egg-queue-points ${className}`}>{items}</ul>;
  })}</>;
}

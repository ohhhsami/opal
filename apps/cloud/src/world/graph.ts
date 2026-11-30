// Which topics stand together as one pillar (plan/35-world.md). Topics that are often on the same thing are joined;
// each joined group is a pillar, named after the topic the others lean on most.
export type Topic = { id: string; label: string; count: number };
export type TopicEdge = { low: string; high: string; weight: number };
export type Pillar = { id: string; title: string; coreSize: number; tagCount: number; edgeCount: number };
export type PillarTopic = { pillar: string; topic: string; rank: number; centrality: number; core: boolean };

export const GRAPH = { coreSize: 25, similarity: 0.18, minShared: 2, association: 1.05 } as const;

export function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/** Two topics are joined when they share enough things, overlap enough, and more than chance would give. */
function joined(edge: TopicEdge, byId: Map<string, Topic>, total: number): boolean {
  if (edge.weight <= 0) return false;
  const left = byId.get(edge.low)?.count ?? 0;
  const right = byId.get(edge.high)?.count ?? 0;
  if (left <= 0 || right <= 0 || total <= 0) return true;
  const shared = Math.min(edge.weight, left, right);
  const union = left + right - shared;
  const similarity = union > 0 ? shared / union : 0;
  const association = (shared * total) / (left * right);
  return shared >= GRAPH.minShared && similarity >= GRAPH.similarity && association > GRAPH.association;
}

/** Counts topics and how often each pair is on the same thing. */
export function topicsAndEdges(things: { topics: string[] }[]): { topics: Topic[]; edges: TopicEdge[] } {
  const counts = new Map<string, number>();
  const pairs = new Map<string, number>();
  for (const thing of things) {
    const own = [...new Set(thing.topics)].sort();
    for (const t of own) counts.set(t, (counts.get(t) ?? 0) + 1);
    for (let i = 0; i < own.length; i += 1) for (let j = i + 1; j < own.length; j += 1) pairs.set(`${own[i]}|${own[j]}`, (pairs.get(`${own[i]}|${own[j]}`) ?? 0) + 1);
  }
  const topics = [...counts].map(([id, count]) => ({ id, label: id, count })).sort((a, b) => a.id.localeCompare(b.id));
  const edges = [...pairs].map(([key, weight]) => { const [low, high] = key.split("|") as [string, string]; return { low, high, weight }; });
  return { topics, edges };
}

export function pillarsOf(topics: Topic[], edges: TopicEdge[]): { pillars: Pillar[]; pillarTopics: PillarTopic[] } {
  const byId = new Map(topics.map((t) => [t.id, t]));
  const total = Math.max(0, ...topics.map((t) => t.count), ...edges.map((e) => e.weight));
  const near = new Map<string, { to: string; weight: number }[]>(topics.map((t) => [t.id, []]));
  for (const edge of edges) {
    if (!byId.has(edge.low) || !byId.has(edge.high) || !joined(edge, byId, total)) continue;
    near.get(edge.low)!.push({ to: edge.high, weight: edge.weight });
    near.get(edge.high)!.push({ to: edge.low, weight: edge.weight });
  }
  const seen = new Set<string>();
  const pillars: Pillar[] = [];
  const pillarTopics: PillarTopic[] = [];
  for (const topic of topics) {
    if (seen.has(topic.id)) continue;
    const queue = [topic.id];
    const group: Topic[] = [];
    seen.add(topic.id);
    while (queue.length) {
      const at = queue.shift()!;
      group.push(byId.get(at)!);
      for (const n of near.get(at) ?? []) if (!seen.has(n.to)) { seen.add(n.to); queue.push(n.to); }
    }
    // The topic the others lean on most comes first: it names the pillar.
    const ranked = group.map((t) => ({ t, centrality: (near.get(t.id) ?? []).reduce((sum, n) => sum + n.weight, 0) }))
      .sort((a, b) => b.centrality - a.centrality || b.t.count - a.t.count || a.t.id.localeCompare(b.t.id));
    const id = `pl_${hash(group.map((t) => t.id).sort().join("|")).toString(36)}`;
    pillars.push({ id, title: ranked[0]!.t.label, coreSize: Math.min(GRAPH.coreSize, ranked.length), tagCount: group.length, edgeCount: group.reduce((sum, t) => sum + (near.get(t.id) ?? []).length, 0) / 2 });
    ranked.forEach((entry, index) => pillarTopics.push({ pillar: id, topic: entry.t.id, rank: index + 1, centrality: entry.centrality, core: index < GRAPH.coreSize }));
  }
  return { pillars, pillarTopics };
}

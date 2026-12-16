/** Home "Matches" list: drop only the exact pairs already shown as "Do next" rows. */
interface PairLike { a: { id: string }; b: { id: string } }
interface BriefLike { kind: string; id: string; otherId?: string }

const key = (x: string, y: string) => [x, y].sort().join('|')

export function excludeBriefPairs<M extends PairLike>(matches: M[], brief: BriefLike[]): M[] {
  const shown = new Set(
    brief.filter(b => (b.kind === 'match' || b.kind === 'haraj') && b.otherId).map(b => key(b.id, b.otherId!)),
  )
  return shown.size === 0 ? matches : matches.filter(m => !shown.has(key(m.a.id, m.b.id)))
}

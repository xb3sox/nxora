import { describe, expect, it } from 'vitest'
import { excludeBriefPairs } from '@/lib/brief-pairs'

const m = (a: string, b: string) => ({ a: { id: a }, b: { id: b } })

describe('excludeBriefPairs', () => {
  it('removes only the exact pair, in either order', () => {
    const list = [m('A', 'B'), m('B', 'A'), m('A', 'C'), m('D', 'A')]
    const out = excludeBriefPairs(list, [{ kind: 'match', id: 'A', otherId: 'B' }])
    expect(out).toEqual([m('A', 'C'), m('D', 'A')])
  })
  it('ignores deal/task items and keeps everything when nothing shown', () => {
    const list = [m('A', 'B')]
    expect(excludeBriefPairs(list, [{ kind: 'deal', id: 'A' }, { kind: 'task', id: 'B' }])).toEqual(list)
  })
})

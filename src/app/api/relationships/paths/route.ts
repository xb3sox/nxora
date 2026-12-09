import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, canSee, orgPartnerIds, handleError } from '@/lib/session'
import { scrubLinked, visibleRefs } from '@/lib/related'

/**
 * GET /api/relationships/paths?targetContactId=
 * Relationship path discovery: who can introduce us to the target?
 * BFS (depth ≤ 2) over relationship edges where BOTH endpoints are visible
 * to the requester — hidden contacts can never leak through paths.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const partners = await orgPartnerIds()
    const targetId = req.nextUrl.searchParams.get('targetContactId')
    if (!targetId) return NextResponse.json({ paths: [] })

    const target = await db.contact.findUnique({ where: { id: targetId } })
    if (!target || !canSee(target, user.id, partners)) {
      return NextResponse.json({ paths: [] })
    }

    const edges = await db.relationship.findMany({ orderBy: { strength: 'desc' } })
    if (edges.length === 0) return NextResponse.json({ paths: [] })

    const contactIds = [...new Set(edges.flatMap(e => [e.fromContactId, e.toContactId]))]
    const refs = await visibleRefs(user.id)
    const contacts = (await db.contact.findMany({
      where: { id: { in: contactIds }, OR: [{ ownerId: user.id }, { visibility: 'SHARED' }] },
      select: { id: true, name: true, nameAr: true, title: true, titleAr: true, companyId: true, company: { select: { id: true, name: true, nameAr: true } } },
    })).map(c => scrubLinked(c, refs))
    const known = new Set(contacts.map(c => c.id))
    const visibleEdges = edges.filter(e => known.has(e.fromContactId) && known.has(e.toContactId) && e.fromContactId !== e.toContactId)

    const byId = (id: string) => contacts.find(c => c.id === id)
    const paths: Array<{ via: (typeof contacts)[number]; via2?: (typeof contacts)[number]; hops: number; strength: number; note?: string }> = []

    // Depth 1: X ↔ target
    for (const e of visibleEdges) {
      if (e.fromContactId !== targetId && e.toContactId !== targetId) continue
      const otherId = e.fromContactId === targetId ? e.toContactId : e.fromContactId
      const via = byId(otherId)
      if (!via || via.id === targetId) continue
      paths.push({ via, hops: 1, strength: e.strength, note: e.note ?? undefined })
    }
    const depth1Ids = new Set(paths.map(p => p.via.id))

    // Depth 2: X ↔ M ↔ target (M not already a depth-1 node)
    for (const e of visibleEdges) {
      if (e.fromContactId !== targetId && e.toContactId !== targetId) continue
      const midId = e.fromContactId === targetId ? e.toContactId : e.fromContactId
      if (midId === targetId || depth1Ids.has(midId)) continue
      for (const e2 of visibleEdges) {
        if (e2.id === e.id) continue
        const nextId = e2.fromContactId === midId ? e2.toContactId : e2.toContactId === midId ? e2.fromContactId : null
        if (!nextId || nextId === targetId || nextId === midId || depth1Ids.has(nextId)) continue
        const mid = byId(midId)
        const via2 = byId(nextId)
        if (!mid || !via2) continue
        paths.push({
          via: mid,
          via2,
          hops: 2,
          strength: Math.min(e.strength, e2.strength),
          note: e.note ?? e2.note ?? undefined,
        })
      }
    }

    paths.sort((a, b) => a.hops - b.hops || b.strength - a.strength)
    const seen = new Set<string>()
    const unique = paths.filter(p => {
      const key = `${p.via.id}:${p.via2?.id ?? ''}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    return NextResponse.json({ paths: unique.slice(0, 10) })
  } catch (e) { return handleError(e, req) }
}

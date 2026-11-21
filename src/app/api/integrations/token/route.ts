import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { requireUser, handleError } from '@/lib/session'
import { audit } from '@/lib/audit'

/**
 * Personal ingestion token for the generic webhook channel.
 * GET  /api/integrations/token — lazily provision + return the token.
 * POST /api/integrations/token — rotate (old token stops working immediately).
 */
async function ensureToken(userId: string): Promise<string> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { webhookToken: true } })
  if (user?.webhookToken) return user.webhookToken
  const token = `nxt_${randomBytes(24).toString('hex')}`
  await db.user.update({ where: { id: userId }, data: { webhookToken: token } })
  await audit(userId, 'integrations.token.provisioned', 'User', userId)
  return token
}

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const token = await ensureToken(user.id)
    return NextResponse.json({ token })
  } catch (e) { return handleError(e, req) }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req)
    const token = `nxt_${randomBytes(24).toString('hex')}`
    await db.user.update({ where: { id: user.id }, data: { webhookToken: token } })
    await audit(user.id, 'integrations.token.rotated', 'User', user.id)
    return NextResponse.json({ token })
  } catch (e) { return handleError(e, req) }
}

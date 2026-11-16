import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { connectorJson } from '@/lib/connector-client'

/**
 * PATCH  /api/connections/[id] — trigger WhatsApp phone-number pairing.
 *        Body: { phone } → the connector service requests a pairing code and
 *        returns it; the user enters it on their phone (WhatsApp → Settings →
 *        Linked devices → Link with phone number instead of scanning the QR).
 * DELETE /api/connections/[id]?wipe=true — disconnect. With wipe=true the
 *        service also deletes the on-disk WhatsApp session files (next link
 *        requires a fresh QR scan). Without it, sessions are kept for relink.
 */
async function ownedConnection(userId: string, id: string) {
  const connection = await db.integrationConnection.findUnique({ where: { id } })
  if (!connection || connection.ownerId !== userId) throw new HttpError(404, 'Connection not found')
  return connection
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)
    if (connection.provider !== 'WHATSAPP') {
      throw new HttpError(400, 'Pairing codes apply to WhatsApp only')
    }

    const body = await req.json().catch(() => null)
    const phone = body?.phone?.replace(/[^\d]/g, '')
    if (!phone || phone.length < 8) throw new HttpError(400, 'A valid phone number is required')

    const res = await connectorJson<{ pairingCode: string }>(`/connect/whatsapp/pair`, {
      method: 'POST',
      body: JSON.stringify({ connectionId: connection.id, phone }),
    })
    await db.integrationConnection.update({
      where: { id: connection.id },
      data: { status: 'LINKING', phone },
    })
    return NextResponse.json({ pairingCode: res.pairingCode })
  } catch (e) { return handleError(e) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)
    const wipe = req.nextUrl.searchParams.get('wipe') === 'true'

    if (wipe) {
      await connectorJson(`/session/${connection.id}`, { method: 'DELETE' })
    } else {
      await connectorJson(`/disconnect/${connection.id}`, { method: 'POST' })
    }

    const updated = await db.integrationConnection.update({
      where: { id: connection.id },
      data: { status: 'DISCONNECTED', lastError: null },
    })
    await audit(user.id, 'connections.disconnect', 'IntegrationConnection', connection.id, {
      provider: connection.provider,
      wipe,
    })
    return NextResponse.json({ connection: updated })
  } catch (e) { return handleError(e) }
}

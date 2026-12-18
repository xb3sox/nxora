import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { audit } from '@/lib/audit'
import { publishRefresh } from '@/lib/events-bus'
import { connectorJson, connectorNotify } from '@/lib/connector-client'
import { z } from 'zod'
import { parseBody, requiredText } from '@/lib/body'

const PHONE_REQUIRED = 'A valid phone number is required'
const PairPhone = z.object({ phone: requiredText(PHONE_REQUIRED) })

/**
 * PATCH  /api/connections/[id] — trigger WhatsApp phone-number pairing.
 *        Body: { phone } → the connector service requests a pairing code and
 *        returns it; the user enters it on their phone (WhatsApp → Settings →
 *        Linked devices → Link with phone number instead of scanning the QR).
 * DELETE /api/connections/[id]?wipe=true — disconnect. With wipe=true the
 *        service also deletes the on-disk WhatsApp session files (next link
 *        requires a fresh QR scan). Without it, sessions are kept for relink.
 * DELETE /api/connections/[id]?remove=true — remove the channel record
 *        entirely (dead DISCONNECTED/ERROR rows only): watched sources and the
 *        integration row are deleted; captured inbox items keep their records.
 *        The service-side session wipe is best-effort so removal also works
 *        while the connector service is offline.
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

    const { phone: given } = await parseBody(req, PairPhone)
    const phone = given.replace(/[^\d]/g, '')
    if (phone.length < 8) throw new HttpError(400, PHONE_REQUIRED)

    const res = await connectorJson<{ pairingCode: string }>(`/connect/whatsapp/pair`, {
      method: 'POST',
      body: JSON.stringify({ connectionId: connection.id, phone }),
    })
    await db.integrationConnection.update({
      where: { id: connection.id },
      data: { status: 'LINKING', phone },
    })
    return NextResponse.json({ pairingCode: res.pairingCode })
  } catch (e) { return handleError(e, req) }
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)
    const wipe = req.nextUrl.searchParams.get('wipe') === 'true'
    const remove = req.nextUrl.searchParams.get('remove') === 'true'

    // Remove the channel record entirely — only dead rows qualify; live or
    // in-flight channels must be disconnected first.
    if (remove) {
      if (!['DISCONNECTED', 'ERROR'].includes(connection.status)) {
        throw new HttpError(400, 'Disconnect the channel before removing it')
      }
      // Best-effort service cleanup (stop any runtime, wipe session files) —
      // fire-and-forget so removal succeeds even with the service offline.
      connectorNotify(`/session/${connection.id}`, { method: 'DELETE' })
      await db.watchedSource.deleteMany({ where: { connectionId: connection.id } })
      await db.integrationConnection.delete({ where: { id: connection.id } })
      await audit(user.id, 'connections.remove', 'IntegrationConnection', connection.id, {
        provider: connection.provider,
        status: connection.status,
      })
      publishRefresh(user.id, ['connections'])
      return NextResponse.json({ ok: true })
    }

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
    publishRefresh(user.id, ['connections'])
    return NextResponse.json({ connection: updated })
  } catch (e) { return handleError(e, req) }
}

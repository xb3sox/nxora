import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { connectorJson } from '@/lib/connector-client'

/**
 * GET /api/connections/[id]/qr — live WhatsApp link state for the UI.
 * Proxies the connector service status (QR data URL, expiry, pairing code)
 * and mirrors any service-side status change back into the connection row.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await db.integrationConnection.findUnique({ where: { id } })
    if (!connection || connection.ownerId !== user.id) throw new HttpError(404, 'Connection not found')

    const status = await connectorJson<{
      status: string
      provider: string
      qrDataUrl?: string | null
      qrExpiresAt?: string | null
      pairingCode?: string | null
      phone?: string | null
      accountName?: string | null
      lastError?: string | null
    }>(`/status/${connection.id}`)

    // Defensive sync — the service is the source of truth for link state.
    if (status.status !== connection.status) {
      await db.integrationConnection.update({
        where: { id: connection.id },
        data: {
          status: status.status,
          ...(status.phone ? { phone: status.phone } : {}),
          ...(status.accountName ? { accountName: status.accountName } : {}),
          ...(status.lastError ? { lastError: status.lastError } : {}),
          ...(status.status === 'CONNECTED' ? { connectedAt: new Date() } : {}),
        },
      })
    }

    return NextResponse.json({
      status: status.status,
      qrDataUrl: status.qrDataUrl ?? null,
      qrExpiresAt: status.qrExpiresAt ?? null,
      pairingCode: status.pairingCode ?? null,
      phone: status.phone ?? connection.phone,
      accountName: status.accountName ?? connection.accountName,
      lastError: status.lastError ?? connection.lastError,
    })
  } catch (e) { return handleError(e, req) }
}

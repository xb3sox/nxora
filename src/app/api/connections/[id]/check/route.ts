import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requireUser, handleError, HttpError } from '@/lib/session'
import { connectorJson } from '@/lib/connector-client'
import { ZOMBIE_RELINK_ERROR } from '@/lib/connector-strings'

/**
 * GET /api/connections/[id]/check — the "Check connection" action for the UI.
 * One live call to the connector service /status/:id; answers with the runtime
 * state the toast needs: runtimePresent, socket status, watched count and
 * lastEventAt age.
 *
 * Also reconciles: a CONNECTED row whose runtime is gone (service restart) is
 * flipped to ERROR with the relink marker — the same rule GET /api/connections
 * applies on its 20s poll, applied here at click time.
 */
async function ownedConnection(userId: string, id: string) {
  const connection = await db.integrationConnection.findUnique({ where: { id } })
  if (!connection || connection.ownerId !== userId) throw new HttpError(404, 'Connection not found')
  return connection
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req)
    const { id } = await ctx.params
    const connection = await ownedConnection(user.id, id)

    const status = await connectorJson<{
      runtimePresent: boolean
      status: string
      provider: string | null
      phone: string | null
      accountName: string | null
      lastError: string | null
      watchedSources: number
      lastEventAt: string | null
    }>(`/status/${connection.id}`)

    if (!status.runtimePresent && connection.status === 'CONNECTED') {
      // Zombie row — the service restarted and lost this runtime.
      await db.integrationConnection.update({
        where: { id: connection.id },
        data: { status: 'ERROR', lastError: ZOMBIE_RELINK_ERROR },
      })
    } else if (status.runtimePresent && status.status !== connection.status) {
      // Defensive mirror — the service is the source of truth for link state
      // (same rule as the QR route).
      await db.integrationConnection.update({
        where: { id: connection.id },
        data: {
          status: status.status,
          ...(status.phone ? { phone: status.phone } : {}),
          ...(status.accountName ? { accountName: status.accountName } : {}),
          ...(status.lastError ? { lastError: status.lastError } : {}),
        },
      })
    }

    return NextResponse.json(status)
  } catch (e) { return handleError(e, req) }
}

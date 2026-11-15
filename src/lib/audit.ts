import { db } from '@/lib/db'

export async function audit(
  userId: string,
  action: string,
  entity: string,
  entityId?: string,
  meta: Record<string, unknown> = {}
) {
  try {
    await db.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId: entityId ?? null,
        meta: JSON.stringify(meta),
      },
    })
  } catch (e) {
    // Auditing must never break the primary operation.
    console.error('[nexora:audit]', e)
  }
}

/**
 * Shared connector-layer string constants — client-safe (no DB imports) so
 * the connections view and the API routes compare against the exact same
 * marker strings.
 */

/**
 * Stored in IntegrationConnection.lastError when a CONNECTED row loses its
 * live runtime (the connector service restarted and its in-memory sockets are
 * gone). The API stores this English marker verbatim; the connections view
 * maps it to a bilingual message via the i18n dict (errConnectorRestarted).
 */
export const ZOMBIE_RELINK_ERROR = "Connector restarted — relink required"

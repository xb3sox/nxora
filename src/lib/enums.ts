/**
 * Closed value sets the API accepts for the plain-string enum columns
 * (prisma/schema.prisma documents them in comments; SQLite has no enums).
 * Mirrors what the UI sends — see the CATEGORIES / STATUSES / PRIORITIES
 * constants in src/components/nexora/views/opportunities.tsx.
 */
export const VISIBILITIES = ['PRIVATE', 'SHARED'] as const
export const PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const
export const OPPORTUNITY_CATEGORIES = ['BUYER', 'SELLER', 'INVESTOR', 'PARTNERSHIP', 'INTERMEDIARY', 'OTHER'] as const
export const OPPORTUNITY_STATUSES = ['OPEN', 'MATCHED', 'NEGOTIATION', 'WON', 'LOST', 'ARCHIVED'] as const
export const TASK_STATUSES = ['OPEN', 'DONE'] as const
export const TASK_RELATED_TYPES = ['OPPORTUNITY', 'CONTACT', 'DEAL', 'INBOX'] as const
export const LANGUAGES = ['EN', 'AR'] as const
export const INTRODUCTION_STATUSES = ['REQUESTED', 'MADE', 'ACCEPTED', 'DECLINED'] as const
export const EVIDENCE_STATUSES = ['UNVERIFIED', 'VERIFIED', 'DISPUTED', 'OUTDATED'] as const
export const EVIDENCE_SUBJECT_TYPES = ['CONTACT', 'COMPANY', 'OPPORTUNITY', 'DEAL', 'INBOX'] as const

/**
 * "New request" sheet (D71) — pure helpers: what the one-form capture sends to
 * the EXISTING routes (POST /api/contacts, then POST /api/opportunities) and
 * which contacts it suggests while a name is typed. No network, no state.
 *
 * Money is not converted here: the budget goes out as the typed text and the
 * opportunities route turns it into integer minor units (R2), exactly as the
 * full opportunity form does.
 *
 * Visibility (D72): the request is SHARED — both partners see it and the Haraj
 * collector looks for it. A new person is still created PRIVATE, as before;
 * the contact rules are not touched here.
 */

export interface NewRequestForm {
  /** Id of the existing contact picked; '' when a new person is typed. */
  contactId: string
  name: string
  phone: string
  /** The few words that must appear in an ad. */
  want: string
  budget: string
  city: string
}

export const BLANK_REQUEST: NewRequestForm = { contactId: '', name: '', phone: '', want: '', budget: '', city: '' }

export type NewRequestError = 'want' | 'name' | 'budget'

export interface NewRequestPlan {
  /** Body for POST /api/contacts, or null when an existing contact was picked. */
  contact: { name: string; phone: string | null; city: string | null; visibility: 'PRIVATE' } | null
  /** Body for POST /api/opportunities, still without the contact id. */
  opportunity: {
    title: string
    category: 'BUYER'
    requirements: string
    budget: string | null
    currency: 'SAR'
    location: string | null
    /** SHARED (D72): both partners see the request and the Haraj collector looks for it. */
    visibility: 'SHARED'
  }
}

const oneLine = (s: string) => s.trim().replace(/\s+/g, ' ')

/** The first field that stops a save, or null when the form can be sent. */
export function newRequestError(form: NewRequestForm): NewRequestError | null {
  if (!oneLine(form.want)) return 'want'
  if (!form.contactId && !oneLine(form.name)) return 'name'
  const budget = form.budget.trim()
  if (budget && !(Number.isFinite(Number(budget)) && Number(budget) >= 0)) return 'budget'
  return null
}

/** The two request bodies of one save. Call only when `newRequestError` is null. */
export function planNewRequest(form: NewRequestForm): NewRequestPlan {
  const want = oneLine(form.want)
  const city = oneLine(form.city) || null
  return {
    contact: form.contactId ? null : { name: oneLine(form.name), phone: form.phone.trim() || null, city, visibility: 'PRIVATE' },
    opportunity: {
      title: want,
      category: 'BUYER',
      requirements: want,
      budget: form.budget.trim() || null,
      currency: 'SAR',
      location: city,
      visibility: 'SHARED',
    },
  }
}

export interface SuggestableContact { id: string; name: string; nameAr?: string | null; phone?: string | null }

const digits = (s: string) => s.replace(/\D/g, '')

/**
 * Existing contacts that fit what is typed in the name field: the text is in
 * the name (either language, case ignored) or — from three digits up — in the
 * phone. Names that start with the text come first. Empty text suggests nothing.
 */
export function suggestContacts<T extends SuggestableContact>(contacts: T[], typed: string, limit = 5): T[] {
  const q = oneLine(typed).toLowerCase()
  if (!q) return []
  const qDigits = digits(q)
  const names = (c: T) => [c.name, c.nameAr ?? ''].map(n => n.trim().toLowerCase())
  const hits = contacts.filter(c =>
    names(c).some(n => n.includes(q)) || (qDigits.length >= 3 && digits(c.phone ?? '').includes(qDigits)))
  const starts = (c: T) => (names(c).some(n => n.startsWith(q)) ? 0 : 1)
  return [...hits].sort((a, b) => starts(a) - starts(b)).slice(0, limit)
}

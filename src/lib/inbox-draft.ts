/**
 * Inbox structured-draft normalisation — shared by the Inbox view (client)
 * and the create-from-draft route (server). Pure, no I/O.
 *
 * Two draft shapes exist in the wild:
 *  - the extractor contract (src/lib/extract.ts): tasks are
 *    `{ title, priority }`, the opportunity carries `budget` + `currency`
 *    in MAJOR units;
 *  - the seeded demo drafts (prisma/seed.ts): tasks are plain strings and the
 *    opportunity carries `budgetSar` (major units, SAR).
 * Readers go through these helpers so neither shape renders blank.
 */
import { OPPORTUNITY_CATEGORIES } from "@/lib/enums";

export interface DraftOpportunity {
  title: string | null;
  category: string | null;
  /** MAJOR units (e.g. riyals). Converted to minor units at the API boundary (R2). */
  budget: number | null;
  currency: string | null;
  location: string | null;
  timeline: string | null;
  requirements: string | null;
  offer: string | null;
}

export interface DraftPerson {
  name: string | null;
  company: string | null;
  role: string | null;
}

export interface NormalizedDraft {
  summary: string | null;
  person: DraftPerson | null;
  opportunity: DraftOpportunity | null;
  /** Non-empty follow-up texts, in order. */
  tasks: string[];
}

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s : null;
}

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return null;
}

/** ISO-style currency code, upper-cased. The AI may write "sar" or "ريال";
 *  the opportunity validator accepts only ^[A-Z]{3}$, so anything else is
 *  dropped here and the create route falls back to its default. */
function currencyCode(v: unknown): string | null {
  const s = str(v)?.toUpperCase() ?? null;
  return s && /^[A-Z]{3}$/.test(s) ? s : null;
}

/** A category the API accepts (src/lib/enums.ts), upper-cased; otherwise null. */
function category(v: unknown): string | null {
  const s = str(v)?.toUpperCase() ?? null;
  return s && (OPPORTUNITY_CATEGORIES as readonly string[]).includes(s) ? s : null;
}

/** Follow-up texts from either shape: `"text"` or `{ title: "text" }`.
 *  Anything without usable text is dropped (never a blank bullet). */
export function draftTaskTitles(tasks: unknown): string[] {
  if (!Array.isArray(tasks)) return [];
  const out: string[] = [];
  for (const tk of tasks) {
    const text = typeof tk === "string" ? str(tk) : tk && typeof tk === "object" ? str((tk as { title?: unknown }).title) : null;
    if (text) out.push(text);
  }
  return out;
}

/** Opportunity block from either shape; null when nothing usable is present. */
export function normalizeDraftOpportunity(raw: unknown): DraftOpportunity | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const budget = num(o.budget);
  const budgetSar = num(o.budgetSar);
  const out: DraftOpportunity = {
    title: str(o.title),
    category: category(o.category),
    budget: budget ?? budgetSar,
    currency: currencyCode(o.currency) ?? (budget == null && budgetSar != null ? "SAR" : null),
    location: str(o.location),
    timeline: str(o.timeline),
    requirements: str(o.requirements),
    offer: str(o.offer),
  };
  return Object.values(out).some((v) => v != null) ? out : null;
}

/** Parse a stored draft (Evidence.content JSON). Null when it is not a JSON object. */
export function parseDraftJson(json: string | null | undefined): NormalizedDraft | null {
  if (!json) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const d = parsed as Record<string, unknown>;
  const p = d.person && typeof d.person === "object" ? (d.person as Record<string, unknown>) : null;
  const person = p ? { name: str(p.name), company: str(p.company), role: str(p.role) } : null;
  return {
    summary: str(d.summary),
    person: person && (person.name || person.company || person.role) ? person : null,
    opportunity: normalizeDraftOpportunity(d.opportunity),
    tasks: draftTaskTitles(d.tasks),
  };
}

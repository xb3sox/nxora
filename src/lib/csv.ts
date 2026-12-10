import type { Lang } from '@/lib/i18n'

/**
 * RFC-4180 CSV rendering for the list export routes (B2).
 *
 * One envelope for every export: UTF-8 with a BOM (Excel detects the encoding
 * and renders Arabic correctly), CRLF record separators (what the RFC and
 * Excel expect), and a dated attachment filename. Field escaping follows
 * RFC-4180 exactly: a field containing a comma, double quote, CR or LF is
 * wrapped in double quotes and every embedded quote is doubled.
 */

export type CsvCell = string | number | null | undefined
export type CsvRow = CsvCell[]

/** A text cell a spreadsheet would evaluate: starts with = + - @, tab or CR. */
const FORMULA_START = /^[=+\-@\t\r]/
/** A plain (possibly negative) decimal number is data, never a formula. */
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/

/**
 * Render one field: neutralise spreadsheet formulas (D59), then escape per
 * RFC-4180 (quote when needed, double embedded quotes). User text such as
 * `=HYPERLINK(...)` in a title would otherwise run when the export is opened
 * in Excel, LibreOffice or Google Sheets; a leading apostrophe makes the
 * application treat the cell as text.
 */
export function csvField(value: CsvCell): string {
  let s = value === null || value === undefined ? '' : String(value)
  if (s === '') return ''
  if (FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/** Rows to CSV text — header row included by the caller, CRLF between records. */
export function toCsv(rows: CsvRow[]): string {
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n')
}

/**
 * Money as a spreadsheet-friendly major-unit number: no thousands separators
 * (they would force quoting and fight locale parsing), exact two-digit
 * fraction only when halalas exist. Integer cents in, decimal-safe string out.
 */
export function csvMajor(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return ''
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2)
}

/** Dated export filename: nexora-<what>-YYYY-MM-DD.csv (UTC, stable in tests). */
export function csvFilename(what: string): string {
  return `nexora-${what}-${new Date().toISOString().slice(0, 10)}.csv`
}

/** CSV attachment response: BOM-prefixed UTF-8 body + dated filename header. */
export function csvResponse(filename: string, body: string): Response {
  return new Response(`\uFEFF${body}`, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}

/**
 * Bilingual status labels for exports — server-safe copy of the UI dictionary
 * (components/nexora/shared.tsx is a client component module, so the routes
 * carry the statuses they export). Unknown statuses pass through verbatim,
 * same contract as the StatusBadge fallback.
 */
const CSV_STATUS_LABELS: Record<string, { en: string; ar: string }> = {
  OPEN: { en: 'Open', ar: 'مفتوحة' },
  MATCHED: { en: 'Matched', ar: 'مُطابَقة' },
  NEGOTIATION: { en: 'Negotiating', ar: 'قيد التفاوض' },
  WON: { en: 'Won', ar: 'ناجحة' },
  LOST: { en: 'Lost', ar: 'خاسرة' },
  ARCHIVED: { en: 'Archived', ar: 'مؤرشفة' },
  ACTIVE: { en: 'Active', ar: 'نشطة' },
  SETTLED: { en: 'Settled', ar: 'مُسوّاة' },
}

/** Localized status cell (raw enum when unknown — never fabricated). */
export function csvStatusLabel(status: string | null | undefined, lang: Lang): string {
  if (!status) return ''
  return CSV_STATUS_LABELS[status]?.[lang] ?? status
}

/**
 * E2E — capture file storage (D42 int-file-storage).
 *
 * POST /api/inbox/document now persists the ORIGINAL binary of every upload
 * (PDF, DOCX and the plain-text formats alike — the original file is the
 * artifact, the extraction is derived) and GET /api/inbox/[id]/file serves it
 * back to the owning partner only. Inbox items are owner-private by design,
 * so every negative case is a plain 404 (existence hiding — never 403, never
 * a distinguishing body).
 *
 * DEPLOYMENT NOTE (for the lead): these tests exercise the new InboxItem
 * columns (fileName/fileMime/fileSizeBytes/storagePath). A dev server that
 * was started BEFORE `prisma db push` + `prisma generate` holds a STALE
 * Prisma client: uploads then succeed (storage is best-effort by design) but
 * the file columns stay null and these assertions fail. Restart the dev
 * server before running this suite — after the restart everything below is
 * expected to pass as written.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { BASE, BASEM, IBRAHEM, api, body, requireServer, signAs, unique } from "./helpers";

const SESSION_HEADER = "x-nexora-session";

interface InboxItemRecord {
  id: string;
  channel?: string;
  originalRef?: string | null;
  fileName?: string | null;
  fileMime?: string | null;
  fileSizeBytes?: number | null;
  /** Stripped from every client-facing response (server-internal pointer). */
  storagePath?: string | null;
  content?: string | null;
  [k: string]: unknown;
}

/** Local captures dir — only meaningful when the server runs on THIS host
 * (the documented e2e setup). Remote E2E_BASE targets skip disk assertions. */
const LOCAL_CAPTURES_DIR = path.resolve(__dirname, "..", "..", "upload", "captures");

const created: Array<{ id: string; owner: string }> = [];

/** Multipart document upload as the given partner (non-browser caller — no
 * Origin/Referer, so the CSRF origin-guard classifies it as an API client). */
async function uploadDocument(
  userId: string,
  fileName: string,
  data: Buffer | string,
  mime: string
): Promise<Response> {
  const token = await signAs(userId);
  const form = new FormData();
  // Copy into a plain Uint8Array so the Buffer<ArrayBufferLike> vs
  // BlobPart(ArrayBuffer) lib types line up (bytes are copied, not viewed).
  const part = typeof data === "string" ? data : new Uint8Array(data);
  form.append("file", new File([part], fileName, { type: mime }));
  return fetch(`${BASE}/api/inbox/document`, {
    method: "POST",
    headers: { [SESSION_HEADER]: token },
    body: form,
  });
}

/**
 * Minimal single-page PDF with one text run — byte-identical structure to the
 * fixture validated against pdf-parse v2 in the D42 standalone check, but
 * built programmatically so the xref offsets are always correct for the given
 * (space-padded, fixed-length) text token.
 */
function minimalPdf(textToken: string): Buffer {
  const padded = textToken.padEnd(40, " ").slice(0, 40);
  const objects: Array<string | null> = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    null, // stream object, computed below
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  const stream = `BT /F1 12 Tf 10 80 Td (${padded}) Tj ET\n`;
  objects[3] = `<</Length ${stream.length}>>stream\n${stream}endstream`;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj${obj}endobj\n`;
  });
  const xrefStart = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

beforeAll(async () => {
  await requireServer();
});

describe("capture file storage (D42 int-file-storage)", () => {
  it("stores a text upload's original bytes and serves them back to the owner with safe headers", async () => {
    const name = `${unique("capfile")}.txt`;
    const bytes = Buffer.from(`NEXORA e2e capture file probe ${unique("body")}\n`, "utf8");

    const upload = await uploadDocument(IBRAHEM, name, bytes, "text/plain");
    expect(upload.status).toBe(201);
    const up = await body<{ item: InboxItemRecord }>(upload);
    expect(up.item.channel).toBe("DOCUMENT");
    expect(up.item.fileName).toBe(name);
    expect(up.item.fileMime).toBe("text/plain");
    expect(up.item.fileSizeBytes).toBe(bytes.length);
    // The disk pointer is server-internal and must never reach the client.
    expect(up.item.storagePath).toBeUndefined();
    created.push({ id: up.item.id, owner: IBRAHEM });

    const res = await api(`/api/inbox/${up.item.id}/file`, { userId: IBRAHEM });
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(bytes)).toBe(true);
    expect(res.headers.get("content-type")).toBe("text/plain");
    // Next 16.4.x may compress route-handler bodies (content-length dropped in
    // favor of chunked/compressed transport) — byte equality above is the real
    // integrity guarantee; accept either an exact length or an encoded body.
    const len = res.headers.get("content-length");
    const encoded = res.headers.get("content-encoding") ?? res.headers.get("transfer-encoding");
    expect(len === String(bytes.length) || encoded !== null).toBe(true);
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition.startsWith("attachment;")).toBe(true);
    expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent(name)}`);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("cache-control")).toBe("private, no-store");

    // List responses keep the file metadata but never the storage pointer.
    const list = await api("/api/inbox?limit=100", { userId: IBRAHEM });
    expect(list.status).toBe(200);
    const page = await body<{ items: InboxItemRecord[] }>(list);
    for (const item of page.items) expect(item.storagePath).toBeUndefined();
    const mine = page.items.find((i) => i.id === up.item.id);
    expect(mine?.fileName).toBe(name);
  });

  it("stores a real PDF upload byte-for-byte and the text extraction still flows", async () => {
    const token = unique("pdftext");
    const pdf = minimalPdf(token);
    const name = `${unique("capfile")}.pdf`;

    const upload = await uploadDocument(IBRAHEM, name, pdf, "application/pdf");
    expect(upload.status).toBe(201);
    const up = await body<{ item: InboxItemRecord; chars?: number }>(upload);
    expect(up.item.fileName).toBe(name);
    expect(up.item.fileMime).toBe("application/pdf");
    expect(up.item.fileSizeBytes).toBe(pdf.length);
    // Extraction behavior is unchanged — the PDF text became the content.
    expect(up.item.content).toContain(token);
    created.push({ id: up.item.id, owner: IBRAHEM });

    // Binary fidelity: the served original is the EXACT uploaded PDF.
    const res = await api(`/api/inbox/${up.item.id}/file`, { userId: IBRAHEM });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(Buffer.from(await res.arrayBuffer()).equals(pdf)).toBe(true);
  });

  it("carries an Arabic original filename through RFC 5987 filename*", async () => {
    const name = `ملخص-اجتماع-${unique("ar")}.txt`;
    const bytes = Buffer.from("محتوى ملف للاختبار — اختبار التخزين", "utf8");
    const upload = await uploadDocument(IBRAHEM, name, bytes, "text/plain");
    expect(upload.status).toBe(201);
    const up = await body<{ item: InboxItemRecord }>(upload);
    expect(up.item.fileName).toBe(name);
    created.push({ id: up.item.id, owner: IBRAHEM });

    const res = await api(`/api/inbox/${up.item.id}/file`, { userId: IBRAHEM });
    expect(res.status).toBe(200);
    const disposition = res.headers.get("content-disposition") ?? "";
    expect(disposition.startsWith("attachment;")).toBe(true);
    expect(disposition).toContain(`filename*=UTF-8''${encodeURIComponent(name)}`);
    expect(disposition).toMatch(/filename="[^"]*"/); // ASCII fallback present
  });

  it("hides another partner's stored file behind a plain 404", async () => {
    const name = `${unique("capfile")}.txt`;
    const upload = await uploadDocument(IBRAHEM, name, Buffer.from("private probe"), "text/plain");
    expect(upload.status).toBe(201);
    const up = await body<{ item: InboxItemRecord }>(upload);
    created.push({ id: up.item.id, owner: IBRAHEM });

    const cross = await api(`/api/inbox/${up.item.id}/file`, { userId: BASEM });
    expect(cross.status).toBe(404);
    // No existence disclosure in the body either — same generic error as a
    // missing record.
    const err = await body<{ error?: string }>(cross);
    expect(err.error).toBe("Not found");
  });

  it("returns 404 for a non-existent item id", async () => {
    const res = await api(`/api/inbox/${unique("missing")}/file`, { userId: IBRAHEM });
    expect(res.status).toBe(404);
  });

  it("returns 404 for a capture that has no stored file (indistinguishable)", async () => {
    const res = await api("/api/inbox", {
      method: "POST",
      userId: IBRAHEM,
      body: {
        channel: "MANUAL",
        senderName: "E2E Capture Files Probe",
        content: "Manual capture without any stored file — the file route must 404.",
        originalRef: unique("nofile-ref"),
      },
    });
    expect(res.status).toBe(201);
    const data = await body<{ item: InboxItemRecord }>(res);
    expect(data.item.fileName).toBeNull();
    created.push({ id: data.item.id, owner: IBRAHEM });

    const file = await api(`/api/inbox/${data.item.id}/file`, { userId: IBRAHEM });
    expect(file.status).toBe(404);
  });

  it("does not re-store on an idempotent replay (dedupe hit returns the original)", async () => {
    const name = `${unique("capfile")}.txt`;
    const bytes = Buffer.from("idempotent storage probe — replay must not re-store", "utf8");
    const first = await uploadDocument(IBRAHEM, name, bytes, "text/plain");
    expect(first.status).toBe(201);
    const firstData = await body<{ item: InboxItemRecord }>(first);
    created.push({ id: firstData.item.id, owner: IBRAHEM });

    // Exact same name + size (the dedupe key) — a client retry.
    const replay = await uploadDocument(IBRAHEM, name, bytes, "text/plain");
    expect(replay.status).toBe(200);
    const replayData = await body<{ item: InboxItemRecord; deduplicated?: boolean }>(replay);
    expect(replayData.deduplicated).toBe(true);
    expect(replayData.item.id).toBe(firstData.item.id);
    // The original's stored file is untouched and still retrievable.
    expect(replayData.item.fileName).toBe(name);
    const file = await api(`/api/inbox/${firstData.item.id}/file`, { userId: IBRAHEM });
    expect(file.status).toBe(200);
    expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true);
  });

  it("round-trips the second partner's own upload and keeps it private", async () => {
    const name = `${unique("capfile")}.txt`;
    const bytes = Buffer.from("Basem's own probe file", "utf8");
    const upload = await uploadDocument(BASEM, name, bytes, "text/plain");
    expect(upload.status).toBe(201);
    const up = await body<{ item: InboxItemRecord }>(upload);
    expect(up.item.fileName).toBe(name);
    created.push({ id: up.item.id, owner: BASEM });

    const own = await api(`/api/inbox/${up.item.id}/file`, { userId: BASEM });
    expect(own.status).toBe(200);
    expect(Buffer.from(await own.arrayBuffer()).equals(bytes)).toBe(true);

    const cross = await api(`/api/inbox/${up.item.id}/file`, { userId: IBRAHEM });
    expect(cross.status).toBe(404);
  });

  it("DELETE removes the row AND the stored file", async () => {
    const name = `${unique("capfile")}.txt`;
    const bytes = Buffer.from("delete-me probe", "utf8");
    const upload = await uploadDocument(BASEM, name, bytes, "text/plain");
    expect(upload.status).toBe(201);
    const up = await body<{ item: InboxItemRecord }>(upload);

    // Same-host deployments can additionally prove the disk-level removal.
    const storedAbs = path.join(LOCAL_CAPTURES_DIR, `${up.item.id}.txt`);
    const observableOnDisk = existsSync(storedAbs);

    const del = await api(`/api/inbox/${up.item.id}`, { method: "DELETE", userId: BASEM });
    expect(del.status).toBe(200);
    expect(await body<{ ok?: boolean }>(del)).toEqual({ ok: true });

    // Row gone (second delete 404s) and the file route 404s.
    const delAgain = await api(`/api/inbox/${up.item.id}`, { method: "DELETE", userId: BASEM });
    expect(delAgain.status).toBe(404);
    const file = await api(`/api/inbox/${up.item.id}/file`, { userId: BASEM });
    expect(file.status).toBe(404);

    if (observableOnDisk) {
      expect(existsSync(storedAbs)).toBe(false);
    } else {
      console.log("[capture-files] remote E2E target — disk-level removal not observable, API-level 404 asserted only");
    }
  });

  it("still enforces the 15 MB document cap (413)", async () => {
    const name = `${unique("capfile")}.txt`;
    const tooBig = Buffer.alloc(15 * 1024 * 1024 + 1, 97); // 'a' * 15MB+1
    const res = await uploadDocument(IBRAHEM, name, tooBig, "text/plain");
    expect(res.status).toBe(413);
  });
});

afterAll(async () => {
  // Best-effort cleanup — tolerate 404 (already deleted in-suite).
  for (const rec of created) {
    const res = await api(`/api/inbox/${rec.id}`, { method: "DELETE", userId: rec.owner });
    if (res.status !== 200 && res.status !== 204 && res.status !== 404) {
      console.log(`[capture-files cleanup] item ${rec.id} delete -> ${res.status}`);
    }
  }
});

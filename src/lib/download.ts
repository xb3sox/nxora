"use client";

import { fetchWithSession } from "@/lib/api-client";
import { serverMessage, type Lang } from "@/lib/i18n";

/**
 * CSV export download (B2): fetch an export endpoint through the session
 * transport (cookie + embedded-context header — the same contract as api())
 * and hand the blob to the browser as a file download. The filename honors
 * the server's Content-Disposition (dated) and falls back to the caller's
 * convention. The object URL is revoked right after the click — the download
 * already references the blob.
 */
export async function downloadCsv(path: string, fallbackName: string, lang: Lang): Promise<void> {
  const res = await fetchWithSession(path);
  if (!res.ok) {
    // 401 anywhere → the shell returns to the sign-in gate (same broadcast
    // api() uses), instead of a half-loaded UI failing on every action.
    if (res.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("nexora:unauthorized"));
    }
    throw new Error(serverMessage(`Request failed (${res.status})`, lang));
  }
  const disposition = res.headers.get("content-disposition") ?? "";
  const named = /filename="?([^";]+)"?/i.exec(disposition)?.[1];
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = named ?? fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

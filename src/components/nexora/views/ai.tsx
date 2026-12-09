"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { useNexora } from "@/lib/store";
import { makeT, serverMessage, biText } from "@/lib/i18n";
import { fetchWithSession, api, type Opportunity } from "@/lib/api-client";
import { useMotionSafe } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { PageContainer, UserAvatar, ViewHeader, Eyebrow } from "../shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ShieldCheck, Sparkles, ArrowUp, AlertTriangle, Check, Copy, RotateCcw } from "lucide-react";

interface Turn {
  role: "user" | "assistant";
  content: string;
  /** Failed-request marker — rendered as a destructive error box, never as an assistant reply. */
  isError?: boolean;
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  standingBy: { en: "Ready", ar: "جاهز" },
  thinking: { en: "Thinking…", ar: "يفكّر…" },
  capabilities: { en: "What NEXORA AI can do", ar: "ماذا يفعل نيكسورا الذكي" },
  askLine: {
    en: "Ask about your network, deals and follow-ups — or start with a suggestion below.",
    ar: "اسأل عن شبكتك وصفقاتك ومتابعاتك — أو ابدأ بأحد الاقتراحات أدناه.",
  },
  /* Contextual chip templates — {title} is swapped for a real record title
     (bilingual via biText) from the user's most recent opportunities. */
  chipSummarize: { en: "Summarize {title}", ar: "لخِّص {title}" },
  chipMatch: { en: "Find matches for {title}", ar: "ابحث عن مطابقات لـ {title}" },
  chipClose: { en: "What's missing to close {title}?", ar: "ما المطلوب لإغلاق {title}؟" },
  copyAnswer: { en: "Copy answer", ar: "نسخ الإجابة" },
  copied: { en: "Copied", ar: "تم النسخ" },
  enterToSend: { en: "to send", ar: "للإرسال" },
  newLine: { en: "for a new line", ar: "لسطر جديد" },
} as const;

/** Evergreen prompts (shared dictionary): 1–2 ride along when contextual
 *  chips exist, and the full set takes over when the quiet context load
 *  fails or the workspace has no opportunities yet. */
const EVERGREEN = ["suggestPriority", "suggestFollowUps", "suggestCommissions", "suggestIntro"] as const;

/** Chip labels stay scannable — long record titles clip with an ellipsis
 *  while the untruncated title goes into the prompt itself. */
function clipTitle(s: string, max = 26): string {
  const clean = s.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/* ---------------- minimal safe markdown-ish renderer (plain React nodes) ---------------- */

/** Inline tokens: `code`, **bold**, *italic* — bold/italic never nest (assistant output is flat). */
function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  // Split on code first; outside code, split bold; outside bold, split italic.
  const codeParts = text.split(/`([^`]+)`/g);
  codeParts.forEach((cp, ci) => {
    if (ci % 2 === 1) {
      out.push(
        <code key={`${keyBase}-c${ci}`} dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[12px]">
          {cp}
        </code>
      );
      return;
    }
    if (!cp) return;
    const boldParts = cp.split(/\*\*([^*]+)\*\*/g);
    boldParts.forEach((bp, bi) => {
      if (bi % 2 === 1) {
        out.push(
          <strong key={`${keyBase}-b${ci}-${bi}`} className="font-semibold">
            {bp}
          </strong>
        );
        return;
      }
      if (!bp) return;
      const italParts = bp.split(/(^|[^*])\*([^*]+)\*(?![*])/g);
      // The 3-group regex yields [pre, delim, inner, post, ...] chunks — rebuild in order.
      for (let ii = 0; ii < italParts.length; ii += 4) {
        const pre = italParts[ii];
        const inner = italParts[ii + 2];
        const post = italParts[ii + 3];
        if (pre) out.push(<React.Fragment key={`${keyBase}-i${ci}-${bi}-${ii}`}>{pre}</React.Fragment>);
        if (inner)
          out.push(
            <em key={`${keyBase}-i${ci}-${bi}-${ii}e`} className="italic">
              {inner}
            </em>
          );
        if (post) out.push(<React.Fragment key={`${keyBase}-i${ci}-${bi}-${ii}p`}>{post}</React.Fragment>);
      }
    });
  });
  return out;
}

function ContentBlocks({ content, caret }: { content: string; caret?: boolean }) {
  const blocks = React.useMemo(() => {
    const parts: Array<{ type: "text" | "code"; body: string }> = [];
    const fence = /```[^\n]*\n?([\s\S]*?)(?:```|$)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = fence.exec(content)) !== null) {
      if (m.index > last) parts.push({ type: "text", body: content.slice(last, m.index) });
      parts.push({ type: "code", body: m[1] ?? "" });
      last = fence.lastIndex;
    }
    if (last < content.length) parts.push({ type: "text", body: content.slice(last) });
    return parts;
  }, [content]);

  // The streaming caret rides the tail of the last block that renders
  // anything — a trailing blank slice must not orphan it.
  const lastVisible = blocks.reduce(
    (acc, b, bi) => (b.type === "code" || b.body.trim().length > 0 ? bi : acc),
    -1,
  );

  return (
    <div className="space-y-2">
      {blocks.map((b, bi) => {
        const hostsCaret = caret === true && bi === lastVisible;
        if (b.type === "code") {
          return (
            <pre
              key={`code-${bi}`}
              dir="ltr"
              className="nexora-scroll overflow-x-auto rounded-lg border border-border bg-background/70 p-3 text-start font-mono text-[12px] leading-relaxed"
            >
              <code>{b.body.replace(/\n$/, "")}</code>
              {hostsCaret && <StreamCaret />}
            </pre>
          );
        }
        const paragraphs = b.body.replace(/^\n+|\n+$/g, "").split(/\n{2,}/).filter((p) => p.trim().length > 0);
        return paragraphs.map((para, pi) => {
          const paraHostsCaret = hostsCaret && pi === paragraphs.length - 1;
          const lines = para.split("\n").filter((ln) => ln.trim().length > 0);
          const isBullet = lines.length > 0 && lines.every((ln) => /^\s*[-•*]\s+/.test(ln));
          const isNumbered =
            !isBullet && lines.length > 0 && lines.every((ln) => /^\s*\d+[.)]\s+/.test(ln));
          if (isBullet) {
            return (
              <ul key={`ul-${bi}-${pi}`} className="ms-1 space-y-1">
                {lines.map((ln, li) => (
                  <li key={li} className="flex gap-2">
                    <span aria-hidden className="mt-[0.55em] size-1 shrink-0 rounded-full bg-muted-foreground/50" />
                    <span className="min-w-0">
                      {renderInline(ln.replace(/^\s*[-•*]\s+/, ""), `li-${bi}-${pi}-${li}`)}
                      {paraHostsCaret && li === lines.length - 1 && <StreamCaret />}
                    </span>
                  </li>
                ))}
              </ul>
            );
          }
          if (isNumbered) {
            return (
              <ol key={`ol-${bi}-${pi}`} className="ms-1 list-decimal space-y-1 ps-4">
                {lines.map((ln, li) => (
                  <li key={li} className="min-w-0 ps-1">
                    {renderInline(ln.replace(/^\s*\d+[.)]\s+/, ""), `nli-${bi}-${pi}-${li}`)}
                    {paraHostsCaret && li === lines.length - 1 && <StreamCaret />}
                  </li>
                ))}
              </ol>
            );
          }
          return (
            <p key={`p-${bi}-${pi}`} className="whitespace-pre-wrap">
              {lines.map((ln, li) => (
                <React.Fragment key={li}>
                  {li > 0 && <br />}
                  {renderInline(ln, `p-${bi}-${pi}-${li}`)}
                </React.Fragment>
              ))}
              {paraHostsCaret && <StreamCaret />}
            </p>
          );
        });
      })}
    </div>
  );
}

/* ---------------- assistant avatar tile — quiet, token-based ---------------- */

function AiTile({ pulsing }: { pulsing?: boolean }) {
  return (
    <span
      className={cn(
        "relative grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground",
        pulsing && "motion-safe:animate-pulse"
      )}
      aria-hidden
    >
      <Sparkles className="h-3.5 w-3.5" />
    </span>
  );
}

/* ---------------- streaming caret (tokens are landing) ---------------- */

/** Inline caret at the tail of the live answer — a quiet emerald tick pulsing
 *  with the file-wide motion-safe pattern. Logical margin keeps it spaced
 *  from the text in both scripts. */
function StreamCaret() {
  return (
    <span
      aria-hidden
      className="ms-1 inline-block h-[1.05em] w-[2px] translate-y-[0.16em] rounded-full bg-emerald-600/90 motion-safe:animate-pulse dark:bg-emerald-400/90"
    />
  );
}

/* ---------------- three-dot typing indicator (pre-first-token wait) ---------------- */

/** Staggered opacity/scale pulse via framer-motion. The useMotionSafe guard
 *  mirrors the motion-primitives contract — reduced-motion users get static
 *  dots, never a frozen blank. */
function TypingDots() {
  const safe = useMotionSafe();
  return (
    <span className="flex items-center gap-1.5 py-1.5" aria-hidden>
      {[0, 1, 2].map((i) =>
        safe ? (
          <motion.span
            key={i}
            className="size-1.5 rounded-full bg-muted-foreground/60"
            animate={{ opacity: [0.3, 1, 0.3], scale: [0.8, 1.1, 0.8] }}
            transition={{ duration: 1.05, repeat: Infinity, ease: "easeInOut", delay: i * 0.16 }}
          />
        ) : (
          <span key={i} className="size-1.5 rounded-full bg-muted-foreground/60" />
        ),
      )}
    </span>
  );
}

/* ---------------- copy affordance on assistant turns (check morph, no toast) ---------------- */

function CopyTurnButton({ value, lang }: { value: string; lang: "en" | "ar" }) {
  const [copied, setCopied] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable — the check morph simply never fires */
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? lt(L.copied, lang) : lt(L.copyAnswer, lang)}
      title={copied ? lt(L.copied, lang) : lt(L.copyAnswer, lang)}
      className="press grid size-7 shrink-0 place-items-center self-end rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden />
      )}
    </button>
  );
}

export function AiView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const [history, setHistory] = React.useState<Turn[]>([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  /** Recent opportunities powering the contextual chips — quiet, best-effort. */
  const [recentOpps, setRecentOpps] = React.useState<Opportunity[]>([]);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);

  // Chip context: the user's most recent opportunities, fetched once on mount.
  // Never blocks or errors the conversation surface — a failed load simply
  // leaves the evergreen prompts to carry the empty state.
  React.useEffect(() => {
    let alive = true;
    api<{ opportunities: Opportunity[] }>("/api/opportunities")
      .then((d) => {
        if (alive) setRecentOpps(Array.isArray(d?.opportunities) ? d.opportunities : []);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Pin the transcript to the newest turn — but only once there is one: an
  // empty session must keep its centered onboarding at the top, not render
  // bottom-scrolled with the intro pushed out of view.
  React.useEffect(() => {
    if (history.length === 0) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [history, busy]);

  React.useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const submit = async (message: string, base: Turn[]) => {
    const next: Turn[] = [...base, { role: "user", content: message }];
    setHistory(next);
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;
    const cleanHistory = base
      .slice(-4)
      .filter((h) => !h.isError)
      .map(({ role, content }) => ({ role, content }));
    try {
      // 2-minute ceiling on connect + stream — a stalled response aborts into the
      // error path below. Tied to the unmount controller so leaving the view still
      // cancels silently; browsers without AbortSignal.any degrade to timeout-only.
      const signal =
        typeof AbortSignal.any === "function"
          ? AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)])
          : AbortSignal.timeout(120_000);
      const res = await fetchWithSession("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history: cleanHistory, stream: true, lang }),
        signal,
      });
      if (!res.ok || !res.body) {
        // Error payloads are JSON — surface the server's message verbatim
        // (known strings localized for AR users via serverMessage).
        let detail = `Request failed (${res.status})`;
        try {
          const d = await res.json();
          if (d?.error) detail = d.error;
        } catch { /* non-JSON error body */ }
        throw new Error(serverMessage(detail, lang));
      }
      // Token streaming: append deltas into the live assistant turn.
      setHistory([...next, { role: "assistant", content: "" }]);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setHistory([...next, { role: "assistant", content: acc }]);
      }
      setHistory([
        ...next,
        { role: "assistant", content: serverMessage(acc || "I could not process that. Please try again.", lang) },
      ]);
    } catch (e) {
      if (controller.signal.aborted) return; // unmounted — drop the turn
      setHistory([
        ...next,
        { role: "assistant", content: `${t("errorTitle")}: ${serverMessage(e instanceof Error ? e.message : "Request failed", lang)}`, isError: true },
      ]);
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const send = () => {
    const message = input.trim();
    if (!message || busy) return;
    setInput("");
    void submit(message, history);
  };

  /** Retry the last failed request: drop the error turn (and its user turn, which submit re-appends). */
  const retry = (errorIndex: number) => {
    if (busy) return;
    const userTurn = history[errorIndex - 1];
    if (!userTurn || userTurn.role !== "user") return;
    void submit(userTurn.content, history.slice(0, errorIndex - 1));
  };

  /* Live-response state: the dots carry the wait until the first token
     lands; from then on the blinking caret at the tail of the streaming
     turn is the indicator. Never a blank freeze. */
  const lastTurn = history[history.length - 1];
  const streaming = busy && lastTurn?.role === "assistant" && lastTurn.content.trim() !== "";
  const awaitingFirstToken = busy && !streaming;

  /** Contextual chips: up to three prompts derived from the user's most
   *  recent opportunities (rotating summarize/match/close templates with
   *  bilingual titles), filled out with evergreen prompts — 1–2 alongside
   *  the contextual ones, the full set when no context loaded. */
  const chips = React.useMemo(() => {
    const out: Array<{ label: string; prompt: string }> = [];
    const templates = [L.chipSummarize, L.chipMatch, L.chipClose];
    [...recentOpps]
      .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
      .slice(0, 3)
      .forEach((o, i) => {
        const title = (biText(lang, o.title, o.titleAr) ?? o.title).trim();
        if (!title) return;
        const template = lt(templates[i % templates.length], lang);
        out.push({
          label: template.replace("{title}", clipTitle(title)),
          prompt: template.replace("{title}", title),
        });
      });
    for (const key of EVERGREEN.slice(0, Math.max(2, 5 - out.length))) {
      out.push({ label: t(key), prompt: t(key) });
    }
    return out;
  }, [recentOpps, lang, t]);

  return (
    <PageContainer className="flex h-full min-h-0 flex-col">
      <ViewHeader
        title={t("nexoraAI")}
        sub={t("aiDisclaimer")}
        status={
          /* Live session chip — only when there is something to show it over:
             a streaming response or a non-empty transcript. Never paint a
             status chip on top of the empty state. */
          busy || history.length > 0 ? (
            <span
              role="status"
              aria-live="polite"
              className="hidden shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground sm:inline-flex"
            >
              <span aria-hidden className={cn("size-1.5 rounded-full", busy ? "bg-amber-500 motion-safe:animate-pulse" : "bg-emerald-600")} />
              {busy ? lt(L.thinking, lang) : lt(L.standingBy, lang)}
            </span>
          ) : undefined
        }
      />

      {/* Transcript — the only scrollable surface on this view. The scrollbar
          auto-hides: in RTL a classic scrollbar sits between the panel's
          inline-start border and its padding, and its themed thumb/track read
          as a stray light band glued to the panel edge. Geometry (thin, always
          reserved) stays constant so nothing shifts — only the color toggles.
          Modern engines take the inline scrollbar-color driven by --nx-tsb;
          legacy WebKit engines take the pseudo-element overrides. */}
      <div
        ref={scrollRef}
        style={{ scrollbarColor: "var(--nx-tsb, transparent) transparent" }}
        className={cn(
          "nexora-scroll mt-3 min-h-0 flex-1 overflow-y-auto rounded-xl border border-border bg-card elev-1 p-4 md:p-5",
          "flex flex-col [--nx-tsb:transparent] hover:[--nx-tsb:var(--border)] focus-within:[--nx-tsb:var(--border)]",
          "[&::-webkit-scrollbar-thumb]:bg-transparent! hover:[&::-webkit-scrollbar-thumb]:bg-border! focus-within:[&::-webkit-scrollbar-thumb]:bg-border!",
        )}
      >
        {history.length === 0 && (
          /* Raycast-style focus moment: the quiet greeting centers over a
             soft emerald radial glow, with contextual suggestion chips
             beneath. The wrapper fills the panel and centers so whitespace
             distributes evenly; when the panel is shorter than the content
             the wrapper simply grows and scrolls (h-full centering would
             clip the unreachable top edge instead). */
          <div className="relative flex flex-1 flex-col items-center justify-center">
            {/* Pure-CSS halo — emerald-500/8 fading to transparent
                (emerald-400 in dark; oklch literals are Tailwind's exact
                palette values). Clipped to the panel via max-h/max-w so it
                can never grow the scroll area. */}
            <div
              aria-hidden
              className="pointer-events-none absolute left-1/2 top-1/2 h-[26rem] w-[42rem] max-h-full max-w-full -translate-x-1/2 -translate-y-1/2 bg-[radial-gradient(closest-side,oklch(0.696_0.17_162.48_/_0.08),transparent)] dark:bg-[radial-gradient(closest-side,oklch(0.765_0.177_163.223_/_0.08),transparent)]"
            />
            <div className="relative mx-auto w-full max-w-3xl motion-safe:animate-fade-in-up">
              <Eyebrow>{lt(L.capabilities, lang)}</Eyebrow>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{lt(L.askLine, lang)}</p>
              {/* Suggestion chips — contextual (recent opportunities) +
                  evergreen, wrapping onto as many rows as needed so every chip is
                  fully visible (#58). Picking one
                  seeds the composer, exactly like the cards it replaces. */}
              <div className="mt-5 flex flex-wrap gap-2">
                {chips.map((chip) => (
                  <button
                    key={chip.prompt}
                    type="button"
                    onClick={() => setInput(chip.prompt)}
                    dir="auto"
                    className="press max-w-full rounded-full border border-border bg-card px-3 py-1.5 text-start text-[12.5px] text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="mx-auto w-full max-w-3xl space-y-5">
            {history.map((turn, i) => {
              /* Failed requests render as a destructive error box — never as an assistant reply */
              if (turn.isError) {
                return (
                  <div key={i} className="motion-safe:animate-fade-in-up flex justify-start" role="alert">
                    <div
                      className="max-w-[78%] rounded-2xl rounded-es-sm border border-destructive/25 bg-destructive/[0.05] px-3.5 py-2.5"
                      dir="auto"
                    >
                      <p className="flex items-start gap-2 text-[13px] font-medium leading-relaxed text-destructive">
                        <AlertTriangle className="mt-[0.2em] h-3.5 w-3.5 shrink-0" aria-hidden />
                        <span className="min-w-0 break-words">{turn.content}</span>
                      </p>
                      {i === history.length - 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="press mt-2.5 h-7 gap-1.5 border-destructive/30 text-[11.5px] text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => retry(i)}
                          disabled={busy}
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden /> {t("retry")}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              }
              /* While the very first tokens are still in flight the typing indicator
                 carries the wait — an empty block would just be noise. */
              if (turn.role === "assistant" && turn.content.trim() === "" && busy && i === history.length - 1) {
                return null;
              }
              if (turn.role === "user") {
                /* User turns: a subtle filled bubble hugging the inline-end
                   edge — justify-end is direction-aware (right in LTR, left
                   in RTL) and the squared ee corner is logical, so the
                   "tail" follows the alignment edge in both scripts. */
                return (
                  <div key={i} className="motion-safe:animate-fade-in-up flex items-start justify-end gap-2.5">
                    <div
                      className="max-w-[85%] rounded-2xl rounded-ee-md bg-secondary px-3.5 py-2.5 text-[13px] leading-relaxed break-words whitespace-pre-wrap text-secondary-foreground"
                      dir="auto"
                    >
                      {turn.content}
                    </div>
                    {user && <UserAvatar name={biText(lang, user.name, user.nameAr) ?? user.name} hue={user.hue} size={28} />}
                  </div>
                );
              }
              /* Assistant turns: borderless full-width typography — no
                 bubble, no border. The sparkles tile anchors the start
                 edge and a quiet copy affordance rides the trailing edge. */
              const isLiveStream = streaming && i === history.length - 1;
              return (
                <div key={i} className="motion-safe:animate-fade-in-up flex items-start gap-2.5">
                  <AiTile />
                  <div className="min-w-0 flex-1 text-[13.5px] leading-relaxed text-foreground" dir="auto">
                    <ContentBlocks content={turn.content} caret={isLiveStream} />
                  </div>
                  <CopyTurnButton value={turn.content} lang={lang} />
                </div>
              );
            })}
          </div>
        )}

        {/* Awaiting the first token: the dots carry the wait. Once any text
            has landed, the caret on the live turn above takes over. */}
        {awaitingFirstToken && (
          <div className="mx-auto mt-5 w-full max-w-3xl" role="status" aria-live="polite">
            <div className="motion-safe:animate-fade-in-up flex items-center gap-2.5">
              <AiTile pulsing />
              <TypingDots />
            </div>
          </div>
        )}
      </div>

      {/* Composer — quiet prompt surface, Enter-to-send preserved */}
      <div
        className={cn(
          "mt-3 shrink-0 rounded-xl border border-border bg-card elev-1 p-2.5 transition-colors duration-200",
          "focus-within:border-muted-foreground/40",
        )}
      >
        <div className="flex items-end gap-2">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder={t("askAnything")}
            aria-label={t("askAnything")}
            className="min-h-[44px] resize-none border-0 p-2 text-[13.5px] focus-visible:ring-0"
            dir="auto"
          />
          <Button
            size="icon"
            className="press size-9 shrink-0 rounded-xl disabled:bg-muted disabled:text-muted-foreground"
            onClick={send}
            disabled={busy || !input.trim()}
            aria-label={t("send")}
          >
            <ArrowUp className="h-4 w-4" aria-hidden />
          </Button>
        </div>
        <p className="flex items-center gap-1.5 px-2 pb-1 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden />
          {t("aiFootnote")}
          {/* Keyboard hints — every Latin token lives inside its own dir="ltr"
              kbd so it never interleaves with the Arabic phrases under bidi. */}
          <span className="ms-auto hidden shrink-0 items-center gap-1.5 opacity-70 sm:flex">
            <kbd dir="ltr" className="rounded border border-border bg-muted px-1 py-px text-[10px] font-medium">Enter ↵</kbd>
            <span>{lt(L.enterToSend, lang)}</span>
            <span aria-hidden>·</span>
            <kbd dir="ltr" className="rounded border border-border bg-muted px-1 py-px text-[10px] font-medium">Shift + Enter ↵</kbd>
            <span>{lt(L.newLine, lang)}</span>
          </span>
        </p>
      </div>
    </PageContainer>
  );
}

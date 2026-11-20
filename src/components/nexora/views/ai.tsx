"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT, serverMessage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PageContainer, UserAvatar, ViewHeader } from "../shared";
import { Shimmer, Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ShieldCheck, Sparkles, Network, PenLine, Handshake, ArrowUp, AlertTriangle, Check, Copy, RotateCcw } from "lucide-react";

interface Turn {
  role: "user" | "assistant";
  content: string;
  /** Failed-request marker — rendered as a destructive error box, never as an assistant reply. */
  isError?: boolean;
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  heroEyebrow: { en: "AI assistant", ar: "المساعد الذكي" },
  standingBy: { en: "Ready", ar: "جاهز" },
  thinking: { en: "Thinking…", ar: "يفكّر…" },
  capNetworkTitle: { en: "Map and match", ar: "الخرائط والمطابقة" },
  capNetworkDesc: {
    en: "Summarize your network, spot gaps, and match opportunities to each other.",
    ar: "لخّص شبكتك، واكشف الفجوات، وطابق الفرص مع بعضها.",
  },
  capDraftTitle: { en: "Draft and follow up", ar: "الصياغة والمتابعة" },
  capDraftDesc: {
    en: "Write follow-ups, introductions and replies in your own voice.",
    ar: "اكتب المتابعات والتعريفات والردود بأسلوبك الخاص.",
  },
  capDealsTitle: { en: "Deals and commissions", ar: "الصفقات والعمولات" },
  capDealsDesc: {
    en: "Explain deal math, commission splits and ledger entries in plain language.",
    ar: "اشرح حساب الصفقات وتوزيع العمولات وقيود السجل بلغة مبسطة.",
  },
  capabilities: { en: "What NEXORA AI can do", ar: "ماذا يفعل نيكسورا الذكي" },
  askLine: {
    en: "Ask about your network, deals and follow-ups — or start with a prompt below.",
    ar: "اسأل عن شبكتك وصفقاتك ومتابعاتك — أو ابدأ بسؤال جاهز أدناه.",
  },
  copyAnswer: { en: "Copy answer", ar: "نسخ الإجابة" },
  copied: { en: "Copied", ar: "تم النسخ" },
  enterToSend: { en: "to send", ar: "للإرسال" },
  newLine: { en: "for a new line", ar: "لسطر جديد" },
} as const;

const CAPABILITIES = [
  { icon: Network, title: L.capNetworkTitle, desc: L.capNetworkDesc, example: "suggestIntro" as const },
  { icon: PenLine, title: L.capDraftTitle, desc: L.capDraftDesc, example: "suggestFollowUps" as const },
  { icon: Handshake, title: L.capDealsTitle, desc: L.capDealsDesc, example: "suggestCommissions" as const },
] as const;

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

function ContentBlocks({ content }: { content: string }) {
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

  return (
    <div className="space-y-2">
      {blocks.map((b, bi) => {
        if (b.type === "code") {
          return (
            <pre
              key={`code-${bi}`}
              dir="ltr"
              className="nexora-scroll overflow-x-auto rounded-lg border border-border bg-background/70 p-3 text-start font-mono text-[12px] leading-relaxed"
            >
              <code>{b.body.replace(/\n$/, "")}</code>
            </pre>
          );
        }
        const paragraphs = b.body.replace(/^\n+|\n+$/g, "").split(/\n{2,}/).filter((p) => p.trim().length > 0);
        return paragraphs.map((para, pi) => {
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
                    <span className="min-w-0">{renderInline(ln.replace(/^\s*[-•*]\s+/, ""), `li-${bi}-${pi}-${li}`)}</span>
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
      className="press grid size-7 shrink-0 place-items-center self-end rounded-md text-muted-foreground/70 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden />
      )}
    </button>
  );
}

/* ---------------- three-dot typing indicator (CSS pulse — reduced-motion safe globally) ---------------- */

function TypingDots() {
  return (
    <span className="flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 rounded-full bg-muted-foreground/50 motion-safe:animate-pulse"
          style={{ animationDelay: `${i * 180}ms` }}
        />
      ))}
    </span>
  );
}

export function AiView() {
  const { lang, user } = useNexora();
  const t = makeT(lang);
  const [history, setHistory] = React.useState<Turn[]>([]);
  const [input, setInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const abortRef = React.useRef<AbortController | null>(null);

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
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history: cleanHistory, stream: true }),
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

  const suggestions = [
    { key: "suggestIntro" as const },
    { key: "suggestPriority" as const },
    { key: "suggestCommissions" as const },
    { key: "suggestFollowUps" as const },
  ];

  return (
    <PageContainer className="flex h-full min-h-0 flex-col">
      <ViewHeader
        eyebrow={lt(L.heroEyebrow, lang)}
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
              className="hidden shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-[10.5px] font-medium text-muted-foreground sm:inline-flex"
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
          "nexora-scroll mt-3 min-h-0 flex-1 overflow-y-auto rounded-xl border border-border bg-card p-4 md:p-5",
          "flex flex-col [--nx-tsb:transparent] hover:[--nx-tsb:var(--border)] focus-within:[--nx-tsb:var(--border)]",
          "[&::-webkit-scrollbar-thumb]:bg-transparent! hover:[&::-webkit-scrollbar-thumb]:bg-border! focus-within:[&::-webkit-scrollbar-thumb]:bg-border!",
        )}
      >
        {history.length === 0 && (
          /* Quiet onboarding card — fills the panel and centers so whitespace
             distributes evenly; when the panel is shorter than the content the
             wrapper simply grows and scrolls (h-full centering would clip the
             unreachable top edge instead). */
          <div className="flex flex-1 flex-col items-center justify-center">
            <div className="mx-auto w-full max-w-3xl">
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{lt(L.capabilities, lang)}</p>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">{lt(L.askLine, lang)}</p>
              <Stagger as="ul" className="mt-4 grid gap-3 sm:grid-cols-3">
                {CAPABILITIES.map((cap) => {
                  const Icon = cap.icon;
                  return (
                    <StaggerItem key={cap.title.en} as="li" className="h-full">
                      {/* Whole card inserts its example question — same behavior as the suggestion chips below */}
                      <button
                        type="button"
                        onClick={() => setInput(t(cap.example))}
                        title={t(cap.example)}
                        className="h-full w-full rounded-xl border border-border bg-card p-3.5 text-start transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                      >
                        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <p className="mt-2.5 text-[12.5px] font-medium">{lt(cap.title, lang)}</p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{lt(cap.desc, lang)}</p>
                      </button>
                    </StaggerItem>
                  );
                })}
              </Stagger>
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {suggestions.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => setInput(t(s.key))}
                    className="press rounded-full border border-border bg-card px-3.5 py-2 text-[12px] text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    {t(s.key)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="mx-auto w-full max-w-3xl space-y-4">
            {history.map((turn, i) => {
              /* Failed requests render as a destructive error box — never as an assistant reply */
              if (turn.isError) {
                return (
                  <div key={i} className="motion-safe:animate-fade-in-up flex justify-start" role="alert">
                    <div
                      className="max-w-[78%] rounded-2xl rounded-es-sm border border-destructive/25 bg-destructive/[0.05] px-3.5 py-2.5"
                      dir="auto"
                    >
                      <p className="flex items-start gap-2 text-[12.5px] font-medium leading-relaxed text-destructive">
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
                 carries the wait — an empty bubble would just be noise. */
              if (turn.role === "assistant" && turn.content === "" && busy && i === history.length - 1) {
                return null;
              }
              return (
                <div
                  key={i}
                  className={cn(
                    "flex gap-2.5 motion-safe:animate-fade-in-up",
                    turn.role === "user" ? "justify-end" : "justify-start",
                  )}
                >
                  {turn.role === "assistant" && <AiTile />}
                  <div
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed break-words",
                      turn.role === "user"
                        ? "rounded-ee-sm bg-primary text-primary-foreground"
                        : "rounded-es-sm border border-border bg-card text-foreground",
                    )}
                    dir="auto"
                  >
                    {turn.role === "assistant" ? <ContentBlocks content={turn.content} /> : turn.content}
                  </div>
                  {turn.role === "assistant" && <CopyTurnButton value={turn.content} lang={lang} />}
                  {turn.role === "user" && user && <UserAvatar name={user.name} hue={user.hue} size={28} />}
                </div>
              );
            })}
          </div>
        )}

        {busy && (
          <div className="mx-auto mt-4 w-full max-w-3xl" role="status" aria-live="polite">
            <div className="flex gap-2.5">
              <AiTile pulsing />
              <div className="rounded-2xl rounded-es-sm border border-border bg-card px-3.5 py-3">
                <TypingDots />
                {/* streaming preview — shimmer lines before the answer lands */}
                <div className="mt-1.5 space-y-2" aria-hidden>
                  <Shimmer className="h-2.5 w-44 rounded-full" />
                  <Shimmer className="h-2.5 w-28 rounded-full" />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Composer — quiet prompt surface, Enter-to-send preserved */}
      <div
        className={cn(
          "mt-3 shrink-0 rounded-xl border border-border bg-card p-2.5 transition-colors duration-200",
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
        <p className="flex items-center gap-1.5 px-2 pb-1 text-[10.5px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden />
          {t("aiFootnote")}
          {/* Keyboard hints — every Latin token lives inside its own dir="ltr"
              kbd so it never interleaves with the Arabic phrases under bidi. */}
          <span className="ms-auto hidden shrink-0 items-center gap-1.5 opacity-70 sm:flex">
            <kbd dir="ltr" className="rounded border border-border bg-muted px-1 py-px text-[9.5px] font-medium">Enter ↵</kbd>
            <span>{lt(L.enterToSend, lang)}</span>
            <span aria-hidden>·</span>
            <kbd dir="ltr" className="rounded border border-border bg-muted px-1 py-px text-[9.5px] font-medium">Shift + Enter ↵</kbd>
            <span>{lt(L.newLine, lang)}</span>
          </span>
        </p>
      </div>
    </PageContainer>
  );
}

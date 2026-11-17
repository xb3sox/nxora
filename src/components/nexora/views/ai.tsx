"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { UserAvatar } from "../shared";
import { Shimmer, Stagger, StaggerItem } from "../motion-primitives";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ShieldCheck, Sparkles, Network, PenLine, Handshake, ArrowUp } from "lucide-react";

interface Turn {
  role: "user" | "assistant";
  content: string;
}

/* ---------------- local bilingual strings (view-scoped) ---------------- */

const L = {
  heroEyebrow: { en: "Quiet intelligence", ar: "ذكاء هادئ" },
  standingBy: { en: "Standing by", ar: "جاهز" },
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
  enterHint: { en: "Enter to send · Shift+Enter for a new line", ar: "Enter للإرسال · Shift+Enter لسطر جديد" },
} as const;

const CAPABILITIES = [
  { icon: Network, title: L.capNetworkTitle, desc: L.capNetworkDesc },
  { icon: PenLine, title: L.capDraftTitle, desc: L.capDraftDesc },
  { icon: Handshake, title: L.capDealsTitle, desc: L.capDealsDesc },
] as const;

function lt(map: (typeof L)[keyof typeof L], lang: "en" | "ar"): string {
  return map[lang];
}

/* ---------------- minimal safe markdown-ish renderer (plain React nodes) ---------------- */

function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const segments = text.split(/`([^`]+)`/g);
  return segments.map((seg, i) =>
    i % 2 === 1 ? (
      <code key={`${keyBase}-c${i}`} dir="ltr" className="rounded bg-muted px-1 py-0.5 font-mono text-[12px]">
        {seg}
      </code>
    ) : (
      <React.Fragment key={`${keyBase}-t${i}`}>{seg}</React.Fragment>
    )
  );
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
          const isList = lines.length > 0 && lines.every((ln) => /^\s*[-•*]\s+/.test(ln));
          if (isList) {
            return (
              <ul key={`ul-${bi}-${pi}`} className="ms-1 space-y-1">
                {lines.map((ln, li) => (
                  <li key={li} className="flex gap-2">
                    <span aria-hidden className="mt-[0.55em] size-1 shrink-0 rounded-full bg-violet/60" />
                    <span className="min-w-0">{renderInline(ln.replace(/^\s*[-•*]\s+/, ""), `li-${bi}-${pi}-${li}`)}</span>
                  </li>
                ))}
              </ul>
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

/* ---------------- assistant avatar tile — violet is reserved for AI surfaces ---------------- */

function AiTile({ pulsing }: { pulsing?: boolean }) {
  return (
    <span className="relative grid size-7 shrink-0 place-items-center" aria-hidden>
      {/* ambient halo — breathes only while the model is thinking */}
      {pulsing && <span className="absolute inset-0 rounded-lg bg-violet/30 blur-md motion-safe:animate-pulse" />}
      <span
        className={cn(
          "relative grid size-7 place-items-center rounded-lg bg-violet/10 ring-1 ring-violet/30",
          "shadow-[0_0_16px_-4px_rgb(139_92_246/0.45)]"
        )}
      >
        <Sparkles className={cn("h-3.5 w-3.5 text-violet-strong", pulsing && "motion-safe:animate-pulse")} />
      </span>
    </span>
  );
}

/* ---------------- three-dot typing indicator (CSS pulse — reduced-motion safe globally) ---------------- */

function TypingDots() {
  return (
    <span className="flex items-center gap-1 py-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 animate-pulse rounded-full bg-violet-strong/70"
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

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [history, busy]);

  const send = async () => {
    const message = input.trim();
    if (!message || busy) return;
    setInput("");
    const next: Turn[] = [...history, { role: "user", content: message }];
    setHistory(next);
    setBusy(true);
    try {
      const d = await api<{ answer: string }>("/api/ai", {
        method: "POST",
        json: { message, history: history.slice(-4) },
      });
      setHistory([...next, { role: "assistant", content: d.answer }]);
    } catch (e) {
      setHistory([...next, { role: "assistant", content: `${t("errorTitle")}: ${e instanceof Error ? e.message : "Request failed"}` }]);
    } finally {
      setBusy(false);
    }
  };

  const suggestions = [
    { key: "suggestIntro" as const },
    { key: "suggestPriority" as const },
    { key: "suggestCommissions" as const },
    { key: "suggestFollowUps" as const },
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-7.5rem)] max-w-[900px] w-full mx-auto p-4 md:p-6">
      {/* Hero — the one place the violet glow lives (signature horizon band) */}
      <div className="horizon-band relative overflow-hidden rounded-2xl">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-24 end-[-48px] size-72 rounded-full bg-violet/25 blur-3xl motion-safe:animate-nx-drift"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-32 start-[-40px] size-64 rounded-full bg-blue/20 blur-3xl motion-safe:animate-nx-drift"
          style={{ animationDelay: "-8s" }}
        />
        <div className="relative flex items-center gap-4 p-4 md:px-5">
          <span
            className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-violet/25 ring-1 ring-violet/40 shadow-[0_0_30px_-6px_rgb(139_92_246/0.6)]"
            aria-hidden
          >
            {/* quiet ambient orb — a breathing halo, gated to motion-safe */}
            <span aria-hidden className="absolute -inset-2 rounded-2xl bg-violet/15 blur-lg motion-safe:animate-pulse" />
            <Sparkles className="relative h-5 w-5 text-white/90 motion-safe:animate-pulse" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/55">{lt(L.heroEyebrow, lang)}</p>
            <h1 className="font-display tracking-display mt-1 text-[22px] font-semibold leading-[1.05] text-white">{t("nexoraAI")}</h1>
            <p className="mt-1 line-clamp-1 text-[12px] leading-relaxed text-white/60">{t("aiDisclaimer")}</p>
          </div>
          <span
            role="status"
            aria-live="polite"
            className="hidden shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-medium text-white/70 sm:inline-flex"
          >
            <span aria-hidden className={cn("size-1.5 rounded-full", busy ? "bg-amber motion-safe:animate-pulse" : "bg-teal")} />
            {busy ? lt(L.thinking, lang) : lt(L.standingBy, lang)}
          </span>
        </div>
        {/* inner base hairline — the band reads as one lit surface */}
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-px bg-white/[0.08]" />
      </div>

      <div className="relative mt-3 min-h-0 flex-1">
        <div
          className="nexora-scroll h-full min-h-0 flex-1 overflow-y-auto rounded-xl border border-border bg-card p-4"
          ref={scrollRef}
        >
          {history.length === 0 && (
          /* Quiet onboarding card */
          <div className="mx-auto max-w-lg py-6">
            <div className="surface-card rounded-2xl bg-card p-5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-violet-strong">{lt(L.capabilities, lang)}</p>
              <p className="mt-2.5 text-[13px] leading-relaxed text-muted-foreground">{t("aiIntro")}</p>
              <Stagger as="ul" className="mt-4 grid gap-2 sm:grid-cols-3">
                {CAPABILITIES.map((cap, i) => {
                  const Icon = cap.icon;
                  return (
                    <StaggerItem key={cap.title.en} as="li" className="h-full">
                      {/* Tile visuals live on an inner wrapper so they survive item-level class handling */}
                      <div className="group h-full rounded-xl border border-violet/15 bg-gradient-to-b from-violet/[0.07] to-violet/[0.02] p-3.5 transition-colors duration-200 hover:border-violet/30">
                      <div className="flex items-center justify-between">
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-violet/10 ring-1 ring-inset ring-violet/25" aria-hidden>
                          <Icon className="h-3.5 w-3.5 text-violet-strong" />
                        </span>
                        <span aria-hidden className="tnum font-mono text-[10px] font-semibold text-violet-strong/50">
                          {String(i + 1).padStart(2, "0")}
                        </span>
                      </div>
                      <p className="mt-2.5 text-[12.5px] font-medium">{lt(cap.title, lang)}</p>
                      <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{lt(cap.desc, lang)}</p>
                      </div>
                    </StaggerItem>
                  );
                })}
              </Stagger>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {suggestions.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    dir="auto"
                    onClick={() => setInput(t(s.key))}
                    className="press rounded-full border border-border bg-background/60 px-3 py-1.5 text-[12px] text-muted-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-violet/40 hover:bg-violet/[0.06] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  >
                    {t(s.key)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="space-y-4">
            {history.map((turn, i) => (
              <div
                key={i}
                className={`flex gap-2.5 motion-safe:animate-fade-in-up ${turn.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {turn.role === "assistant" && <AiTile />}
                <div
                  className={cn(
                    "max-w-[78%] rounded-2xl px-3.5 py-2.5 text-[13.5px] leading-relaxed break-words",
                    turn.role === "user"
                      ? "rounded-ee-sm bg-navy text-white shadow-sm ring-1 ring-white/10"
                      : "surface-card rounded-es-sm bg-card text-foreground ring-1 ring-inset ring-violet/10"
                  )}
                  dir="auto"
                >
                  {turn.role === "assistant" ? <ContentBlocks content={turn.content} /> : turn.content}
                </div>
                {turn.role === "user" && user && <UserAvatar name={user.name} hue={user.hue} size={28} />}
              </div>
            ))}
          </div>
        )}

        {busy && (
          <div className="mt-4 flex gap-2.5" role="status" aria-live="polite">
            <AiTile pulsing />
            <div className="surface-card rounded-2xl rounded-es-sm bg-card px-3.5 py-3">
              <TypingDots />
              {/* streaming preview — shimmer lines before the answer lands */}
              <div className="mt-1.5 space-y-2" aria-hidden>
                <Shimmer className="h-2.5 w-44 rounded-full" />
                <Shimmer className="h-2.5 w-28 rounded-full" />
              </div>
            </div>
          </div>
        )}
        </div>

        {/* transcript fade masks — content dissolves at the edges, never a hard clip */}
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-8 rounded-t-xl bg-gradient-to-b from-card to-transparent" />
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-10 rounded-b-xl bg-gradient-to-t from-card to-transparent" />
      </div>

      {/* Composer — refined violet-glow prompt surface, Enter-to-send preserved */}
      <div
        className={cn(
          "mt-3 rounded-2xl border border-border bg-card p-2.5 transition-all duration-200",
          "focus-within:border-violet/40 focus-within:shadow-[0_0_0_3px_rgb(139_92_246/0.12),0_12px_36px_-16px_rgb(139_92_246/0.35)]"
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
            className="press size-9 shrink-0 rounded-xl bg-violet text-white shadow-[0_6px_18px_-6px_rgb(139_92_246/0.55)] hover:bg-violet/90 disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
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
          <span className="ms-auto hidden sm:inline opacity-70">{lt(L.enterHint, lang)}</span>
        </p>
      </div>
    </div>
  );
}

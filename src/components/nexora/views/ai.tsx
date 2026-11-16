"use client";

import * as React from "react";
import { useNexora } from "@/lib/store";
import { makeT } from "@/lib/i18n";
import { api } from "@/lib/api-client";
import { SectionTitle, UserAvatar } from "../shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ShieldCheck, Send, Sparkles } from "lucide-react";

interface Turn {
  role: "user" | "assistant";
  content: string;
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
    <div className="flex flex-col h-[calc(100vh-7.5rem)] max-w-[860px] w-full mx-auto p-4 md:p-6">
      <SectionTitle title={t("nexoraAI")} sub={t("aiDisclaimer")} />

      <div className="flex-1 min-h-0 overflow-y-auto nexora-scroll mt-4 rounded-xl border border-border bg-card p-4 space-y-4" ref={scrollRef}>
        {history.length === 0 && (
          <div className="flex flex-col items-center text-center py-10 gap-3">
            <div className="rounded-full bg-primary/10 p-3">
              <Sparkles className="h-6 w-6 text-primary" aria-hidden />
            </div>
            <p className="text-[13.5px] text-muted-foreground max-w-md leading-relaxed">{t("aiIntro")}</p>
            <div className="grid sm:grid-cols-2 gap-2 mt-2 w-full max-w-lg text-start">
              {suggestions.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  dir="auto"
                  onClick={() => setInput(t(s.key))}
                  className="text-[12.5px] rounded-lg border border-border px-3 py-2 hover:border-primary/40 hover:bg-primary/[0.04] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  {t(s.key)}
                </button>
              ))}
            </div>
          </div>
        )}

        {history.map((turn, i) => (
          <div key={i} className={`flex gap-2.5 ${turn.role === "user" ? "justify-end" : "justify-start"}`}>
            {turn.role === "assistant" && (
              <div className="rounded-full bg-primary/10 p-1.5 h-7 w-7 shrink-0 mt-0.5">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden />
              </div>
            )}
            <div
              className={`max-w-[78%] rounded-xl px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words ${
                turn.role === "user"
                  ? "bg-primary text-primary-foreground rounded-ee-sm"
                  : "bg-muted text-foreground rounded-es-sm"
              }`}
              dir="auto"
            >
              {turn.content}
            </div>
            {turn.role === "user" && user && <UserAvatar name={user.name} hue={user.hue} size={28} />}
          </div>
        ))}

        {busy && (
          <div className="flex gap-2.5" role="status" aria-live="polite">
            <div className="rounded-full bg-primary/10 p-1.5 h-7 w-7">
              <Sparkles className="h-4 w-4 text-primary animate-pulse" aria-hidden />
            </div>
            <div className="bg-muted rounded-xl px-3.5 py-2.5 text-[13px] text-muted-foreground">{t("loading")}</div>
          </div>
        )}
      </div>

      <div className="mt-3 rounded-xl border border-border bg-card p-2.5 transition-colors focus-within:border-primary/40">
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
            className="text-[13.5px] resize-none border-0 focus-visible:ring-0 p-2 min-h-[44px]"
            dir="auto"
          />
          <Button size="icon" className="h-9 w-9 shrink-0" onClick={send} disabled={busy || !input.trim()} aria-label={t("send")}>
            <Send className="h-4 w-4 rtl:rotate-180" aria-hidden />
          </Button>
        </div>
        <p className="text-[10.5px] text-muted-foreground px-2 pb-1 flex items-center gap-1.5">
          <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden />
          {t("aiFootnote")}
        </p>
      </div>
    </div>
  );
}

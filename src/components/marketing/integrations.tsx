"use client";

import { Cloud, FileText, MessageSquare, Mic, Send, Webhook } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "cn";

import { Reveal } from "./reveal";
import { SectionHeading } from "./section-heading";

type IntegrationStatus = "Beta" | "Native" | "Planned";

const INTEGRATIONS: ReadonlyArray<{
  icon: typeof MessageSquare;
  name: string;
  line: string;
  status: IntegrationStatus;
}> = [
  {
    icon: MessageSquare,
    name: "WhatsApp bridge",
    line: "QR link via the WhatsApp Web protocol bridge — unofficial protocol, honestly labeled.",
    status: "Beta",
  },
  {
    icon: Send,
    name: "Telegram",
    line: "Bot token capture through the official Telegram Bot API.",
    status: "Native",
  },
  {
    icon: Mic,
    name: "Voice notes",
    line: "Automatic transcription into preserved text, Arabic and English.",
    status: "Native",
  },
  {
    icon: FileText,
    name: "Documents",
    line: "PDF and DOCX text extraction, up to 15 MB per document.",
    status: "Native",
  },
  {
    icon: Webhook,
    name: "API & webhooks",
    line: "Token-authed capture endpoint, idempotent on the source reference.",
    status: "Native",
  },
  {
    icon: Cloud,
    name: "WhatsApp Cloud API",
    line: "The official Meta path for production capture — on our roadmap, blocked on credentials.",
    status: "Planned",
  },
];

function StatusChip({ status }: { status: IntegrationStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "h-6 gap-1.5 rounded-full border-border bg-background px-2.5 font-mono text-[10px] tracking-[0.1em] text-muted-foreground uppercase",
        status === "Native" && "border-teal/35 bg-teal/10 text-foreground",
        status === "Beta" && "bg-muted"
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full",
          status === "Native" ? "bg-teal" : "bg-muted-foreground/60"
        )}
      />
      {status}
    </Badge>
  );
}

/**
 * INTEGRATIONS (#integrations) — the honest channel map. WhatsApp Cloud API is
 * shown as Planned (it is not connected; blocked on Meta credentials —
 * UX-RESEARCH.md F7). No logos, no "officially integrated" overclaims.
 */
export function Integrations() {
  return (
    <section
      id="integrations"
      aria-labelledby="integrations-title"
      className="relative scroll-mt-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6 md:px-8 md:py-28">
        <SectionHeading
          eyebrow="Integrations"
          title="Where the conversations already live."
          description="Capture meets your network where it actually talks. Channel status is stated exactly as it is — Beta, Native, or Planned."
          className="pb-12"
        />
        <h2 id="integrations-title" className="sr-only">
          Integrations
        </h2>

        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INTEGRATIONS.map((item, index) => (
            <li key={item.name}>
              <Reveal delay={(index % 3) * 0.07}>
                <div className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-card p-5 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-background text-foreground [&_svg]:size-4.5">
                      <item.icon aria-hidden="true" />
                    </span>
                    <StatusChip status={item.status} />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      {item.name}
                    </h3>
                    <p className="text-[13px] leading-relaxed text-muted-foreground">
                      {item.line}
                    </p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

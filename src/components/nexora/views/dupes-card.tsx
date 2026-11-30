"use client";

/**
 * #14 (B3): possible-duplicate review on People. Owner-only pairs come from
 * GET /api/contacts/dupes; the owner keeps one side (POST /api/contacts/merge,
 * linked records move to the survivor) or dismisses the pair (POST dupes).
 */
import * as React from "react";
import { api, type Person } from "@/lib/api-client";
import { useResourceRefresh } from "@/lib/use-refresh-stream";
import { biText, type Lang } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Copy } from "lucide-react";

interface DupePair { key: string; aId: string; bId: string; reasons: string[] }

/** Reason keys from the dupes route, localized. */
const DUPE_REASONS: Record<string, { en: string; ar: string }> = {
  nameIdentical: { en: "Same name", ar: "الاسم نفسه" },
  nameSimilar: { en: "Similar name", ar: "اسم مشابه" },
  samePhone: { en: "Same phone", ar: "رقم الهاتف نفسه" },
  sameEmail: { en: "Same email", ar: "البريد نفسه" },
  sameCompany: { en: "Same company", ar: "الشركة نفسها" },
};

const L = {
  title: { en: "Possible duplicates", ar: "تكرارات محتملة" },
  sub: { en: "Keep one record; notes, tags and linked items move to it.", ar: "احتفظ بسجل واحد؛ تنتقل إليه الملاحظات والوسوم والعناصر المرتبطة." },
  keep: { en: "Keep", ar: "احتفظ بـ" },
  dismiss: { en: "Not a duplicate", ar: "ليس تكرارًا" },
  confirmTitle: { en: "Merge these contacts?", ar: "دمج جهتي الاتصال؟" },
  confirmBody: {
    en: (keep: string, drop: string) => `${drop} will be merged into ${keep} and removed. This cannot be undone.`,
    ar: (keep: string, drop: string) => `سيُدمج ${drop} في ${keep} ثم يُحذف. لا يمكن التراجع عن ذلك.`,
  },
  merge: { en: "Merge", ar: "دمج" },
  cancel: { en: "Cancel", ar: "إلغاء" },
  merged: { en: "Contacts merged", ar: "تم دمج جهتي الاتصال" },
  error: { en: "Something went wrong", ar: "حدث خطأ ما" },
} as const;

export function DupesCard({ lang, contacts, onChanged }: { lang: Lang; contacts: Person[]; onChanged: () => void }) {
  const { toast } = useToast();
  const [pairs, setPairs] = React.useState<DupePair[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<{ pair: DupePair; keepId: string } | null>(null);

  const reload = React.useCallback(async () => {
    try {
      setPairs((await api<{ pairs: DupePair[] }>("/api/contacts/dupes")).pairs);
    } catch {
      setPairs([]); // advisory card: hide on failure rather than block People
    }
  }, []);
  useResourceRefresh(["contacts"], reload);
  React.useEffect(() => { queueMicrotask(() => void reload()); }, [reload]);

  const byId = React.useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const name = (id: string) => {
    const c = byId.get(id);
    return c ? biText(lang, c.name, c.nameAr) ?? c.name : "—";
  };
  // Pairs whose contacts are not in the loaded list (just merged/deleted) are skipped.
  const shown = pairs.filter((p) => byId.has(p.aId) && byId.has(p.bId));
  if (shown.length === 0) return null;

  const run = async (pair: DupePair, action: () => Promise<unknown>, done?: string) => {
    setBusy(pair.key);
    try {
      await action();
      setPairs((ps) => ps.filter((p) => p.key !== pair.key));
      if (done) toast({ title: done });
      onChanged();
    } catch (e) {
      toast({ title: L.error[lang], description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const merge = (pair: DupePair, keepId: string) =>
    run(pair, () => api("/api/contacts/merge", {
      method: "POST",
      json: { primaryId: keepId, secondaryId: keepId === pair.aId ? pair.bId : pair.aId },
    }), L.merged[lang]);

  const dismiss = (pair: DupePair) =>
    run(pair, () => api("/api/contacts/dupes", { method: "POST", json: { aId: pair.aId, bId: pair.bId } }));

  const dropName = confirm ? name(confirm.keepId === confirm.pair.aId ? confirm.pair.bId : confirm.pair.aId) : "";

  return (
    <section aria-labelledby="dupes-title" className="mt-6 rounded-xl border border-border bg-card elev-1 p-4">
      <div className="flex items-center gap-2">
        <Copy className="size-4 text-muted-foreground" aria-hidden />
        <h2 id="dupes-title" className="text-sm font-medium tracking-tight">{L.title[lang]}</h2>
        <span className="text-[12px] text-muted-foreground">({shown.length})</span>
      </div>
      <p className="mt-1 text-[12px] text-muted-foreground">{L.sub[lang]}</p>
      <ul className="mt-3 divide-y divide-border">
        {shown.map((p) => (
          <li key={p.key} className="flex flex-wrap items-center gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              <p dir="auto" className="truncate text-[13px] font-medium">{name(p.aId)} · {name(p.bId)}</p>
              <p className="text-[11px] text-muted-foreground">
                {p.reasons.map((r) => DUPE_REASONS[r]?.[lang] ?? r).join(" · ")}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[p.aId, p.bId].map((id) => (
                <Button key={id} size="sm" variant="outline" className="press h-7 text-[12px]" disabled={busy === p.key}
                  onClick={() => setConfirm({ pair: p, keepId: id })}>
                  <span dir="auto">{L.keep[lang]} {name(id)}</span>
                </Button>
              ))}
              <Button size="sm" variant="ghost" className="press h-7 text-[12px]" disabled={busy === p.key} onClick={() => void dismiss(p)}>
                {L.dismiss[lang]}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <AlertDialog open={!!confirm} onOpenChange={(open) => { if (!open) setConfirm(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{L.confirmTitle[lang]}</AlertDialogTitle>
            <AlertDialogDescription dir="auto">
              {confirm ? L.confirmBody[lang](name(confirm.keepId), dropName) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{L.cancel[lang]}</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (confirm) void merge(confirm.pair, confirm.keepId); setConfirm(null); }}>
              {L.merge[lang]}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

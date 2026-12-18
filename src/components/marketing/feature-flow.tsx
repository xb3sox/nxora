"use client";

import * as React from "react";
import { Check, MessageCircle, Pause, Play } from "lucide-react";

import { cn } from "cn";

import { FLOW, copy } from "./copy";
import type { Bi } from "./copy";
import { useLang } from "./lang";
import { SectionHeading } from "./section-heading";

/** Seconds a step stays open before the path fills and the next one opens. */
const STEP_MS = 5500;

type Lang = "en" | "ar";

const t = (b: Bi, lang: Lang) => b[lang];

const REDUCED = "(prefers-reduced-motion: reduce)";
const getReduced = () => window.matchMedia(REDUCED).matches;
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** Decorative stand-in for an app button (the stage is aria-hidden). */
function MockBtn({ children, primary }: { children: React.ReactNode; primary?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] px-3.5 text-[13px] font-medium whitespace-nowrap",
        primary ? "bg-primary text-primary-foreground" : "border border-border bg-background"
      )}
    >
      {children}
    </span>
  );
}

function Card({ head, state, icon, children }: { head: string; state?: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-background">
      <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-3 text-[13px] font-medium">
        {icon}
        <span>{head}</span>
        {state ? <span className="ms-auto font-normal text-muted-foreground">{state}</span> : null}
      </div>
      <div className="p-3.5">{children}</div>
    </div>
  );
}

function Field({ label, value, num }: { label: string; value: string; num?: boolean }) {
  return (
    <div className="mb-2 rounded-[10px] border border-border px-[11px] py-2 text-[13px]">
      <small className="block text-xs text-muted-foreground">{label}</small>
      <span className={cn(num && "tnum")}>{value}</span>
    </div>
  );
}

function Party({ initials, name, note }: { initials: string; name: string; note: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-7 flex-none place-items-center rounded-full border border-border bg-muted text-[10px] font-semibold">
        {initials}
      </span>
      <div className="min-w-0">
        <b className="block text-[13px] font-medium">{name}</b>
        <span className="text-xs text-muted-foreground">{note}</span>
      </div>
    </div>
  );
}

function Screen({ index, lang }: { index: number; lang: Lang }) {
  const s = FLOW.screens;
  if (index === 0) {
    return (
      <Card head={t(s.reqTitle, lang)} state={t(s.reqState, lang)}>
        <Field label={t(s.reqNeed, lang)} value={t(s.reqNeedValue, lang)} />
        <Field label={t(s.budget, lang)} value={t(s.amount, lang)} num />
        <Field label={t(s.reqWho, lang)} value={t(s.buyer, lang)} />
        <div className="mt-3.5 flex gap-2">
          <MockBtn primary>{t(s.reqSave, lang)}</MockBtn>
        </div>
      </Card>
    );
  }
  if (index === 1) {
    return (
      <Card
        head={t(s.matchTitle, lang)}
        state={t(s.matchState, lang)}
        icon={
          <span className="tnum grid size-[34px] flex-none place-items-center rounded-full border-2 border-emerald-600 text-[11px] font-semibold dark:border-emerald-400">
            {t(s.matchScore, lang)}
          </span>
        }
      >
        <Party initials={t(s.buyerInitials, lang)} name={t(s.buyer, lang)} note={t(s.buyerNote, lang)} />
        <div className="my-1.5 ms-[13.5px] grid gap-[5px] border-s border-border py-2.5 ps-[22px]">
          <small className="text-xs text-muted-foreground">{t(s.matchWhy, lang)}</small>
          {[s.why1, s.why2, s.why3].map((w) => (
            <span key={w.en} className="inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              {t(w, lang)}
            </span>
          ))}
        </div>
        <Party initials={t(s.sellerInitials, lang)} name={t(s.seller, lang)} note={t(s.sellerNote, lang)} />
        <div className="mt-3.5 flex gap-2">
          <MockBtn>{t(s.notNow, lang)}</MockBtn>
          <MockBtn primary>
            <Check className="size-4" aria-hidden="true" />
            {t(s.accept, lang)}
          </MockBtn>
        </div>
      </Card>
    );
  }
  if (index === 2) {
    return (
      <Card head={t(s.waTitle, lang)} state={t(s.waState, lang)} icon={<MessageCircle className="size-4" aria-hidden="true" />}>
        <div className="ms-7 rounded-[14px] rounded-ee-[3px] border border-border bg-muted px-3 py-2.5 text-[13px]">
          <span>{t(s.waText, lang)}</span>
          <small className="tnum mt-1 block text-end text-[11px] text-muted-foreground">{t(s.waTime, lang)}</small>
        </div>
        <div className="mt-3.5 flex gap-2">
          <MockBtn primary>{t(s.waYes, lang)}</MockBtn>
          <MockBtn>{t(s.waNo, lang)}</MockBtn>
        </div>
      </Card>
    );
  }
  return (
    <Card head={t(s.doneTitle, lang)} state={t(s.doneState, lang)}>
      <span className="text-xs text-muted-foreground">{t(s.doneFee, lang)}</span>
      <div className="tnum text-[28px] font-semibold tracking-tight">{t(s.doneTotal, lang)}</div>
      <div className="my-3 flex h-1.5 gap-0.5 overflow-hidden rounded-[3px]" aria-hidden="true">
        <i className="w-3/5 bg-primary" />
        <i className="w-2/5 bg-muted-foreground/45" />
      </div>
      <div className="flex justify-between py-1 text-[13px]">
        <span>{t(s.doneA, lang)}</span>
        <span className="tnum">{t(s.doneAAmount, lang)}</span>
      </div>
      <div className="flex justify-between py-1 text-[13px]">
        <span>{t(s.doneB, lang)}</span>
        <span className="tnum">{t(s.doneBAmount, lang)}</span>
      </div>
    </Card>
  );
}

/**
 * FEATURE FLOW (#product) — "request → match → WhatsApp → deal done".
 * A stage with a hairline connection-field motif and one coded mini screen,
 * beside a node-path step list whose connector fills while the step plays.
 * Auto-advances; pauses on hover AND keyboard focus (separate flags), when
 * off-screen, and via Pause/Play; never auto-plays under reduced motion.
 */
export function FeatureFlow() {
  const { lang, isAr } = useLang();
  const [cur, setCur] = React.useState(0);
  const reduced = React.useSyncExternalStore(subscribeReduced, getReduced, () => false);
  const [manualPause, setManualPause] = React.useState(false);
  const userPaused = reduced || manualPause;

  const boxRef = React.useRef<HTMLDivElement>(null);
  const stepRefs = React.useRef<(HTMLLIElement | null)[]>([]);
  const state = React.useRef({ cur: 0, t: 0, userPaused: false, hover: false, focused: false, seen: true });

  /** Paint the connector fills: steps before `cur` are full, `cur` is `t`. */
  const paint = React.useCallback(() => {
    const { cur: c, t: p } = state.current;
    stepRefs.current.forEach((el, k) => el?.style.setProperty("--t", String(k < c ? 1 : k === c ? p : 0)));
  }, []);

  const select = React.useCallback(
    (i: number) => {
      state.current.cur = i;
      state.current.t = 0;
      setCur(i);
      paint();
    },
    [paint]
  );

  React.useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const st = state.current;
    const onEnter = () => (st.hover = true);
    const onLeave = () => (st.hover = false);
    const onFocusIn = () => (st.focused = true);
    const onFocusOut = (e: FocusEvent) => (st.focused = box.contains(e.relatedTarget as Node | null));
    box.addEventListener("mouseenter", onEnter);
    box.addEventListener("mouseleave", onLeave);
    box.addEventListener("focusin", onFocusIn);
    box.addEventListener("focusout", onFocusOut);
    const io = new IntersectionObserver((e) => (st.seen = e[0].isIntersecting));
    io.observe(box);

    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const d = Math.min(now - last, 100);
      last = now;
      if (!st.userPaused && !st.hover && !st.focused && st.seen) {
        st.t += d / STEP_MS;
        if (st.t >= 1) {
          st.cur = (st.cur + 1) % FLOW.steps.length;
          st.t = 0;
          setCur(st.cur);
        }
        paint();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    paint();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      box.removeEventListener("mouseenter", onEnter);
      box.removeEventListener("mouseleave", onLeave);
      box.removeEventListener("focusin", onFocusIn);
      box.removeEventListener("focusout", onFocusOut);
    };
  }, [paint]);

  React.useEffect(() => {
    state.current.userPaused = userPaused;
  }, [userPaused]);

  const setPaused = (v: boolean) => setManualPause(v);

  return (
    <section id="product" aria-labelledby="feat-title" className="relative scroll-mt-24 border-t border-border">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-16 sm:px-6 md:px-8 md:py-24">
        <SectionHeading
          id="feat-title"
          eyebrow={copy.featuresEyebrow[lang]}
          title={copy.featuresTitle[lang]}
          description={copy.featuresDesc[lang]}
          className="pb-12"
        />

        <div
          ref={boxRef}
          className="grid grid-cols-1 overflow-hidden rounded-[14px] border border-border md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]"
        >
          {/* Stage */}
          <div
            aria-hidden="true"
            className="relative grid min-h-[400px] place-items-center overflow-hidden border-b border-border bg-muted px-4 py-7 md:min-h-[480px] md:border-b-0 md:border-e md:px-6 md:py-10"
          >
            <svg
              viewBox="0 0 600 480"
              preserveAspectRatio="xMidYMid slice"
              className="pointer-events-none absolute inset-0 hidden size-full md:block rtl:-scale-x-100"
            >
              <path
                d="M-10 70 C120 70 150 240 300 240M-10 410 C120 410 150 240 300 240M-10 240H300M40 -10 C60 110 180 240 300 240M40 490 C60 370 180 240 300 240M300 240H610"
                className="fill-none stroke-border stroke-[1.25] dark:stroke-white/15"
              />
              {[
                [52, 78, 5],
                [52, 402, 5],
                [96, 240, 5],
                [72, 150, 4],
                [72, 330, 4],
              ].map(([cx, cy, r]) => (
                <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} className="fill-background stroke-muted-foreground stroke-[1.25] opacity-55" />
              ))}
              <circle cx="548" cy="240" r="7" className="fill-emerald-600 dark:fill-emerald-400" />
            </svg>
            <div key={cur} className="mkt-enter relative z-10 w-[min(100%,350px)]">
              <Screen index={cur} lang={lang} />
            </div>
          </div>

          {/* Steps */}
          <div className="flex flex-col justify-center">
            <ol className="flex list-none flex-col px-5 pt-6 pb-2 md:px-7 md:pt-7 md:pb-4">
              {FLOW.steps.map((step, i) => {
                const on = i === cur;
                const done = i < cur;
                const last = i === FLOW.steps.length - 1;
                return (
                  <li
                    key={step.title.en}
                    ref={(el) => {
                      stepRefs.current[i] = el;
                    }}
                    data-on={on}
                    data-done={done}
                    className="group/step relative pb-2 ps-[34px] md:pb-[22px]"
                  >
                    {!last && (
                      <>
                        <span aria-hidden="true" className="absolute start-[6.5px] top-[30px] -bottom-1.5 w-[1.25px] bg-border md:top-[22px]" />
                        <span
                          aria-hidden="true"
                          className="absolute start-[6.5px] top-[30px] w-[1.25px] bg-emerald-600 group-data-[done=true]/step:bg-muted-foreground md:top-[22px] dark:bg-emerald-400 dark:group-data-[done=true]/step:bg-muted-foreground"
                          style={{ height: "calc((100% - 16px) * var(--t, 0))" }}
                        />
                      </>
                    )}
                    <i
                      aria-hidden="true"
                      className="absolute start-px top-[15px] size-3 rounded-full border-[1.25px] border-muted-foreground bg-background transition-[background-color,border-color,box-shadow] duration-200 group-data-[done=true]/step:bg-muted-foreground group-data-[on=true]/step:border-emerald-600 group-data-[on=true]/step:bg-emerald-600 group-data-[on=true]/step:ring-4 group-data-[on=true]/step:ring-emerald-600/15 md:top-[7px] dark:group-data-[on=true]/step:border-emerald-400 dark:group-data-[on=true]/step:bg-emerald-400 dark:group-data-[on=true]/step:ring-emerald-400/15"
                    />
                    <button
                      type="button"
                      aria-expanded={on}
                      aria-current={on ? "step" : undefined}
                      onClick={() => {
                        select(i);
                        setPaused(true);
                      }}
                      className="block min-h-11 w-full rounded-md text-start outline-none focus-visible:ring-2 focus-visible:ring-ring/50 md:min-h-7"
                    >
                      <span
                        className={cn(
                          "block text-[16.5px] font-medium text-muted-foreground transition-colors duration-200 group-data-[on=true]/step:font-semibold group-data-[on=true]/step:text-foreground",
                          isAr && "font-arabic"
                        )}
                      >
                        {t(step.title, lang)}
                      </span>
                      <span className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 group-data-[on=true]/step:grid-rows-[1fr] motion-reduce:transition-none">
                        <span className="invisible block overflow-hidden transition-[visibility] delay-300 duration-0 group-data-[on=true]/step:visible group-data-[on=true]/step:delay-0">
                          <em className={cn("block max-w-[300px] pt-1 text-sm font-normal not-italic text-muted-foreground", isAr && "font-arabic")}>
                            {t(step.copy, lang)}
                          </em>
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <div className="flex px-5 pb-5 md:px-7 md:pb-6">
              <button
                type="button"
                onClick={() => setPaused(!userPaused)}
                className={cn(
                  "ms-6 inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-3 text-[12.5px] font-medium text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 md:min-h-8",
                  isAr && "font-arabic"
                )}
              >
                {userPaused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
                {userPaused ? copy.flowPlay[lang] : copy.flowPause[lang]}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

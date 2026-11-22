"use client";

import { MotionConfig } from "framer-motion";

import { ChannelsMarquee } from "./channels-marquee";
import { Faq } from "./faq";
import { FeaturesBento } from "./features-bento";
import { FinalCta } from "./final-cta";
import { Footer } from "./footer";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { Nav } from "./nav";
import { Pricing } from "./pricing";
import { Showcase } from "./showcase";
import { DayFlow } from "./day-flow";
import { LangSync } from "./lang";

/**
 * Marketing-scoped entrance/ambient CSS. These animations are FAIL-VISIBLE
 * by construction: they are pure CSS (they run with or without JS), start
 * from a visible state (opacity 0.6 — content is never invisible, so static
 * captures always show it), always end in the fully-visible state (`both`
 * fill), and are zeroed under prefers-reduced-motion (including delays).
 * Scoped keyframes keep the shared globals.css untouched.
 */
const MARKETING_MOTION_CSS = `
@keyframes nx-mkt-enter {
  from { opacity: 0.6; transform: translate3d(0, 12px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}
.mkt-enter {
  animation: nx-mkt-enter var(--motion-slow, 420ms) var(--ease-entrance, cubic-bezier(0.16, 1, 0.3, 1)) both;
}
@media (prefers-reduced-motion: reduce) {
  .mkt-enter { animation-duration: 0.01ms !important; animation-delay: 0ms !important; }
}
`;

/**
 * The public marketing site. Fully standalone: it imports no app code
 * (no session, no store, no Nexora components). MotionConfig
 * reducedMotion="user" makes framer-motion honor the OS reduced-motion
 * preference globally. LangSync keeps <html lang/dir> in step with the
 * visitor's language choice (English LTR / Arabic RTL).
 */
export function MarketingSite() {
  return (
    <MotionConfig reducedMotion="user">
      <style dangerouslySetInnerHTML={{ __html: MARKETING_MOTION_CSS }} />
      <LangSync />
      <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
        <Nav />
        <main id="main" className="flex-1">
          {/* Tight premium narrative: proof → how → product (channels folded
              into the Showcase strip) → price → FAQ.
              Cut for focus (kept in repo): PrinciplesStrip, Operators, CapabilityStats. */}
          <Hero />
          {/* Slim channels marquee — the inputs NEXORA listens on, drifting
              between the hero and the features bento. */}
          <ChannelsMarquee />
          <FeaturesBento />
          <HowItWorks />
          <Showcase />
          <DayFlow />
          <Pricing />
          <Faq />
          <FinalCta />
        </main>
        <Footer />
      </div>
    </MotionConfig>
  );
}

"use client";

import { MotionConfig } from "framer-motion";

import { CapabilityStats } from "./capability-stats";
import { Faq } from "./faq";
import { FeaturesBento } from "./features-bento";
import { FinalCta } from "./final-cta";
import { Footer } from "./footer";
import { Hero } from "./hero";
import { HowItWorks } from "./how-it-works";
import { Integrations } from "./integrations";
import { Nav } from "./nav";
import { Operators } from "./operators";
import { Pricing } from "./pricing";
import { PrinciplesStrip } from "./principles-strip";
import { Showcase } from "./showcase";

/**
 * The public marketing site. Fully standalone: it imports no app code
 * (no session, no store, no Nexora components). MotionConfig
 * reducedMotion="user" makes framer-motion honor the OS reduced-motion
 * preference globally — transforms stop, opacity still settles instantly.
 */
export function MarketingSite() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
        <Nav />
        <main id="main" className="flex-1">
          <Hero />
          <PrinciplesStrip />
          <FeaturesBento />
          <HowItWorks />
          <Showcase />
          <Integrations />
          <Operators />
          <CapabilityStats />
          <Pricing />
          <Faq />
          <FinalCta />
        </main>
        <Footer />
      </div>
    </MotionConfig>
  );
}

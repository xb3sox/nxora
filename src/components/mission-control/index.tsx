"use client";

import * as React from "react";
import { MissionControlWidget } from "./widget";
import { MissionControlPanel } from "./panel";
import { useMissionControlOverview } from "./use-mission-control";

/** Cross-component "open Mission Control" signal (alert routing, D32). */
export const MC_OPEN_EVENT = "mission-control:open";

/**
 * Mission Control — floating widget + expandable side panel.
 * Persistent across every view of the app; renders only when signed in
 * (mounted from NexoraApp's authenticated branch).
 *
 * D32 — alert routing: the panel also opens when any component dispatches
 * `mission-control:open` (e.g. the notification bell's server-error alert),
 * so an ops signal deep-links straight to the Error log.
 */
export function MissionControl() {
  const { overview } = useMissionControlOverview();
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(MC_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(MC_OPEN_EVENT, onOpen);
  }, []);

  return (
    <>
      <MissionControlWidget overview={overview} onOpen={() => setOpen(true)} />
      <MissionControlPanel open={open} onOpenChange={setOpen} />
    </>
  );
}

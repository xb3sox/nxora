"use client";

import * as React from "react";
import { MissionControlWidget } from "./widget";
import { MissionControlPanel } from "./panel";
import { useMissionControlOverview } from "./use-mission-control";

/**
 * Mission Control — floating widget + expandable side panel.
 * Persistent across every view of the app; renders only when signed in
 * (mounted from NexoraApp's authenticated branch).
 */
export function MissionControl() {
  const { overview } = useMissionControlOverview();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <MissionControlWidget overview={overview} onOpen={() => setOpen(true)} />
      <MissionControlPanel open={open} onOpenChange={setOpen} />
    </>
  );
}

import * as React from "react"

const MOBILE_BREAKPOINT = 768

/** mql subscription — the same change-events the old effect listened to. */
function subscribeMediaQuery(onChange: () => void) {
  const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
  mql.addEventListener("change", onChange)
  return () => mql.removeEventListener("change", onChange)
}

/** Snapshot predicate — identical to the old listener: innerWidth vs 768. */
function getMobileSnapshot() {
  return window.innerWidth < MOBILE_BREAKPOINT
}

/** SSR/prerender — matches the old initial state (`undefined` → `!!` → false). */
function getServerMobileSnapshot() {
  return false
}

/** Media-query viewport flag via useSyncExternalStore (react-hooks v7
 *  set-state-in-effect migration): same value, same events, but the
 *  store→state sync is React-managed instead of a setState in an effect. */
export function useIsMobile() {
  return React.useSyncExternalStore(
    subscribeMediaQuery,
    getMobileSnapshot,
    getServerMobileSnapshot,
  )
}

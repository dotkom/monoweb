"use client"

import { useSyncExternalStore } from "react"
import { OSLO_TIME_ZONE } from "./format-date"

const BROWSER_TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone
const subscribe = () => () => {}

/**
 * Hydrate in Oslo time to match the server, then display dates in the visitor's time zone.
 * This makes the server-rendered dates match the initial client-rendered dates before hydration.
 *
 * This is called two-pass rendering.
 * @see https://tkdodo.eu/blog/avoiding-hydration-mismatches-with-use-sync-external-store
 */
export function useBrowserTimeZone() {
  return useSyncExternalStore(
    subscribe,
    () => BROWSER_TIME_ZONE,
    () => OSLO_TIME_ZONE
  )
}

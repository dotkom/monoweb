"use client"

import { getAccessToken } from "@auth0/nextjs-auth0"
import { createClearSessionUrl, isAccessTokenFetchFailure, toAbsoluteUrl } from "@dotkomonline/utils"

// This lock is to prevent the redirect from being triggered multiple times. Next.js usually sends tons of parallel
// requests, and we only want to redirect once.
let recoveryRedirectScheduled = false

// Deduplicate parallel client-side access token fetches into one in-flight request.
let accessTokenRequest: Promise<string> | null = null

export function scheduleRecoveryRedirect(error: unknown): void {
  if (!isAccessTokenFetchFailure(error) || recoveryRedirectScheduled) {
    return
  }

  recoveryRedirectScheduled = true
  window.location.assign(
    createClearSessionUrl({
      returnTo: toAbsoluteUrl(window.location.origin, `${window.location.pathname}${window.location.search}`),
    })
  )
}

export async function fetchSharedAccessToken(): Promise<string | undefined> {
  if (accessTokenRequest === null) {
    accessTokenRequest = getAccessToken().finally(() => {
      accessTokenRequest = null
    })
  }

  const token = await accessTokenRequest

  if (typeof token === "string" && token !== "") {
    return token
  }

  return undefined
}

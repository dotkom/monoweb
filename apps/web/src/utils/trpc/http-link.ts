import type { AppRouter } from "@dotkomonline/rpc"
import { HTTP_REQUEST_SOURCE_HEADER, type RpcRequestSourceValue } from "@dotkomonline/utils"
import { type TRPCLink, httpBatchLink, httpSubscriptionLink } from "@trpc/client"
import { EventSource } from "eventsource"
import superjson from "superjson"

export type RpcHttpLinkOptions = {
  url: string
  source: RpcRequestSourceValue
  getAccessToken: () => Promise<string | undefined>
  onAccessTokenError: (error: unknown) => void
}

async function getRpcHeaders(options: RpcHttpLinkOptions, requestHeaders?: Record<string, string>) {
  const headers: Record<string, string> = {
    ...requestHeaders,
    [HTTP_REQUEST_SOURCE_HEADER]: options.source,
  }

  try {
    const accessToken = await options.getAccessToken()

    if (accessToken !== undefined && accessToken !== "") {
      headers.Authorization = `Bearer ${accessToken}`
    }
  } catch (error) {
    options.onAccessTokenError(error)
  }

  return headers
}

export function createRpcHttpLink(options: RpcHttpLinkOptions): TRPCLink<AppRouter> {
  return httpBatchLink<AppRouter>({
    transformer: superjson,
    url: options.url,
    headers: () => getRpcHeaders(options),
    fetch(url, requestOptions) {
      return fetch(url, {
        ...requestOptions,
        credentials: "include",
      })
    },
  })
}

export function createRpcSubscriptionLink(options: RpcHttpLinkOptions): TRPCLink<AppRouter> {
  return httpSubscriptionLink<AppRouter, typeof EventSource>({
    transformer: superjson,
    url: options.url,
    EventSource,
    eventSourceOptions: {
      async fetch(url, requestOptions) {
        return fetch(url, {
          ...requestOptions,
          headers: await getRpcHeaders(options, requestOptions.headers),
        })
      },
    },
  })
}

"use client"

import { env } from "@/env"
import { getAccessToken } from "@auth0/nextjs-auth0"
import type { AppRouter } from "@dotkomonline/rpc"
import { createClearSessionUrl, isAccessTokenFetchFailure, toAbsoluteUrl } from "@dotkomonline/utils"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { type CreateTRPCClientOptions, createTRPCClient, loggerLink, splitLink } from "@trpc/client"
import { minutesToMilliseconds } from "date-fns"
import {
  type Dispatch,
  type PropsWithChildren,
  type SetStateAction,
  createContext,
  useContext,
  useMemo,
  useState,
} from "react"
import { TRPCProvider } from "./client"
import { createRpcHttpLink, createRpcSubscriptionLink } from "./http-link"

// connecting is default, pending is when it is open, and idle idk
export type TRPCSSEConnectionState = "connecting" | "pending" | "idle"

export interface TRPCSSERegisterChangeConnectionStateContextType {
  trpcSSERegisterChangeConnectionState: TRPCSSEConnectionState
  setTRPCSSERegisterChangeConnectionState: Dispatch<SetStateAction<TRPCSSEConnectionState>>
}

const TRPCSSERegisterChangeConnectionStateContext =
  createContext<TRPCSSERegisterChangeConnectionStateContextType | null>(null)

// This lock is to prevent the redirect from being triggered multiple times. Next.js usually sends tons of parallel
// requests, and we only want to redirect once.
let recoveryRedirectScheduled = false

// Deduplicate parallel client-side access token fetches into one in-flight request.
let accessTokenRequest: Promise<string> | null = null

function scheduleRecoveryRedirect(error: unknown): void {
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

async function fetchSharedAccessToken(): Promise<string | undefined> {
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

export const useTRPCSSERegisterChangeConnectionState = () => {
  const context = useContext(TRPCSSERegisterChangeConnectionStateContext)
  if (!context) {
    throw new Error("useTRPCSSERegisterChangeConnectionState() can only be used inside of a <TRPCProvider>")
  }
  return context
}

export const QueryProvider = ({ children }: PropsWithChildren) => {
  const [trpcSSERegisterChangeConnectionState, setTRPCSSERegisterChangeConnectionState] =
    useState<TRPCSSEConnectionState>("connecting")

  const trpcConfig: CreateTRPCClientOptions<AppRouter> = useMemo(() => {
    const linkOptions = {
      url: `${env.NEXT_PUBLIC_RPC_HOST}/api/trpc`,
      getAccessToken: fetchSharedAccessToken,
      onAccessTokenError: scheduleRecoveryRedirect,
    }

    return {
      links: [
        loggerLink({
          enabled: (opts) => opts.direction === "down" && opts.result instanceof Error,
        }),
        splitLink({
          condition: (op) => op.type === "subscription",
          true: createRpcSubscriptionLink(linkOptions),
          false: createRpcHttpLink(linkOptions),
        }),
      ],
    }
  }, [])

  const trpcClient = useMemo(() => createTRPCClient(trpcConfig), [trpcConfig])

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: minutesToMilliseconds(5),
            retry: false,
          },
          mutations: {
            onError: console.error,
            retry: false,
          },
        },
      })
  )

  return (
    <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <TRPCSSERegisterChangeConnectionStateContext.Provider
          value={{
            trpcSSERegisterChangeConnectionState,
            setTRPCSSERegisterChangeConnectionState,
          }}
        >
          {children}
        </TRPCSSERegisterChangeConnectionStateContext.Provider>
      </QueryClientProvider>
    </TRPCProvider>
  )
}

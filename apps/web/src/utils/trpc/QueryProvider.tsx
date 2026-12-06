"use client"

import { env } from "@/env"
import type { AppRouter } from "@dotkomonline/rpc"
import { RpcRequestSource } from "@dotkomonline/utils"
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
import { fetchSharedAccessToken, scheduleRecoveryRedirect } from "./access-token"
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
      source: RpcRequestSource.Web,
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

"use client"

import { env } from "@/env"
import { fetchSharedAccessToken, scheduleRecoveryRedirect } from "@/utils/trpc/access-token"
import { TRPCProvider } from "@/utils/trpc/client"
import { createRpcHttpLink, createRpcSubscriptionLink } from "@/utils/trpc/http-link"
import type { AppRouter } from "@dotkomonline/rpc"
import { RpcRequestSource } from "@dotkomonline/utils"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { type CreateTRPCClientOptions, createTRPCClient, loggerLink, splitLink } from "@trpc/client"
import { type PropsWithChildren, useMemo, useState } from "react"

export const QueryProvider = ({ children }: PropsWithChildren) => {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: process.env.NODE_ENV === "production" ? 3 : 0,
          },
          mutations: {
            onError: console.error,
          },
        },
      })
  )

  const trpcConfig: CreateTRPCClientOptions<AppRouter> = useMemo(() => {
    const linkOptions = {
      url: `${env.NEXT_PUBLIC_RPC_HOST}/api/trpc`,
      source: RpcRequestSource.Admin,
      getAccessToken: fetchSharedAccessToken,
      onAccessTokenError: scheduleRecoveryRedirect,
    }

    return {
      links: [
        loggerLink({
          enabled: (opts) =>
            env.NEXT_PUBLIC_ORIGIN.includes("localhost") || (opts.direction === "down" && opts.result instanceof Error),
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

  return (
    <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </TRPCProvider>
  )
}

"use client"

import { reportError } from "@dash0/sdk-web"
import * as Sentry from "@sentry/nextjs"
import { useEffect } from "react"
import { Title, Text } from "@dotkomonline/ui"
import PlausibleProvider from "next-plausible"
import { QueryProvider } from "@/utils/trpc/QueryProvider"
import { Footer } from "@/components/Footer/Footer"
import { NavbarContent } from "@/components/Navbar/NavbarContent"
import { Auth0Provider } from "@auth0/nextjs-auth0/client"
import { ThemeProvider } from "next-themes"
import { setDefaultOptions as setDateFnsDefaultOptions } from "date-fns"
import { nb } from "date-fns/locale"
import "../globals.css"

setDateFnsDefaultOptions({ locale: nb })

export type GlobalErrorProps = {
  error: Error & { digest?: string }
}

export default function GlobalError({ error }: GlobalErrorProps) {
  useEffect(() => {
    reportError(error)
    Sentry.captureException(error)
  }, [error])

  return (
    <html lang="no">
      <body className="scrollbar-gutter-both overflow-x-clip bg-white dark:bg-stone-900">
        <PlausibleProvider domain="online.ntnu.no">
          <Auth0Provider>
            <QueryProvider>
              <ThemeProvider defaultTheme="system" enableSystem attribute="data-theme">
                <NavbarContent />
                <div id="page-scroll" className="h-dvh overflow-x-hidden overflow-y-auto">
                  <div className="mx-auto flex min-h-dvh max-w-(--content-max-width) flex-col gap-8 px-(--page-padding-x) pt-(--page-padding-top)">
                    <main className="grow flex flex-col gap-8">
                      <Title>En feil oppsto under innlasting av innhold.</Title>

                      <div className="rounded-lg p-4 bg-red-300 dark:bg-red-800">
                        <Text>
                          <strong>Detaljer:</strong> {error.message} {error.digest && `(digest=${error.digest})`}
                        </Text>
                      </div>

                      <Text className="text-gray-800 dark:text-stone-400" size="lg">
                        Om feilen vedvarer, vennligst prøv å slette cookies eller refreshe siden.
                      </Text>
                    </main>
                    <Footer />
                  </div>
                </div>
              </ThemeProvider>
            </QueryProvider>
          </Auth0Provider>
        </PlausibleProvider>
      </body>
    </html>
  )
}

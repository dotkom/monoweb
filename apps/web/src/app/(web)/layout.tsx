import { Footer } from "@/components/Footer/Footer"
import { Navbar } from "@/components/Navbar/Navbar"
import { PaletteBackdrop } from "@/components/backdrops/PaletteBackdrop"
import { PaletteProvider } from "@/components/PaletteProvider"
import { bodyFont, titleFont, monospaceFont, marcellusFont } from "@/lib/fonts"
import {
  getAvailablePalettes,
  getDefaultPalette,
  PALETTE_COOKIE_NAME,
  parsePaletteCookie,
  resolvePalette,
} from "@/lib/palette"
import { getAuthenticatedUser } from "@/utils/get-authenticated-user"
import { QueryProvider } from "@/utils/trpc/QueryProvider"
import { Auth0Provider } from "@auth0/nextjs-auth0/client"
import { cn, Toaster } from "@dotkomonline/ui"
import { setDefaultOptions as setDateFnsDefaultOptions } from "date-fns"
import { nb } from "date-fns/locale"
import type { Metadata } from "next"
import PlausibleProvider from "next-plausible"
import { ThemeProvider } from "next-themes"
import { cookies } from "next/headers"
import type { PropsWithChildren } from "react"
import "../../globals.css"
import { Dash0Identify } from "@/components/Dash0Identify"

setDateFnsDefaultOptions({ locale: nb })

export const metadata: Metadata = {
  title: "Linjeforeningen Online",
  description: "Online er linjeforeningen for informatikkstudenter ved NTNU i Trondheim.",
  icons: {
    icon: [
      { url: "/favicon-64.png", sizes: "64x64", type: "image/png" },
      { url: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
}

export default async function RootLayout({ children }: PropsWithChildren) {
  const authState = await getAuthenticatedUser()
  // Hide the Auth0 user from the client when no usable token exists, so a stale cookie is not treated as logged-in.
  const auth0User = authState.sessionUser ?? undefined
  const palettePreference = parsePaletteCookie((await cookies()).get(PALETTE_COOKIE_NAME)?.value)
  const palette = resolvePalette(palettePreference)

  return (
    // suppressHydrationWarning is needed for next-themes, see https://github.com/pacocoursey/next-themes?tab=readme-ov-file#with-app
    <html
      lang="no"
      suppressHydrationWarning
      className="scroll-smooth"
      data-scroll-behavior="smooth"
      data-palette={palette}
    >
      <body
        className={cn(
          titleFont.variable,
          bodyFont.variable,
          monospaceFont.variable,
          marcellusFont.variable,
          "scrollbar-gutter-both overflow-x-clip bg-background"
        )}
      >
        <PlausibleProvider domain="online.ntnu.no" trackOutboundLinks>
          <Auth0Provider user={auth0User}>
            <Dash0Identify />
            <QueryProvider>
              <ThemeProvider
                defaultTheme={palette === "halloween" ? "dark" : "system"}
                enableSystem
                attribute="data-theme"
              >
                <PaletteProvider
                  initialPreference={palettePreference}
                  initialPalette={palette}
                  defaultPalette={getDefaultPalette()}
                  availablePalettes={getAvailablePalettes()}
                >
                  <Toaster>
                    <Navbar />
                    <div id="page-scroll" className="h-dvh overflow-x-hidden overflow-y-auto">
                      <PaletteBackdrop>
                        <div className="mx-auto flex min-h-dvh max-w-(--content-max-width) flex-col gap-8 px-(--page-padding-x) pt-(--page-padding-top)">
                          <main className="grow">{children}</main>
                          <Footer />
                        </div>
                      </PaletteBackdrop>
                    </div>
                  </Toaster>
                </PaletteProvider>
              </ThemeProvider>
            </QueryProvider>
          </Auth0Provider>
        </PlausibleProvider>
      </body>
    </html>
  )
}

"use client"

import { OnlineIcon } from "@/components/atoms/OnlineIcon"
import { env } from "@/env"
import type { AuthState } from "@/utils/authenticated-user-state"
import { useAuthenticatedUser } from "@/utils/use-authenticated-user"
import { useFeideLinkNudge } from "@/utils/use-feide-link-nudge"
import { useFullPathname } from "@/utils/use-full-pathname"
import { Button, Popover, Stripes, Text, cn } from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { IconArrowUpRight, IconLogin2 } from "@tabler/icons-react"
import Link from "next/link"
import { type FC, useRef, useState } from "react"
import { MainNavigation } from "./MainNavigation"
import { NavbarDropdownAnchorContext } from "./NavbarDropdownContent"
import { ProfileMenu } from "./ProfileMenu"

interface Props {
  initialAuthState?: AuthState
}

export const NavbarContent: FC<Props> = ({ initialAuthState }) => {
  const fullPathname = useFullPathname()
  const dropdownAnchorRef = useRef<HTMLDivElement>(null)
  const panelContainer = useRef<HTMLDivElement>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuDuration = isMenuOpen ? "[--menu-duration:230ms]" : "[--menu-duration:165ms]"

  // Use initial auth state from the server, but respond to client-side changes
  const authState = useAuthenticatedUser(initialAuthState)

  const showLoginButton = !authState.isLoading && authState.sessionUser === null && !authState.isInvalid

  const { showNudge } = useFeideLinkNudge()
  const isIdentityLinkPage = fullPathname.split("?")[0] === "/innstillinger/bruker/link"
  const showDuplicateAccountStrip = showNudge && !isIdentityLinkPage

  function closeMenu() {
    setIsMenuOpen(false)
  }

  return (
    <Popover open={isMenuOpen} onOpenChange={setIsMenuOpen}>
      <div
        aria-hidden
        className={cn(
          "fixed inset-0 z-40 touch-none bg-black/15 backdrop-blur-xs transition-opacity duration-(--menu-duration) ease-out motion-reduce:transition-none dark:bg-black/40",
          menuDuration,
          !isMenuOpen && "pointer-events-none opacity-0"
        )}
      />
      <header
        className={cn(
          "fixed inset-x-2 top-2 z-50 mx-auto max-h-[calc(100dvh-1rem)] max-w-(--navbar-max-width) sm:inset-x-4",
          "flex flex-col text-foreground lg:overflow-clip lg:rounded-[calc(var(--navbar-height)/2)]",
          "transition-[background-color,box-shadow] duration-(--menu-duration) ease-out motion-reduce:transition-none",
          menuDuration,
          isMenuOpen &&
            "lg:[--navbar-height:4rem] lg:bg-white lg:shadow-lg lg:ring-1 lg:ring-gray-200 lg:dark:bg-stone-800 lg:dark:ring-stone-700/50"
        )}
      >
        <div
          className={cn(
            "flex min-h-(--navbar-height) shrink-0 items-center gap-2 px-2",
            "transition-[min-height] duration-(--menu-duration) ease-out motion-reduce:transition-none",
            "lg:grid lg:grid-cols-[1fr_auto_1fr] lg:px-3"
          )}
        >
          <Link
            href={env.NEXT_PUBLIC_HOME_URL}
            onClick={closeMenu}
            aria-label="Online hjem"
            className="shrink-0 justify-self-start rounded-full bg-background/50 p-0.75"
          >
            <OnlineIcon className="size-10" />
          </Link>

          <MainNavigation isOpen={isMenuOpen} onClose={closeMenu} panelContainer={panelContainer} />

          <div className="ml-auto flex items-center gap-2">
            <div ref={dropdownAnchorRef} className="flex h-full items-center">
              <NavbarDropdownAnchorContext value={dropdownAnchorRef}>
                <ProfileMenu authState={authState} />
              </NavbarDropdownAnchorContext>
            </div>

            {showLoginButton && (
              <Button
                element="a"
                variant="default"
                color="brand"
                size="lg"
                className="group/login size-11 gap-2 rounded-full p-0 text-base font-normal shadow-none! hover:bg-brand! xs:w-auto xs:pr-4 xs:pl-3.5"
                href={createAuthorizeUrl({ returnTo: fullPathname })}
                aria-label="Logg inn"
                icon={
                  <IconLogin2 className="size-5 max-xs:-translate-x-px transition-transform motion-safe:group-hover/login:translate-x-0.5" />
                }
              >
                <Text element="span" className="hidden xs:inline">
                  Logg inn
                </Text>
              </Button>
            )}
          </div>
        </div>

        <div
          ref={panelContainer}
          className={cn(
            "min-h-0 overflow-y-auto overscroll-contain",
            "max-lg:not-empty:mt-3 max-lg:rounded-[calc(var(--radius-xl)+--spacing(5))] max-lg:bg-white max-lg:dark:bg-stone-800",
            isMenuOpen && "max-lg:shadow-lg max-lg:ring-1 max-lg:ring-gray-200 max-lg:dark:ring-stone-700/50"
          )}
        />

        {showDuplicateAccountStrip && (
          <Link
            href="/innstillinger/bruker"
            onClick={closeMenu}
            className="flex items-center justify-center h-6 rounded-t-xs rounded-b-lg bg-red-500 dark:bg-red-600"
          >
            <Stripes
              colorA="bg-red-500 dark:bg-red-600"
              colorB="bg-white/15 dark:bg-white/20"
              animated
              speed="3s"
              className="rounded-t-xs rounded-b-lg h-full"
              childrenContainerClassName="flex gap-1 items-center justify-center h-full"
            >
              <Text element="span" className="text-sm text-white">
                Vi tror du har to kontoer. Trykk her for å koble dem sammen
              </Text>

              <IconArrowUpRight className="size-4 rounded-sm text-white" />
            </Stripes>
          </Link>
        )}
      </header>
    </Popover>
  )
}

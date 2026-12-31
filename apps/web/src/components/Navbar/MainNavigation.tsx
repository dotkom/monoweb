"use client"

import { PopoverInlineContent, PopoverTrigger, Text, cn } from "@dotkomonline/ui"
import { IconChevronDown, IconLayoutGridFilled } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import type { RefObject } from "react"
import { Hamburger } from "./Hamburger"
import styles from "./Navigation.module.css"
import { NavigationCards } from "./NavigationCards"
import { NavigationGroups } from "./NavigationGroups"
import { PRIMARY_LINKS } from "./navigation-links"

const INACTIVE_ICON_STYLE = "text-foreground/40 group-hover/nav:text-inherit group-focus-visible/nav:text-inherit"

interface MainNavigationProps {
  isOpen: boolean
  onClose: () => void
  panelContainer: RefObject<HTMLDivElement | null>
}

export const MainNavigation = ({ isOpen, onClose, panelContainer }: MainNavigationProps) => {
  const pathname = usePathname()
  const buttonStyle = cn(
    styles.item,
    "group/nav flex h-11 items-center gap-2 rounded-lg px-3",
    !isOpen &&
      "lg:text-foreground/55 lg:hover:text-foreground/80 lg:focus-visible:text-foreground/80 lg:aria-[current=page]:text-foreground"
  )

  return (
    <nav aria-label="Hovedmeny" className="flex items-center gap-2 max-lg:order-last">
      {PRIMARY_LINKS.map(({ title, href, icon: Icon, accent }) => (
        <Link
          key={href}
          href={href}
          onClick={onClose}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(buttonStyle, "max-lg:hidden")}
        >
          <Icon
            aria-hidden
            className={cn(
              "size-5",
              accent,
              isOpen || pathname === href ? "text-accent" : INACTIVE_ICON_STYLE,
              isOpen && "motion-safe:transition-colors motion-safe:duration-(--menu-duration)"
            )}
          />
          <Text element="span" className="font-title text-lg font-medium">
            {title}
          </Text>
        </Link>
      ))}

      <PopoverTrigger className={cn(buttonStyle, "justify-center max-lg:w-11 max-lg:rounded-full max-lg:px-0")}>
        <IconLayoutGridFilled aria-hidden className={cn("size-5 max-lg:hidden", !isOpen && INACTIVE_ICON_STYLE)} />
        <Text element="span" size="lg" className="max-lg:hidden">
          Mer
        </Text>
        <IconChevronDown
          aria-hidden
          className={cn(
            "size-4 max-lg:hidden transition-transform duration-(--menu-duration) motion-reduce:transition-none",
            isOpen && "rotate-180"
          )}
        />
        <Text element="span" className="sr-only lg:hidden">
          {isOpen ? "Lukk meny" : "Åpne meny"}
        </Text>
        <Hamburger open={isOpen} className="lg:hidden" />
      </PopoverTrigger>

      <PopoverInlineContent
        container={panelContainer}
        keepMounted={false}
        aria-label="Navigasjon"
        className={cn(
          "grid grid-rows-[1fr] outline-none transition-[grid-template-rows,opacity] duration-(--menu-duration) ease-out motion-reduce:transition-none",
          "data-starting-style:grid-rows-[0fr] data-starting-style:opacity-0 data-closed:grid-rows-[0fr] data-closed:opacity-0"
        )}
      >
        <div className="min-h-0 overflow-clip px-5 lg:px-3">
          <NavigationCards onClose={onClose} />
          <NavigationGroups onClose={onClose} />
        </div>
      </PopoverInlineContent>
    </nav>
  )
}

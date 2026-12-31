"use client"

import { cn, DropdownMenuContent } from "@dotkomonline/ui"
import { type ComponentProps, createContext, type FC, type RefObject, useContext } from "react"
import styles from "./Navigation.module.css"

export const NAVBAR_ICON_TRIGGER_CLASS_NAME = cn(
  styles.item,
  "relative flex size-10 items-center justify-center rounded-full",
  "text-foreground/40 hover:text-foreground/80 focus-visible:text-foreground/80 aria-expanded:text-foreground"
)

/** The part of the navbar the dropdowns are positioned against, instead of their own trigger */
export const NavbarDropdownAnchorContext = createContext<RefObject<HTMLElement | null> | undefined>(undefined)

/** Dropdown content that opens below the navbar, aligned with its right edge */
export const NavbarDropdownContent: FC<ComponentProps<typeof DropdownMenuContent>> = (props) => {
  const anchor = useContext(NavbarDropdownAnchorContext)

  return (
    <DropdownMenuContent
      align="end"
      anchor={anchor}
      sideOffset={11}
      collisionPadding={16}
      positionMethod="fixed"
      {...props}
    />
  )
}

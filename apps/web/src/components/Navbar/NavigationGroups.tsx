import { isExternal } from "@/utils/is-link-external"
import { useIsMobile } from "@/utils/use-is-mobile"
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Text, cn } from "@dotkomonline/ui"
import { IconArrowUpRight, IconChevronDown } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import styles from "./Navigation.module.css"
import { NAVIGATION_GROUPS, type NavigationGroupData } from "./navigation-links"

export const NavigationGroups = ({ onClose }: { onClose: () => void }) => {
  const isMobile = useIsMobile()

  return (
    <div
      className={
        isMobile
          ? "divide-y divide-border/60 pb-2"
          : "grid grid-cols-[repeat(2,max-content)] justify-center gap-x-8 gap-y-4 pb-6 lg:grid-cols-[repeat(4,max-content)] lg:pt-4 xl:gap-x-14"
      }
    >
      {NAVIGATION_GROUPS.map((group) => (
        <NavigationGroup key={group.title} group={group} isMobile={isMobile} onClose={onClose} />
      ))}
    </div>
  )
}

interface NavigationGroupProps {
  group: NavigationGroupData
  isMobile: boolean
  onClose: () => void
}

const NavigationGroup = ({ group, isMobile, onClose }: NavigationGroupProps) => {
  const pathname = usePathname()
  const linkStyle = cn(
    styles.item,
    "group/link flex min-h-11 items-center gap-2 rounded-lg",
    isMobile ? "px-4 font-normal" : "px-2 font-medium"
  )

  const links = (
    <ul>
      {group.links.map(({ title, href, icon: Icon, isDesktopOnly }) => (
        <li key={href} className={cn(isDesktopOnly && "max-lg:hidden")}>
          <Link
            href={href}
            onClick={onClose}
            aria-current={pathname === href ? "page" : undefined}
            className={linkStyle}
          >
            <div
              aria-hidden
              className={cn(
                "shrink-0",
                pathname === href
                  ? "text-blue-500 lg:text-foreground"
                  : "text-muted-foreground/75 group-hover/link:text-foreground group-focus-visible/link:text-foreground"
              )}
            >
              <Icon className="size-5" />
            </div>
            <Text element="span" size="lg">
              {title}
            </Text>
            {isExternal(href) && (
              <IconArrowUpRight
                aria-hidden
                className={cn(
                  styles.externalArrow,
                  "size-4 shrink-0 text-muted-foreground transition-[translate] ease-out"
                )}
              />
            )}
          </Link>
        </li>
      ))}
    </ul>
  )

  if (isMobile) {
    const hasCurrentPage = group.links.some(
      ({ href, isDesktopOnly }) => isDesktopOnly !== true && (pathname === href || pathname.startsWith(`${href}/`))
    )

    return (
      <Collapsible defaultOpen={hasCurrentPage}>
        <CollapsibleTrigger className="flex h-13 w-full items-center justify-between rounded-lg px-4 text-foreground focus-visible:outline-2 focus-visible:outline-neutral-500">
          <Text element="span" size="lg">
            {group.title}
          </Text>
          <IconChevronDown aria-hidden className="size-5" />
        </CollapsibleTrigger>
        <CollapsibleContent className="pb-1">{links}</CollapsibleContent>
      </Collapsible>
    )
  }

  return (
    <div>
      <Text element="h2" size="sm" className="mb-1 py-1 pl-2 text-muted-foreground">
        {group.title}
      </Text>
      {links}
    </div>
  )
}

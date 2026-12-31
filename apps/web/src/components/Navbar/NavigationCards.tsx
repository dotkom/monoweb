import { Text, cn } from "@dotkomonline/ui"
import { IconArrowRight } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import navigationStyles from "./Navigation.module.css"
import styles from "./NavigationCards.module.css"
import { MOBILE_CARDS } from "./navigation-links"

export const NavigationCards = ({ onClose }: { onClose: () => void }) => {
  const pathname = usePathname()

  return (
    <div className="grid grid-cols-[1fr_1fr] gap-2 pt-5 pb-6 sm:grid-cols-3 lg:hidden">
      {MOBILE_CARDS.map(({ title, href, icon: Icon, accent }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          onClick={onClose}
          className={cn(
            "group/card relative isolate h-24 min-w-min overflow-hidden rounded-xl bg-accent/11 p-4 max-sm:last:col-span-full",
            navigationStyles.item,
            styles.card,
            accent
          )}
        >
          <Text element="span" size="lg" className="font-title font-medium">
            {title}
          </Text>
          <IconArrowRight
            aria-hidden
            className="absolute right-4 bottom-4 size-6 text-muted-foreground transition-transform motion-safe:group-hover/card:translate-x-0.5 motion-safe:group-focus-visible/card:translate-x-0.5"
          />
          <Icon
            aria-hidden
            className="pointer-events-none absolute bottom-1 left-2.5 -z-1 size-13 text-accent opacity-16"
          />
        </Link>
      ))}
    </div>
  )
}

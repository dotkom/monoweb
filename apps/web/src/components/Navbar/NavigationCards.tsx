import { Text, cn } from "@dotkomonline/ui"
import { IconArrowRight } from "@tabler/icons-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import navigationStyles from "./Navigation.module.css"
import styles from "./NavigationCards.module.css"
import { MOBILE_CARDS } from "./navigation"

export const NavigationCards = ({ onClose }: { onClose: () => void }) => {
  const pathname = usePathname()

  return (
    <div className="grid grid-cols-[1fr_1fr] gap-2 pt-3 pb-6 sm:grid-cols-3 lg:hidden">
      {MOBILE_CARDS.map(({ title, href, icon: Icon, accent }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          onClick={onClose}
          className={cn("group/card min-w-min rounded-xl p-3", navigationStyles.item, styles.card, accent)}
        >
          <Text element="span" size="lg" className="font-title font-medium">
            {title}
          </Text>
          <IconArrowRight
            aria-hidden
            className="absolute right-3 bottom-3 size-6 text-muted-foreground transition-transform motion-safe:group-hover/card:translate-x-0.5 motion-safe:group-focus-visible/card:translate-x-0.5"
          />
          <Icon aria-hidden className={styles.backgroundIcon} stroke={1.5} />
        </Link>
      ))}
    </div>
  )
}

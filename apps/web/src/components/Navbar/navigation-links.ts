import { MonochromeOnlineIcon } from "@/components/atoms/OnlineIcon"
import { MonochromeVinstraffIcon } from "@/components/atoms/VinstraffIcon"
import {
  IconAffiliateFilled,
  IconArticleFilled,
  IconBoltFilled,
  IconBookFilled,
  IconBriefcaseFilled,
  IconCalendarEventFilled,
  IconCashBanknoteFilled,
  IconFileInvoiceFilled,
  IconLibraryFilled,
  IconMessageFilled,
  IconPuzzleFilled,
  IconReceiptFilled,
  IconSchoolFilled,
  IconSitemapFilled,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

export const PRIMARY_LINKS = [
  {
    title: "Arrangementer",
    href: "/arrangementer",
    icon: IconCalendarEventFilled,
    accent: "[--accent:var(--color-blue-500)]",
  },
  {
    title: "Karriere",
    href: "/karriere",
    icon: IconBriefcaseFilled,
    accent: "[--accent:var(--color-green-500)]",
  },
]

const NEW_STUDENT_LINK = {
  title: "Ny på studiet?",
  href: "/fadderukene",
  icon: IconSchoolFilled,
}

export const MOBILE_CARDS = [
  ...PRIMARY_LINKS,
  {
    ...NEW_STUDENT_LINK,
    accent: "[--accent:var(--color-yellow-500)]",
  },
]

export interface NavigationGroupData {
  title: string
  links: {
    title: string
    href: string
    icon: ComponentType<{ className?: string }>
    isDesktopOnly?: boolean
  }[]
}

export const NAVIGATION_GROUPS: NavigationGroupData[] = [
  {
    title: "Linjeforeningen",
    links: [
      {
        title: "Om oss",
        href: "/om-linjeforeningen",
        icon: IconBoltFilled,
      },
      {
        title: "Komiteer og grupper",
        href: "/grupper",
        icon: IconSitemapFilled,
      },
      {
        title: "Interessegrupper",
        href: "/interessegrupper",
        icon: IconPuzzleFilled,
      },
      {
        title: "Hovedstyret",
        href: "/grupper/hs",
        icon: MonochromeOnlineIcon,
      },
      {
        title: "Wiki",
        href: "https://wiki.online.ntnu.no/",
        icon: IconBookFilled,
      },
    ],
  },
  {
    title: "Publikasjoner",
    links: [
      {
        title: "Artikler",
        href: "/artikler",
        icon: IconArticleFilled,
      },
      {
        title: "Offline",
        href: "/offline",
        icon: IconLibraryFilled,
      },
    ],
  },
  {
    title: "Praktisk",
    links: [
      {
        ...NEW_STUDENT_LINK,
        isDesktopOnly: true,
      },
      {
        title: "Grades.no",
        href: "https://grades.no/",
        icon: IconSchoolFilled,
      },
      {
        title: "Vinstraff",
        href: "https://vinstraff.no/",
        icon: MonochromeVinstraffIcon,
      },
      {
        title: "Refusjon av utlegg",
        href: "https://autobank.online.ntnu.no/",
        icon: IconReceiptFilled,
      },
      {
        title: "Onlines Fond",
        href: "https://onlinefondet.no",
        icon: IconCashBanknoteFilled,
      },
    ],
  },
  {
    title: "For bedrifter",
    links: [
      {
        title: "Samarbeid med Online",
        href: "/for-bedrifter",
        icon: IconAffiliateFilled,
      },
      {
        title: "Interesseskjema",
        href: "/bedrift/interesse",
        icon: IconMessageFilled,
      },
      {
        title: "Fakturaskjema",
        href: "/bedrift/faktura",
        icon: IconFileInvoiceFilled,
      },
    ],
  },
]

import { MonochromeOnlineIcon } from "@/components/atoms/OnlineIcon"
import { MonochromeVinstraffIcon } from "@/components/atoms/VinstraffIcon"
import {
  IconArticle,
  IconBolt,
  IconBook2,
  IconBriefcase,
  IconBuildingBank,
  IconCalendarEvent,
  IconFileInvoice,
  IconFriends,
  IconHeartHandshake,
  IconMessage,
  IconNews,
  IconReceipt,
  IconSchool,
  IconUsers,
} from "@tabler/icons-react"
import type { ComponentType } from "react"

export const PRIMARY_LINKS = [
  {
    title: "Arrangementer",
    href: "/arrangementer",
    icon: IconCalendarEvent,
    accent: "[--accent:var(--color-blue-500)]",
  },
  {
    title: "Karriere",
    href: "/karriere",
    icon: IconBriefcase,
    accent: "[--accent:var(--color-green-500)]",
  },
]

const NEW_STUDENT_LINK = {
  title: "Ny på studiet?",
  href: "/fadderukene",
  icon: IconSchool,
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
        icon: IconBolt,
      },
      {
        title: "Komiteer og grupper",
        href: "/grupper",
        icon: IconUsers,
      },
      {
        title: "Interessegrupper",
        href: "/interessegrupper",
        icon: IconFriends,
      },
      {
        title: "Hovedstyret",
        href: "/grupper/hs",
        icon: MonochromeOnlineIcon,
      },
      {
        title: "Wiki",
        href: "https://wiki.online.ntnu.no/",
        icon: IconBook2,
      },
    ],
  },
  {
    title: "Publikasjoner",
    links: [
      {
        title: "Artikler",
        href: "/artikler",
        icon: IconArticle,
      },
      {
        title: "Offline",
        href: "/offline",
        icon: IconNews,
      },
    ],
  },
  {
    title: "For bedrifter",
    links: [
      {
        title: "Samarbeid med Online",
        href: "/for-bedrifter",
        icon: IconHeartHandshake,
      },
      {
        title: "Interesseskjema",
        href: "/bedrift/interesse",
        icon: IconMessage,
      },
      {
        title: "Fakturaskjema",
        href: "/bedrift/faktura",
        icon: IconFileInvoice,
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
        title: "Onlinefondet",
        href: "https://onlinefondet.no",
        icon: IconBuildingBank,
      },
      {
        title: "Grades",
        href: "https://grades.no/",
        icon: IconSchool,
      },
      {
        title: "Vinstraff",
        href: "https://vinstraff.no/",
        icon: MonochromeVinstraffIcon,
      },
      {
        title: "Refusjon av utlegg",
        href: "https://autobank.online.ntnu.no/",
        icon: IconReceipt,
      },
    ],
  },
]

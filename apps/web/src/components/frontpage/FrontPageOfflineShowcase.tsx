import { Button, Text, Title } from "@dotkomonline/ui"
import type { Offline } from "@dotkomonline/rpc/offline"
import { IconArrowRight } from "@tabler/icons-react"
import { getYear } from "date-fns"
import Image from "next/image"
import { Link } from "@/components/link"
import { OfflineCard } from "../molecules/OfflineCard"
import { coverAccentWashStyle } from "../molecules/OfflineCard/cover-accent"

interface Props {
  offline: Offline
  accentRgb: string | null
}

export const FrontPageOfflineShowcase = ({ offline, accentRgb }: Props) => (
  <>
    <MobileOfflineShowcase offline={offline} accentRgb={accentRgb} />
    <DesktopOfflineShowcase offline={offline} accentRgb={accentRgb} />
  </>
)

const OfflineShowcaseBackdrop = ({ offline }: Pick<Props, "offline">) => (
  <>
    <Image
      src={offline.imageUrl}
      alt=""
      fill
      sizes="100vw"
      className="object-cover scale-125 blur-3xl opacity-80 dark:opacity-70"
    />
    <div className="absolute inset-0 bg-linear-to-r from-background/70 via-background/48 to-background/22 dark:from-neutral-800/80 dark:via-neutral-800/70 dark:to-neutral-800/45" />
    <div className="absolute inset-0 bg-[radial-gradient(circle_at_82%_48%,var(--offline-wash-light),transparent_58%),linear-gradient(135deg,transparent_40%,var(--offline-wash-light))] dark:bg-[radial-gradient(circle_at_82%_48%,var(--offline-wash),transparent_58%),linear-gradient(135deg,transparent_40%,var(--offline-wash))]" />
  </>
)

/** Mobile layout: title and year, the cover, and a link to earlier issues */
const MobileOfflineShowcase = ({ offline, accentRgb }: Props) => (
  <div
    className="relative isolate mx-4 mb-16 overflow-hidden rounded-2xl md:hidden"
    style={coverAccentWashStyle(accentRgb)}
  >
    <OfflineShowcaseBackdrop offline={offline} />
    <div className="relative flex flex-col items-center gap-4 p-6">
      <div className="flex min-w-0 flex-col gap-2 self-stretch">
        <Title className="text-2xl font-semibold">{offline.title}</Title>
        <Title className="text-lg font-bold">{getYear(offline.publishedAt)}</Title>
      </div>

      <div className="w-40 shrink-0">
        <OfflineCard offline={offline} shouldShowTitle={false} accentRgb={accentRgb} />
      </div>

      <Button variant="default" size="lg" element={Link} href="/offline">
        Les tidligere utgaver
      </Button>
    </div>
  </div>
)

const DesktopOfflineShowcase = ({ offline, accentRgb }: Props) => {
  return (
    <div
      className="relative isolate hidden overflow-hidden rounded-2xl md:flex md:flex-row md:items-center md:justify-between md:gap-12 md:p-10"
      style={coverAccentWashStyle(accentRgb)}
    >
      <OfflineShowcaseBackdrop offline={offline} />
      <div className="relative flex min-w-0 max-w-xl flex-col gap-3">
        <Text className="text-sm font-semibold uppercase tracking-wide text-gray-700 dark:text-stone-300">
          Nyeste utgave av Offline · {getYear(offline.publishedAt)}
        </Text>

        <Title className="text-4xl font-bold wrap-break-word">{offline.title}</Title>

        <Text className="text-gray-800 dark:text-stone-200">
          Offline er Onlines eget tidsskrift. Det gis ut to ganger i semesteret og inneholder en fin blanding av
          underholdende og opplysende saker for informatikkstudenter.
        </Text>

        <div className="flex flex-wrap gap-2 pt-2">
          <Button variant="default" size="lg" element="a" href={offline.fileUrl} target="_blank" rel="noreferrer">
            Les utgaven
          </Button>
          <Button
            variant="ghost"
            size="lg"
            element={Link}
            href="/offline"
            iconRight={<IconArrowRight className="size-4" />}
          >
            Tidligere utgaver
          </Button>
        </div>
      </div>

      <div className="relative shrink-0 md:w-48 lg:w-64">
        <OfflineCard offline={offline} shouldShowTitle={false} accentRgb={accentRgb} className="max-w-none" />
      </div>
    </div>
  )
}

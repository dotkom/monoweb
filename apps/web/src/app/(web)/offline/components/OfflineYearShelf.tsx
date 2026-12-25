import { OfflineBookSize, OfflineCard } from "@/components/molecules/OfflineCard"
import { getStoredCoverAccentRgb, mixAccents } from "@/components/molecules/OfflineCard/cover-accent"
import type { Offline } from "@dotkomonline/rpc/offline"
import { Title } from "@dotkomonline/ui"
import type { CSSProperties } from "react"

interface OfflineYearShelfProps {
  year: number
  offlines: Offline[]
  latestOfflineId: string | null
}

export const OfflineYearShelf = ({ year, offlines, latestOfflineId }: OfflineYearShelfProps) => {
  const mixedAccent = mixAccents(offlines.map((offline) => getStoredCoverAccentRgb(offline)))

  return (
    <section
      id={`offline-ar-${year}`}
      className="scroll-mt-40"
      style={
        {
          "--offline-accent": `rgb(${mixedAccent})`,
          "--offline-wash": "color-mix(in srgb, var(--offline-accent) 38%, transparent)",
          "--offline-wash-light": "color-mix(in srgb, var(--offline-accent) 62%, transparent)",
        } as CSSProperties
      }
    >
      <Title element="h2" size="lg" className="mb-5 font-semibold">
        {year}
      </Title>

      <div className="grid grid-cols-1 justify-items-center gap-x-8 gap-y-10 rounded-[1.75rem] border border-black/8 bg-[var(--offline-wash-light)] px-4 py-6 shadow-[inset_0_1px_0_rgb(255_255_255_/_0.35)] sm:grid-cols-2 sm:px-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-10 dark:border-transparent dark:bg-[var(--offline-wash)] dark:shadow-none">
        {offlines.map((offline) => (
          <OfflineCard
            offline={offline}
            size={OfflineBookSize.ARCHIVE}
            accentRgb={getStoredCoverAccentRgb(offline)}
            isLatest={offline.id === latestOfflineId}
            key={offline.id}
          />
        ))}
      </div>
    </section>
  )
}

import { OfflineYearNav } from "@/app/offline/components/OfflineYearNav"
import { OfflineYearShelf } from "@/app/offline/components/OfflineYearShelf"
import { server } from "@/utils/trpc/server"
import type { Offline } from "@dotkomonline/rpc/offline"
import { Text, Title } from "@dotkomonline/ui"
import { IconArrowUpRight } from "@tabler/icons-react"
import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = {
  title: "Offline | Linjeforeningen Online",
  description: "Les Offline, Onlines eget tidsskrift for informatikkstudenter.",
}

const OfflinePage = async () => {
  const offlines = await server.offline.all.query({ take: 1000 })
  const latestOfflineId = offlines[0]?.id ?? null
  const yearGroups = groupOfflinesByYear(offlines)
  const years = yearGroups.map((group) => group.year)

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Title element="h1" className="text-3xl">
            Offline
          </Title>
          <Text className="text-gray-600 dark:text-stone-300">
            Offline er Online sitt eget tidsskrift. Det gis ut to ganger i semesteret og inneholder en fin blanding av
            underholdende og opplysende saker for informatikkstudenter.
          </Text>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-sm text-gray-600 dark:text-stone-300">
          <span>Offline blir utgitt av Redaksjonen.</span>
          <Link
            href="/grupper/redaksjonen"
            className="inline-flex items-center gap-1 font-medium text-blue-600 underline underline-offset-4 transition-colors hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
          >
            <span>Les mer om Redaksjonen her</span>
            <IconArrowUpRight className="size-4" />
          </Link>
        </div>
      </div>

      {yearGroups.length > 0 ? (
        <div className="flex flex-col gap-8">
          <OfflineYearNav years={years} />

          <div className="flex flex-col gap-10">
            {yearGroups.map((group) => (
              <OfflineYearShelf
                year={group.year}
                offlines={group.offlines}
                latestOfflineId={latestOfflineId}
                key={group.year}
              />
            ))}
          </div>
        </div>
      ) : (
        <Text className="text-gray-600 dark:text-stone-300">Ingen utgaver er publisert ennå.</Text>
      )}
    </div>
  )
}

function groupOfflinesByYear(offlines: Offline[]) {
  const offlinesByYear = new Map<number, Offline[]>()

  for (const offline of offlines) {
    const year = offline.publishedAt.getFullYear()
    const yearOfflines = offlinesByYear.get(year)
    if (yearOfflines === undefined) {
      offlinesByYear.set(year, [offline])
    } else {
      yearOfflines.push(offline)
    }
  }

  return [...offlinesByYear.entries()]
    .sort(([yearA], [yearB]) => yearB - yearA)
    .map(([year, yearOfflines]) => ({ year, offlines: yearOfflines }))
}

export default OfflinePage

"use client"

import { Tabs, TabsIndicator, TabsList, TabsTrigger, cn } from "@dotkomonline/ui"
import { useEffect, useState } from "react"

interface OfflineYearNavProps {
  years: number[]
}

const YEAR_NAV_ACTIVE_OFFSET_PX = 200

const getActiveYear = (years: number[]): number | null => {
  let activeYear = years[0] ?? null

  for (const year of years) {
    const section = document.getElementById(`offline-ar-${year}`)
    if (section !== null && section.getBoundingClientRect().top <= YEAR_NAV_ACTIVE_OFFSET_PX) {
      activeYear = year
    }
  }

  return activeYear
}

export const OfflineYearNav = ({ years }: OfflineYearNavProps) => {
  const [activeYear, setActiveYear] = useState<number | null>(years[0] ?? null)

  useEffect(() => {
    const updateActiveYear = () => {
      setActiveYear((currentYear) => {
        const nextYear = getActiveYear(years)
        if (nextYear === null || currentYear === nextYear) {
          return currentYear
        }

        return nextYear
      })
    }

    updateActiveYear()
    window.addEventListener("scroll", updateActiveYear, { passive: true })
    window.addEventListener("resize", updateActiveYear)

    return () => {
      window.removeEventListener("scroll", updateActiveYear)
      window.removeEventListener("resize", updateActiveYear)
    }
  }, [years])

  if (years.length <= 1 || activeYear === null) {
    return null
  }

  return (
    <nav aria-label="Hopp til årgang" className="sticky top-[calc(var(--navbar-height)+1.75rem)] z-30 w-fit max-w-full">
      <Tabs
        value={activeYear}
        onValueChange={(value) => {
          if (typeof value === "number") {
            setActiveYear(value)
          }
        }}
      >
        <TabsList
          className={cn(
            "relative h-auto max-w-full justify-start gap-0.5 overflow-x-auto rounded-full border border-gray-200",
            "bg-gray-100 px-1.5 py-1.5 shadow-sm dark:border-stone-700/30 dark:bg-stone-800"
          )}
        >
          <TabsIndicator
            className={cn(
              "rounded-full bg-blue-100 transition-[left,top,width,height] duration-300 ease-out",
              "dark:bg-[color-mix(in_oklab,var(--color-sky-900)_50%,transparent)]"
            )}
          />
          {years.map((year) => (
            <TabsTrigger
              key={year}
              value={year}
              nativeButton={false}
              render={<a href={`#offline-ar-${year}`}>{year}</a>}
              className={cn(
                "relative z-10 h-8 flex-none rounded-full px-2.5 text-sm font-medium shadow-none",
                "text-gray-700 hover:bg-foreground/8 dark:text-stone-200 dark:hover:bg-white/10",
                "data-active:bg-transparent data-active:text-blue-900 data-active:shadow-none",
                "dark:data-active:bg-transparent dark:data-active:text-sky-100"
              )}
            />
          ))}
        </TabsList>
      </Tabs>
    </nav>
  )
}

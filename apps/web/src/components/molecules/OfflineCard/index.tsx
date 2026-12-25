import { coverAccentWashStyle } from "@/components/molecules/OfflineCard/cover-accent"
import { formatNorwegianDate } from "@/utils/format-date"
import type { Offline } from "@dotkomonline/rpc/offline"
import { Text, cn } from "@dotkomonline/ui"
import { capitalizeFirstLetter } from "@dotkomonline/utils"
import Image from "next/image"

export const OfflineBookSize = {
  MD: "md",
  ARCHIVE: "archive",
} as const

export type OfflineBookSize = (typeof OfflineBookSize)[keyof typeof OfflineBookSize]

const offlineBookSizeClassName: Record<OfflineBookSize, string> = {
  [OfflineBookSize.MD]: "w-36 sm:w-40",
  [OfflineBookSize.ARCHIVE]: "w-full max-w-72 sm:max-w-none",
}

interface OfflineCardProps {
  offline: Offline
  accentRgb: string | null
  shouldShowTitle?: boolean
  isLatest?: boolean
  className?: string
  size?: OfflineBookSize
}

const captionShadowClassName = "dark:[text-shadow:0_0_12px_rgb(0_0_0_/_0.75),0_1px_2px_rgb(0_0_0_/_0.65)]"

export const OfflineCard = ({
  offline,
  accentRgb,
  shouldShowTitle = true,
  isLatest = false,
  className,
  size = OfflineBookSize.MD,
}: OfflineCardProps) => {
  const publishedLabel = capitalizeFirstLetter(formatNorwegianDate(offline.publishedAt, "MMMM yyyy"))

  return (
    <a
      href={offline.fileUrl}
      target="_blank"
      rel="noreferrer"
      className={cn(
        "group/offline-book flex w-full flex-col items-center gap-3 text-wrap outline-none",
        "focus-visible:ring-2 focus-visible:ring-brand/60 focus-visible:ring-offset-2 rounded-md",
        className
      )}
    >
      <div className={cn("relative isolate", offlineBookSizeClassName[size])} style={coverAccentWashStyle(accentRgb)}>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-2 bottom-1 h-8 rounded-full opacity-20 blur-2xl dark:-bottom-2 dark:opacity-100"
          style={{ background: "color-mix(in srgb, var(--offline-accent) 62%, transparent)" }}
        />

        <div className="relative perspective-[1000px]">
          <div
            aria-hidden
            className="absolute inset-0 rounded-r-md rounded-l-[3px] bg-[#efe6d8] shadow-[inset_14px_0_18px_-12px_rgb(0_0_0_/_0.38)] dark:bg-[#3d3832]"
          />

          <div
            className={cn(
              "relative z-10 origin-left overflow-hidden rounded-r-md rounded-l-[3px] shadow-md",
              "[transform-style:preserve-3d] transition-[transform,box-shadow] duration-[600ms] ease-in-out",
              "hover:rotate-y-[-26deg] hover:shadow-[10px_16px_24px_-14px_rgb(0_0_0_/_0.55)]",
              "group-hover/offline-book:rotate-y-[-26deg] group-hover/offline-book:shadow-[10px_16px_24px_-14px_rgb(0_0_0_/_0.55)]",
              "group-focus-visible/offline-book:rotate-y-[-26deg] group-focus-visible/offline-book:shadow-[10px_16px_24px_-14px_rgb(0_0_0_/_0.55)]",
              "motion-reduce:transition-none motion-reduce:hover:rotate-y-0 motion-reduce:group-hover/offline-book:rotate-y-0"
            )}
          >
            <Image
              src={offline.imageUrl}
              alt={offline.title}
              width={640}
              height={826}
              className="relative z-10 block h-auto w-full object-cover [backface-visibility:hidden]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 z-20 w-2 bg-linear-to-r from-black/35 via-black/10 to-transparent"
            />
          </div>
        </div>
      </div>

      {shouldShowTitle && (
        <div className="flex w-full max-w-64 flex-col items-center gap-0.5 px-1 text-center">
          {isLatest && (
            <Text
              className={cn(
                "text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-black dark:text-stone-200",
                captionShadowClassName
              )}
            >
              Nyeste
            </Text>
          )}
          <Text className={cn("text-sm font-semibold text-black dark:text-white", captionShadowClassName)}>
            {offline.title}
          </Text>
          <Text className={cn("text-xs font-medium text-black dark:text-stone-100", captionShadowClassName)}>
            {publishedLabel}
          </Text>
        </div>
      )}
    </a>
  )
}

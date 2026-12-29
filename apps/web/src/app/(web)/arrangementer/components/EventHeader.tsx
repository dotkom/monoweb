"use client"

import { PlaceHolderImage } from "@/components/atoms/PlaceHolderImage"
import type { Event } from "@dotkomonline/rpc/event"
import { Button, Tilt, Title, cn } from "@dotkomonline/ui"
import { IconArrowsDiagonal, IconArrowsDiagonalMinimize2 } from "@tabler/icons-react"
import { type FC, useCallback, useState } from "react"

const BANNER_ASPECT_RATIO = 24 / 9
const ASPECT_RATIO_TOLERANCE = 0.05

interface Props {
  event: Event
  smallTitle?: boolean
}

export const EventHeader: FC<Props> = ({ event, smallTitle = false }) => {
  const [showFullImage, setShowFullImage] = useState(true)
  const [canToggleImageFit, setCanToggleImageFit] = useState(false)

  const { imageUrl } = event
  const hasImage = imageUrl !== null && imageUrl !== ""

  // A cached image may have loaded before React attached the load handler.
  const checkAspectRatio = useCallback((image: HTMLImageElement | null) => {
    if (image === null || image.naturalHeight === 0) {
      return
    }

    const aspectRatio = image.naturalWidth / image.naturalHeight
    setCanToggleImageFit(Math.abs(aspectRatio - BANNER_ASPECT_RATIO) >= ASPECT_RATIO_TOLERANCE)
  }, [])

  return (
    <section className="flex flex-col gap-8">
      <div className="grid grid-cols-1 grid-rows-1 place-items-center w-full min-h-0 aspect-video md:aspect-24/9 rounded-xl bg-(--event-banner-surface) [container-type:size]">
        <Tilt
          scale={1}
          tiltMaxAngleX={0.25}
          tiltMaxAngleY={0.25}
          glareMaxOpacity={0.1}
          glareBorderRadius="var(--radius-xl)"
          className={cn(
            "group relative overflow-hidden rounded-xl shadow-(--event-banner-shadow)",
            hasImage && showFullImage ? "size-fit max-w-full" : "size-full"
          )}
        >
          {hasImage ? (
            // biome-ignore lint/performance/noImgElement: unoptimized next/image crashes iOS Safari (#3062)
            <img
              ref={checkAspectRatio}
              src={imageUrl}
              alt={event.title}
              className={cn(
                "rounded-xl will-change-transform transition-transform duration-500 ease-out",
                showFullImage ? "max-h-[100cqh] object-contain" : "size-full object-cover"
              )}
              onLoad={(loadEvent) => checkAspectRatio(loadEvent.currentTarget)}
              loading="eager"
            />
          ) : (
            <div className="w-full h-full rounded-xl overflow-hidden flex items-center justify-center">
              <PlaceHolderImage
                width={16}
                height={9}
                variant={event.type}
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
          )}

          {hasImage && canToggleImageFit && (
            <div className="absolute right-3 top-3 z-10 hidden opacity-0 transition-opacity duration-200 md:block md:group-hover:opacity-100">
              <Button
                variant="default"
                className="p-2 rounded-md bg-black/40 text-white hover:bg-black/50 dark:bg-black/40 dark:hover:bg-black/50"
                onClick={() => setShowFullImage((isFullImageVisible) => !isFullImageVisible)}
                aria-label={showFullImage ? "Fyll rammen" : "Se hele bildet"}
              >
                {showFullImage ? (
                  <IconArrowsDiagonal className="size-5" />
                ) : (
                  <IconArrowsDiagonalMinimize2 className="size-5" />
                )}
              </Button>
            </div>
          )}
        </Tilt>
      </div>

      <div className="flex flex-col gap-2 md:flex-row md:gap-4 md:items-center">
        <Title
          element="h1"
          title={event.title}
          className={cn(
            "text-3xl sm:line-clamp-3 leading-snug text-(color:--event-title-foreground)",
            !smallTitle && "sm:text-4xl"
          )}
        >
          {event.title}
        </Title>
      </div>
    </section>
  )
}

export const SkeletonEventHeader = () => (
  <div className="flex flex-col gap-8">
    <div className="w-full rounded-xl aspect-video md:aspect-24/9 bg-gray-300 dark:bg-stone-600 animate-pulse" />
    <div className="w-1/2 h-10 rounded-full bg-gray-300 dark:bg-stone-600 animate-pulse" />
  </div>
)

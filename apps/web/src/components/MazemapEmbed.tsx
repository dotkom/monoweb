"use client"

import { Text } from "@dotkomonline/ui"
import Script from "next/script"
import { useEffect, useId, useRef, useState } from "react"

const MAZEMAP_SDK_URL = "https://api.mazemap.com/js/v3.0.9"

const MAP_LOAD_TIMEOUT_MS = 20_000

type Room = {
  properties: {
    zLevel: number
    campusId?: number
  }
  geometry: {
    type: string
  }
}
type Coordinates = { lng: number; lat: number }
type PreviewMap = {
  on(event: string, callback: () => void): void
  resize(): void
  remove(): void
}

// The preview uses this subset of the MazeMap SDK.
type MazemapSdk = {
  Data: { getPoi(id: number): Promise<Room> }
  Util: { getPoiLngLat(room: Room): Coordinates }
  Map: new (options: {
    campuses: number
    container: HTMLElement
    center: Coordinates
    zoom: number
    zLevel: number
    zLevelControl: boolean
    interactive: boolean
  }) => PreviewMap
  Highlighter: new (
    map: PreviewMap,
    options: { showOutline: boolean; showFill: boolean }
  ) => { highlight(room: Room): void }
  MazeMarker: new (options: {
    color: string
    zLevel: number
  }) => {
    setLngLat(coordinates: Coordinates): { addTo(map: PreviewMap): void }
  }
}

interface MazemapEmbedProps {
  room: {
    poiId: string
    campusId: number | null
  }
  roomName: string
}

export const MazemapEmbed = ({ room, roomName }: MazemapEmbedProps) => {
  const { poiId, campusId } = room
  const scriptId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const [isSdkReady, setIsSdkReady] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [hasError, setHasError] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    const sdk = (window as Window & { Mazemap?: MazemapSdk }).Mazemap

    if (!isSdkReady || container === null || sdk === undefined) {
      return
    }

    setIsLoading(true)
    setHasError(false)
    const loadingTimeout = window.setTimeout(() => {
      setHasError(true)
    }, MAP_LOAD_TIMEOUT_MS)
    let isDisposed = false
    let map: PreviewMap | null = null
    const resizeObserver = new ResizeObserver(() => {
      map?.resize()
    })
    resizeObserver.observe(container)

    async function initializeMap(sdk: MazemapSdk, container: HTMLElement) {
      try {
        const room = await sdk.Data.getPoi(Number(poiId))

        if (isDisposed) {
          return
        }

        const resolvedCampusId = campusId ?? room.properties.campusId

        if (resolvedCampusId === undefined || !Number.isSafeInteger(resolvedCampusId) || resolvedCampusId <= 0) {
          throw new Error("The room has no valid campus ID")
        }

        const center = sdk.Util.getPoiLngLat(room)
        const previewMap = new sdk.Map({
          campuses: resolvedCampusId,
          container,
          center,
          zoom: 18,
          zLevel: room.properties.zLevel,
          zLevelControl: false,
          interactive: false,
        })
        map = previewMap
        previewMap.on("load", () => {
          if (isDisposed) {
            return
          }

          if (room.geometry.type === "Polygon" || room.geometry.type === "MultiPolygon") {
            new sdk.Highlighter(previewMap, { showOutline: true, showFill: true }).highlight(room)
          } else {
            new sdk.MazeMarker({ color: "#2563eb", zLevel: room.properties.zLevel }).setLngLat(center).addTo(previewMap)
          }

          window.clearTimeout(loadingTimeout)
          setHasError(false)
          setIsLoading(false)
        })
      } catch {
        if (!isDisposed) {
          window.clearTimeout(loadingTimeout)
          setHasError(true)
        }
      }
    }

    void initializeMap(sdk, container)

    return () => {
      isDisposed = true
      window.clearTimeout(loadingTimeout)
      resizeObserver.disconnect()
      map?.remove()
    }
  }, [isSdkReady, poiId, campusId])

  return (
    <>
      <link rel="stylesheet" href={`${MAZEMAP_SDK_URL}/mazemap.min.css`} />
      {/* Next shares the script download. Each map needs its own load callback while the download is in progress. */}
      <Script
        id={scriptId}
        src={`${MAZEMAP_SDK_URL}/mazemap.min.js`}
        onLoad={() => setIsSdkReady(true)}
        onReady={() => setIsSdkReady(true)}
        onError={() => setHasError(true)}
      />
      <div className="isolate flex min-w-0 flex-col overflow-hidden rounded-xl bg-muted">
        <Text
          aria-hidden
          className="pointer-events-none relative z-10 break-words px-3 pt-2 font-medium text-foreground"
        >
          <span className="absolute inset-x-0 top-0 -bottom-10 -z-10 bg-background mask-[linear-gradient(to_bottom,black_calc(100%-2.5rem),transparent)]" />
          {roomName}
        </Text>
        <div className="relative isolate -mt-4 min-h-36 grow">
          {/* We give the container explicit dimensions because MazeMap applies relative positioning. */}
          <div className="absolute inset-0" role="img" aria-label={`Kart: ${roomName}`}>
            <div ref={containerRef} className="h-full w-full" />
          </div>
          {(isLoading || hasError) && (
            <Text
              size="sm"
              role="status"
              className="absolute inset-0 grid place-items-center bg-muted p-4 text-center text-muted-foreground"
            >
              {hasError ? "Kunne ikke laste kartet. Bruk lenken til veibeskrivelsen." : "Laster kart…"}
            </Text>
          )}
        </div>
      </div>
    </>
  )
}

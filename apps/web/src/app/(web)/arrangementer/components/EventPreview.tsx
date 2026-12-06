"use client"

import { EventListItem } from "@/components/molecules/EventListItem/EventListItem"
import { EventPreviewContext, type PreviewEvent } from "@/components/molecules/EventListItem/EventPreviewLink"
import { env } from "@/env"
import { useTRPC } from "@/utils/trpc/client"
import { useAuthenticatedUser } from "@/utils/use-authenticated-user"
import { useCopyToClipboard } from "@/utils/use-copy-to-clipboard"
import {
  Button,
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  ScrollArea,
  Text,
  Title,
  cn,
} from "@dotkomonline/ui"
import { createAbsoluteEventPageUrl, createEventPageUrl, createEventSlug } from "@dotkomonline/utils"
import { IconCheck, IconChevronsRight, IconCopy, IconMaximize } from "@tabler/icons-react"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { type PropsWithChildren, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { AttendanceCard } from "./AttendanceCard/AttendanceCard"
import { EventDescription } from "./EventDescription"
import { EventDetailsFooter } from "./EventDetailsFooter"
import { EventHeader, SkeletonEventHeader } from "./EventHeader"
import { EventSubheader } from "./EventSubheader"
import { LocationBox } from "./TimeLocationBox/LocationBox"
import { TimeBox } from "./TimeLocationBox/TimeBox"
import { EventTurnstileProvider } from "./EventTurnstileProvider"
import type { EventListSubscription } from "../hooks/useEventListSubscription"

const eventPreviewSearchKeys = ["event", "id"] as const

// Filter changes scroll the list back under the sticky toolbar. The preview params are not a filter change.
export function eventListScrollKey(search: string) {
  const params = new URLSearchParams(search)

  for (const key of eventPreviewSearchKeys) {
    params.delete(key)
  }

  return params.toString()
}

function writeEventPreviewSearch(event: PreviewEvent) {
  const url = new URL(window.location.href)
  const slug = event.title !== "" ? createEventSlug(event.title) : "arrangement"

  url.searchParams.set("event", slug)
  url.searchParams.set("id", event.id)

  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`)
}

function removeEventPreviewSearch() {
  const url = new URL(window.location.href)

  for (const key of eventPreviewSearchKeys) {
    url.searchParams.delete(key)
  }

  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`)
}

export function EventPreview({
  children,
  className,
  listSubscription = null,
}: PropsWithChildren<{
  className?: string
  listSubscription?: EventListSubscription | null
}>) {
  const searchParams = useSearchParams()
  const selectedEventId = searchParams.get("id")
  const [displayedEvent, setDisplayedEvent] = useState<PreviewEvent | null>(null)
  const [isPreviewClosing, setIsPreviewClosing] = useState(false)
  const [isDesktop, setIsDesktop] = useState(false)

  const { icon, copy } = useCopyToClipboard()

  const triggerRef = useRef<HTMLAnchorElement | null>(null)
  const drawerRef = useRef<HTMLDivElement | null>(null)

  const isPreviewOpen =
    isDesktop &&
    isPreviewClosing === false &&
    displayedEvent !== null &&
    selectedEventId !== null &&
    displayedEvent.id === selectedEventId

  const showFetchedPreview = useCallback((event: PreviewEvent) => {
    setDisplayedEvent(event)
    setIsPreviewClosing(false)
  }, [])

  const openPreview = useCallback((event: PreviewEvent, trigger: HTMLAnchorElement) => {
    if (trigger.closest('[data-slot="drawer-content"]') === null) {
      triggerRef.current = trigger
    }

    writeEventPreviewSearch(event)
    setDisplayedEvent(event)
    setIsPreviewClosing(false)
  }, [])

  useEffect(() => {
    if (selectedEventId === null) {
      setIsPreviewClosing(false)
    }
  }, [selectedEventId])

  useLayoutEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)")

    const update = () => {
      setIsDesktop(desktop.matches)
    }

    update()

    desktop.addEventListener("change", update)

    return () => {
      desktop.removeEventListener("change", update)
    }
  }, [])

  function handlePreviewOpenChange(open: boolean) {
    if (open) {
      return
    }

    setIsPreviewClosing(true)
    removeEventPreviewSearch()
  }

  function getFinalFocus() {
    const activeElement = document.activeElement
    const isInsideDrawer = drawerRef.current?.contains(activeElement)

    // Closing takes time. Preserve focus if the user has already moved to another control.
    if (activeElement !== null && activeElement !== document.body && !isInsideDrawer) {
      return false
    }

    return triggerRef.current
  }

  const needsPreviewFromUrl =
    selectedEventId !== null && (displayedEvent === null || displayedEvent.id !== selectedEventId)

  return (
    <EventTurnstileProvider backgroundEnabled={isPreviewOpen === false}>
      <EventPreviewContext.Provider value={openPreview}>
        <div className={className}>{children}</div>
        {needsPreviewFromUrl && <EventPreviewFromUrl eventId={selectedEventId} onLoaded={showFetchedPreview} />}
        <Drawer
          swipeDirection="right"
          open={isPreviewOpen}
          onOpenChange={handlePreviewOpenChange}
          onOpenChangeComplete={(open) => {
            if (open) {
              return
            }

            setDisplayedEvent((current) => {
              // A newer preview can open before the previous close animation finishes.
              if (current !== null && new URL(window.location.href).searchParams.get("id") === current.id) {
                return current
              }

              return null
            })
          }}
        >
          <DrawerContent
            ref={drawerRef}
            aria-describedby={undefined}
            showOverlay={isPreviewOpen}
            style={isPreviewOpen ? undefined : { pointerEvents: "none" }}
            overlayClassName="bg-black/20 dark:bg-black/50 supports-backdrop-filter:backdrop-blur-none"
            className={cn(
              "overflow-hidden border border-field-border shadow-xl text-base [--drawer-inset:1rem]",
              "data-[swipe-direction=right]:inset-y-4",
              "data-[swipe-direction=right]:right-4",
              "data-[swipe-direction=right]:rounded-xl",
              "data-[swipe-direction=right]:w-[min(--spacing(152),60vw)]",
              "data-[swipe-direction=right]:sm:max-w-none"
            )}
            finalFocus={getFinalFocus}
          >
            <DrawerHeader className="shrink-0 border-b border-field-border">
              <DrawerTitle className="sr-only">{displayedEvent?.title ?? "Arrangement"}</DrawerTitle>

              <div className="flex flex-row items-center gap-5">
                <DrawerClose render={<Button variant="ghost" size="icon" aria-label="Lukk arrangement" />}>
                  <IconChevronsRight className="size-5" />
                </DrawerClose>

                <div className="flex flex-row items-center gap-2">
                  {displayedEvent !== null && (
                    <Button
                      onClick={() => {
                        const eventUrl = createAbsoluteEventPageUrl(
                          env.NEXT_PUBLIC_ORIGIN,
                          displayedEvent.id,
                          displayedEvent.title
                        )

                        void copy(eventUrl)
                      }}
                    >
                      {icon === "check" ? <IconCheck className="size-4" /> : <IconCopy className="size-4" />}
                      Kopier lenke
                    </Button>
                  )}

                  {displayedEvent !== null && (
                    <Button element={Link} href={createEventPageUrl(displayedEvent.id, displayedEvent.title)}>
                      <IconMaximize className="size-4" />
                      Åpne arrangementsiden
                    </Button>
                  )}
                </div>
              </div>
            </DrawerHeader>

            <ScrollArea.Root
              key={displayedEvent?.id}
              data-base-ui-swipe-ignore
              className="relative min-h-0 min-w-0 flex-1 overflow-hidden"
            >
              <ScrollArea.Viewport className="absolute inset-0 overscroll-contain">
                <ScrollArea.Content style={{ minWidth: 0 }} className="w-full max-w-full p-4">
                  {displayedEvent !== null && (
                    <EventPreviewDetails
                      key={displayedEvent.id}
                      eventId={displayedEvent.id}
                      enableTurnstile={isPreviewOpen}
                      listSubscription={listSubscription}
                    />
                  )}
                </ScrollArea.Content>
              </ScrollArea.Viewport>

              <ScrollArea.Scrollbar orientation="vertical" className="w-2.5 p-0.5">
                <ScrollArea.Thumb className="w-full rounded-full bg-gray-400/30 hover:bg-gray-400 dark:bg-stone-700 dark:hover:bg-stone-500 transition-colors" />
              </ScrollArea.Scrollbar>
            </ScrollArea.Root>
          </DrawerContent>
        </Drawer>
      </EventPreviewContext.Provider>
    </EventTurnstileProvider>
  )
}

function EventPreviewFromUrl({ eventId, onLoaded }: { eventId: string; onLoaded: (event: PreviewEvent) => void }) {
  const trpc = useTRPC()
  const eventQuery = useQuery(trpc.event.find.queryOptions(eventId))
  const event = eventQuery.data?.event

  useEffect(() => {
    if (event == null || event.id !== eventId) {
      return
    }

    onLoaded({ id: event.id, title: event.title })
  }, [event, eventId, onLoaded])

  return null
}

function EventPreviewDetails({
  eventId,
  enableTurnstile,
  listSubscription,
}: {
  eventId: string
  enableTurnstile: boolean
  listSubscription: EventListSubscription | null
}) {
  const trpc = useTRPC()
  const { dbUser } = useAuthenticatedUser()

  const eventQuery = useQuery(trpc.event.find.queryOptions(eventId))

  const { data: parent = null } = useQuery(trpc.event.findParentEvent.queryOptions({ eventId }))

  const { data: isOrganizer } = useQuery({
    ...trpc.event.isOrganizer.queryOptions({ eventId }),
    enabled: dbUser !== null,
  })

  const { data: isAdmin } = useQuery({
    ...trpc.user.isAdmin.queryOptions(),
    enabled: dbUser !== null,
  })

  if (eventQuery.isLoading === true) {
    return <SkeletonEventHeader />
  }

  if (eventQuery.isError === true) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <Text>Kunne ikke laste arrangementet.</Text>
        <Button variant="outline" onClick={() => void eventQuery.refetch()}>
          Prøv igjen
        </Button>
      </div>
    )
  }

  const eventDetail = eventQuery.data ?? null

  if (eventDetail === null) {
    return <Text>Arrangementet finnes ikke eller er ikke tilgjengelig.</Text>
  }

  const { event, attendance } = eventDetail

  const bulkSubscription =
    attendance !== null && listSubscription?.attendanceIds.includes(attendance.id) ? listSubscription : undefined

  const showAttendanceCard = attendance !== null
  const showDescription = event.description !== ""

  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-8 mb-17">
      <div className="flex min-w-0 flex-col gap-8">
        <div className="flex min-w-0 flex-col gap-4">
          <EventHeader event={event} smallTitle />
          <EventSubheader
            event={event}
            isCalendarButtonVisible={attendance === null}
            showAdminLink={isOrganizer === true || isAdmin === true}
          />
        </div>

        <section aria-label="Arrangementsinformasjon" className="flex flex-col gap-4">
          {parent !== null && (
            <div className="rounded-xl border border-field-border p-3">
              <Title element="h2" size="sm">
                Arrangementet er en del av
              </Title>
              <EventListItem event={parent.event} attendance={parent.attendance} userId={dbUser?.id} />
            </div>
          )}

          <div className="grid min-w-0 grid-cols-2 items-start gap-4">
            <TimeBox event={event} />
            <LocationBox event={event} />
          </div>
        </section>
      </div>

      {showDescription && (
        <EventDescription description={event.description} collapse={showAttendanceCard ? "all" : undefined} />
      )}

      {showAttendanceCard && (
        <div className="w-112 max-w-full self-center">
          <AttendanceCard
            initialAttendance={attendance}
            initialRegistrationAvailability={null}
            parentEvent={parent?.event ?? null}
            user={dbUser}
            event={event}
            enableTurnstile={enableTurnstile}
            deferTurnstile
            bulkSubscription={bulkSubscription}
          />
        </div>
      )}

      <EventDetailsFooter event={event} />
    </div>
  )
}

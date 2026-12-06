// @vitest-environment jsdom

import React, { act, type ComponentProps } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { EventPreviewLink } from "@/components/molecules/EventListItem/EventPreviewLink"
import { EventPreview } from "./EventPreview"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@dotkomonline/ui"
import type { EventListSubscription } from "../hooks/useEventListSubscription"
import { TicketButton } from "./AttendanceCard/TicketButton"
import { EventRulesButton } from "./EventRulesDialog"
import { PaymentExplanationDialogContent } from "./AttendanceCard/PaymentExplanationDialog"
import { createMockAttendee } from "../../../../../.ladle/fixtures/attendance"

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  attendance: vi.fn(),
  refetch: vi.fn(),
  time: vi.fn(),
  copy: vi.fn(),
}))

vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => <a {...props} /> }))

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}))

vi.mock("@/env", () => ({ env: { NEXT_PUBLIC_ORIGIN: "https://online.test" } }))

vi.mock("@/utils/use-copy-to-clipboard", () => ({ useCopyToClipboard: () => ({ icon: "copy", copy: mocks.copy }) }))

vi.mock("@/utils/use-authenticated-user", () => ({ useAuthenticatedUser: () => ({ dbUser: null }) }))

vi.mock("@/utils/trpc/client", () => ({
  useTRPC: () => ({
    event: {
      find: { queryOptions: (id: string) => ({ queryKey: ["event", id] }) },
      findParentEvent: { queryOptions: () => ({ queryKey: ["parent"] }) },
      isOrganizer: { queryOptions: () => ({ queryKey: ["organizer"] }) },
    },
    user: { isAdmin: { queryOptions: () => ({ queryKey: ["admin"] }) } },
  }),
}))

vi.mock("@tanstack/react-query", () => ({ useQuery: mocks.query }))

vi.mock("@dotkomonline/ui", async () => {
  const drawer = await import("@dotkomonline/ui/components/drawer")
  const scrollArea = await import("../../../../../../../packages/ui/src/atoms/ScrollArea/ScrollArea")
  const dialog = await import("../../../../../../../packages/ui/src/molecules/Dialog/Dialog")
  const popover = await import("../../../../../../../packages/ui/src/atoms/Popover/Popover")
  const tooltip = await import("../../../../../../../packages/ui/src/atoms/Tooltip/Tooltip")
  const { cn } = await import("@dotkomonline/ui/lib/utils")

  return {
    ...drawer,
    ...scrollArea,
    ...dialog,
    ...tooltip,
    ...popover,
    cn,
    ReadMore: ({ children }: React.PropsWithChildren) => <>{children}</>,
    Button: ({
      element: Element = "button",
      variant: _variant,
      size: _size,
      ...props
    }: ComponentProps<"button"> & {
      element?: React.ElementType
      variant?: string
      size?: string
    }) => <Element {...props} />,
    Text: (props: ComponentProps<"p">) => <p {...props} />,
    Title: ({
      element: Element = "h2",
      size: _size,
      ...props
    }: ComponentProps<"h2"> & {
      element?: React.ElementType
      size?: string
    }) => <Element {...props} />,
  }
})

vi.mock("@/components/molecules/EventListItem/EventListItem", () => ({ EventListItem: () => <div>Parent</div> }))

vi.mock("./EventHeader", () => ({
  EventHeader: () => <div data-section="header">Header</div>,
  SkeletonEventHeader: () => <div>Loading</div>,
}))

vi.mock("./TimeLocationBox/TimeBox", () => ({
  TimeBox: (props: unknown) => {
    mocks.time(props)

    return <div data-section="time">Time</div>
  },
}))

vi.mock("./TimeLocationBox/LocationBox", () => ({ LocationBox: () => <div data-section="location">Location</div> }))

vi.mock("./OrganizerList", () => ({ OrganizerList: () => <div data-section="organizer">Organizer</div> }))

vi.mock("./EventCalendarButton", () => ({
  EventCalendarButton: () => <button type="button">Legg til i kalender</button>,
}))

vi.mock("./EventDescription", () => ({ EventDescription: () => <div data-section="description">Description</div> }))
vi.mock("@/components/PenaltyRules/PenaltyRules", () => ({ PenaltyRules: () => <div>Prikkeregler detaljer</div> }))

vi.mock("./AttendanceCard/AttendanceCard", () => ({
  AttendanceCard: (props: unknown) => {
    mocks.attendance(props)
    const [attendeeListOpen, setAttendeeListOpen] = React.useState(false)

    return (
      <div data-section="attendance">
        Attendance
        <Dialog open={attendeeListOpen} onOpenChange={setAttendeeListOpen}>
          <DialogTrigger>Vis påmeldte</DialogTrigger>
          <DialogContent>
            <DialogTitle>Påmeldingsliste</DialogTitle>
            <section aria-label="Påmeldte" style={{ maxHeight: 200, overflowY: "auto" }}>
              {Array.from({ length: 80 }, (_, index) => `Attendee ${index + 1}`).map((name) => (
                <div key={name}>{name}</div>
              ))}
            </section>
            <DialogClose>Lukk påmeldingsliste</DialogClose>
          </DialogContent>
        </Dialog>
        <TicketButton attendee={createMockAttendee()} />
        <EventRulesButton />
        <Dialog>
          <DialogTrigger>Hvordan virker betaling?</DialogTrigger>
          <PaymentExplanationDialogContent />
        </Dialog>
      </div>
    )
  },
}))

const event = {
  id: "event-one",
  title: "Testevent",
  description: "Details",
  hostingGroups: [{ slug: "dotkom" }],
  companies: [],
}

let eventQuery: {
  data: { event: typeof event; attendance: { id: string } | null } | null
  isLoading: boolean
  isError: boolean
}
let container: HTMLDivElement
let root: Root
let desktop: MediaQueryList
let resize: (() => void) | undefined

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal("React", React)
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", true)
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    value: () => [],
  })
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  vi.spyOn(window, "scrollTo").mockImplementation(() => {})
  Object.defineProperty(Element.prototype, "getAnimations", { configurable: true, value: () => [] })
  desktop = {
    matches: true,
    addEventListener: vi.fn((_type, listener) => {
      resize = listener
    }),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => desktop)
  )
  resize = undefined
  eventQuery = { data: { event, attendance: { id: "attendance-one" } }, isLoading: false, isError: false }
  mocks.query.mockImplementation(({ queryKey }: { queryKey: string[] }) =>
    queryKey[0] === "event" ? { ...eventQuery, refetch: mocks.refetch } : { data: null }
  )
  window.history.replaceState(null, "", "/arrangementer")
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
})

afterEach(async () => {
  vi.useRealTimers()
  await act(async () => root.unmount())
  container.remove()
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, "getAnimations")
})

async function renderPreview(nextEvent?: typeof event, listSubscription?: EventListSubscription) {
  await act(async () => {
    root.render(
      <EventPreview listSubscription={listSubscription}>
        <EventPreviewLink event={event} href="/arrangementer/testevent/event-one">
          Testevent
        </EventPreviewLink>
        {nextEvent !== undefined && (
          <EventPreviewLink event={nextEvent} href="/arrangementer/next-event/event-two">
            Next event
          </EventPreviewLink>
        )}
      </EventPreview>
    )
  })

  return container.querySelector("a") as HTMLAnchorElement
}

describe("desktop event preview", () => {
  it("passes the list subscription to its attendance card", async () => {
    const subscription = { attendanceIds: ["attendance-one"], isConnected: true }
    const link = await renderPreview(undefined, subscription)
    await act(async () => link.click())

    expect(mocks.attendance).toHaveBeenLastCalledWith(expect.objectContaining({ bulkSubscription: subscription }))
  })

  it("opens a side drawer with ordered details and a dimmed backdrop without blur", async () => {
    const link = await renderPreview()
    expect(mocks.query).not.toHaveBeenCalled()
    link.focus()
    await act(async () => link.click())

    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute("data-swipe-direction")).toBe("right")
    expect(dialog?.className).toContain("data-[swipe-direction=right]:w-[min(--spacing(152),60vw)]")
    expect(dialog?.className).toContain("data-[swipe-direction=right]:inset-y-4")
    expect(dialog?.className).toContain("data-[swipe-direction=right]:right-4")
    expect(dialog?.className).not.toContain("data-[swipe-direction=right]:inset-y-0")
    expect(
      Array.from(dialog?.querySelectorAll("[data-section]") ?? [], (section) => section.getAttribute("data-section"))
    ).toEqual(["header", "organizer", "time", "location", "description", "attendance"])
    expect(mocks.attendance).toHaveBeenCalledWith(
      expect.objectContaining({ initialAttendance: { id: "attendance-one" }, deferTurnstile: true })
    )
    const overlay = document.querySelector('[data-slot="drawer-overlay"]')
    expect(overlay?.className).toContain("bg-black/20")
    expect(overlay?.className).toContain("dark:bg-black/50")
    expect(overlay?.className).toContain("supports-backdrop-filter:backdrop-blur-none")
    expect(overlay?.className).not.toContain("backdrop-blur-xs")
    expect(dialog?.querySelector('a[href="/arrangementer/testevent/event-one"]')).not.toBeNull()
  })

  it("omits attendance when there is none and offers adding the event to a calendar", async () => {
    eventQuery.data = { event, attendance: null }
    const link = await renderPreview()
    await act(async () => link.click())
    expect(document.querySelector('[data-section="attendance"]')).toBeNull()
    expect(document.querySelector('[data-section="description"]')).not.toBeNull()
    const calendarButton = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Legg til i kalender"
    )

    expect(calendarButton).toBeDefined()
  })

  it("starts the entrance transition each time the preview opens", async () => {
    const link = await renderPreview()

    for (let attempt = 0; attempt < 2; attempt += 1) {
      let didSeeStartingStyle = false
      const observer = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === "attributes" && record.attributeName === "data-starting-style") {
            if ((record.target as Element).hasAttribute("data-starting-style")) {
              didSeeStartingStyle = true
            }
          }

          for (const node of record.addedNodes) {
            if (node instanceof Element && node.matches('[data-slot="drawer-content"][data-starting-style]')) {
              didSeeStartingStyle = true
            }

            if (
              node instanceof Element &&
              node.querySelector('[data-slot="drawer-content"][data-starting-style]') !== null
            ) {
              didSeeStartingStyle = true
            }
          }
        }
      })

      observer.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-starting-style"],
      })

      await act(async () => link.click())
      observer.disconnect()

      expect(didSeeStartingStyle).toBe(true)

      await act(async () => {
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => resolve())
          })
        })
      })
      expect(document.querySelector('[data-slot="drawer-content"]')?.hasAttribute("data-starting-style")).toBe(false)

      const close = document.querySelector<HTMLButtonElement>('button[aria-label="Lukk arrangement"]')
      await act(async () => close?.click())
      expect(document.querySelector('[data-slot="drawer-content"]')).toBeNull()
    }
  })

  it("keeps mobile and modified clicks as normal links", async () => {
    const link = await renderPreview()
    const prevented: boolean[] = []
    container.addEventListener("click", (click) => {
      prevented.push(click.defaultPrevented)
      click.preventDefault()
    })
    Object.assign(desktop, { matches: false })
    await act(async () => link.click())
    Object.assign(desktop, { matches: true })
    for (const modifier of ["ctrlKey", "metaKey", "shiftKey", "altKey"]) {
      await act(async () =>
        link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, [modifier]: true }))
      )
    }
    expect(prevented).toEqual([false, false, false, false, false])
    expect(mocks.query).not.toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it("closes when resized to mobile", async () => {
    const link = await renderPreview()
    await act(async () => link.click())
    Object.assign(desktop, { matches: false })
    await act(async () => resize?.())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it("closes with its button or Escape and restores focus to the event link", async () => {
    const link = await renderPreview()
    link.focus()
    await act(async () => link.click())
    const close = document.querySelector<HTMLButtonElement>('button[aria-label="Lukk arrangement"]')
    await act(async () => close?.click())
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(link)

    await act(async () => link.click())
    await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(link)
  })

  it("keeps event links outside the event list as normal links", async () => {
    await act(async () =>
      root.render(
        <EventPreviewLink event={event} href="/arrangementer/testevent/event-one">
          Testevent
        </EventPreviewLink>
      )
    )
    let prevented = true
    container.addEventListener("click", (click) => {
      prevented = click.defaultPrevented
      click.preventDefault()
    })
    await act(async () => container.querySelector("a")?.click())
    expect(prevented).toBe(false)
    expect(mocks.query).not.toHaveBeenCalled()
  })

  it("allows scrolling a nested attendee modal and returns focus to its button when closed", async () => {
    const link = await renderPreview()
    await act(async () => link.click())
    const attendeeButton = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Vis påmeldte"
    )
    attendeeButton?.focus()
    await act(async () => attendeeButton?.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))

    const attendeeDialog = document.querySelector('[data-slot="dialog-content"]')
    expect(attendeeDialog).not.toBeNull()
    const list = attendeeDialog?.querySelector('[aria-label="Påmeldte"]') as HTMLElement
    Object.defineProperties(list, { scrollHeight: { value: 1600 }, clientHeight: { value: 200 } })
    const wheel = new WheelEvent("wheel", { deltaY: 100, bubbles: true, cancelable: true })
    await act(async () => list.dispatchEvent(wheel))
    expect(wheel.defaultPrevented).toBe(false)

    await act(async () => list.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })))
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(document.querySelector('[data-slot="drawer-content"]')).not.toBeNull()
    expect(document.activeElement).toBe(attendeeButton)

    await act(async () => attendeeButton?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(link)
  })

  it("dismisses the attendee list on an outside click, then the preview on the next outside click", async () => {
    const link = await renderPreview()
    await act(async () => link.click())
    const attendeeButton = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === "Vis påmeldte"
    )
    await act(async () => attendeeButton?.click())
    const attendeeDialog = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
    expect(attendeeDialog).not.toBeNull()
    await act(async () => attendeeDialog?.click())
    expect(document.querySelector('[data-slot="dialog-content"]')).toBe(attendeeDialog)

    const attendeeOverlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')
    expect(attendeeOverlay).not.toBeNull()
    await act(async () => {
      attendeeOverlay?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))
      attendeeOverlay?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }))
      attendeeOverlay?.click()
    })
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(document.querySelector('[data-slot="drawer-content"]')).not.toBeNull()

    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
    const previewOverlay = document.querySelector<HTMLElement>('[data-slot="drawer-overlay"]')
    expect(previewOverlay).not.toBeNull()
    await act(async () => {
      previewOverlay?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))
      previewOverlay?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }))
      previewOverlay?.click()
    })
    expect(document.querySelector('[data-slot="drawer-content"]')).toBeNull()
  })

  it.each([
    "Vis billett",
    "Arrangementregler",
    "Hvordan virker betaling?",
  ])("dismisses nested information on an outside click without closing the preview (%s)", async (triggerLabel) => {
    const link = await renderPreview()
    await act(async () => link.click())
    const trigger = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent === triggerLabel
    )
    expect(trigger).toBeDefined()
    await act(async () => trigger?.focus())
    await act(async () => trigger?.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))

    const dialog = document.querySelector<HTMLElement>('[data-slot="dialog-content"]')
    expect(dialog).not.toBeNull()
    expect(dialog?.getAttribute("role")).toBe("dialog")
    await act(async () => dialog?.click())
    expect(document.querySelector('[data-slot="dialog-content"]')).toBe(dialog)

    const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')
    expect(overlay).not.toBeNull()
    await act(async () => {
      overlay?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))
      overlay?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }))
      overlay?.click()
    })
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull()
    expect(document.querySelector('[data-slot="drawer-content"]')).not.toBeNull()
    expect(document.activeElement).toBe(trigger)

    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
    const previewOverlay = document.querySelector<HTMLElement>('[data-slot="drawer-overlay"]')
    await act(async () => {
      previewOverlay?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))
      previewOverlay?.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }))
      previewOverlay?.click()
    })
    expect(document.querySelector('[data-slot="drawer-content"]')).toBeNull()
  })

  it("keeps a newly opened filter focused when the preview finishes closing", async () => {
    vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", false)
    let finishClosing: () => void = () => {}
    const closingAnimation = new Promise<void>((resolve) => {
      finishClosing = resolve
    })
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: function (this: Element) {
        return this.matches('[data-slot="drawer-content"][data-ending-style]') ? [{ finished: closingAnimation }] : []
      },
    })

    await act(async () => {
      root.render(
        <EventPreview>
          <EventPreviewLink event={event} href="/arrangementer/testevent/event-one">
            Testevent
          </EventPreviewLink>
          <Popover>
            <PopoverTrigger>Filter</PopoverTrigger>
            <PopoverContent initialFocus={false}>Filter controls</PopoverContent>
          </Popover>
        </EventPreview>
      )
    })
    const link = container.querySelector("a") as HTMLAnchorElement
    link.focus()
    await act(async () => link.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))

    const close = document.querySelector<HTMLButtonElement>('button[aria-label="Lukk arrangement"]')
    await act(async () => close?.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))
    expect(document.querySelector('[data-slot="drawer-content"][data-ending-style]')).not.toBeNull()

    const filter = Array.from(container.querySelectorAll("button")).find((button) => button.textContent === "Filter")
    expect(filter).toBeDefined()
    await act(async () => {
      filter?.focus()
      filter?.click()
    })
    expect(document.querySelector('[data-slot="popover-content"][data-open]')).not.toBeNull()

    await act(async () => {
      finishClosing()
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    expect(document.querySelector('[data-slot="drawer-content"]')).toBeNull()
    expect(document.activeElement).toBe(filter)
    expect(document.querySelector('[data-slot="popover-content"][data-open]')).not.toBeNull()
  })

  it("unlocks the page during closing and can open another event before the animation ends", async () => {
    vi.stubGlobal("BASE_UI_ANIMATIONS_DISABLED", false)
    let finishClosing: () => void = () => {}
    const closingAnimation = new Promise<void>((resolve) => {
      finishClosing = resolve
    })
    // JSDOM has no animation API. Keep the outgoing drawer mounted until its transition completes.
    Object.defineProperty(Element.prototype, "getAnimations", {
      configurable: true,
      value: function (this: Element) {
        return this.matches('[data-slot="drawer-content"][data-ending-style]') ? [{ finished: closingAnimation }] : []
      },
    })

    const link = await renderPreview({ ...event, id: "event-two", title: "Next event" })

    await act(async () => link.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))

    expect(document.body.style.overflowY).toBe("hidden")

    const close = document.querySelector<HTMLButtonElement>('button[aria-label="Lukk arrangement"]')

    await act(async () => close?.click())
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)))

    const closingDrawer = document.querySelector<HTMLElement>('[data-slot="drawer-content"]')

    expect(closingDrawer?.hasAttribute("data-ending-style")).toBe(true)
    expect(closingDrawer?.style.pointerEvents).toBe("none")
    expect(document.querySelector('[data-slot="drawer-overlay"]')).toBeNull()
    expect(document.body.style.overflowY).not.toBe("hidden")
    expect(document.body.style.pointerEvents).not.toBe("none")

    const nextLink = container.querySelector<HTMLAnchorElement>('a[href="/arrangementer/next-event/event-two"]')

    expect(nextLink).not.toBeNull()

    const focus = vi.spyOn(nextLink as HTMLAnchorElement, "focus")

    await act(async () => nextLink?.click())
    await act(async () => {
      finishClosing()
      await new Promise((resolve) => setTimeout(resolve, 30))
    })

    expect(focus).not.toHaveBeenCalled()
    expect(document.querySelector('[data-slot="drawer-content"]')).toBe(closingDrawer)
    expect(document.querySelector('[data-slot="drawer-content"]')?.hasAttribute("data-open")).toBe(true)
    expect(document.querySelector('[data-slot="drawer-title"]')?.textContent).toBe("Next event")
    expect(mocks.query).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["event", "event-two"] }))
    expect(document.body.style.overflowY).toBe("hidden")
  })

  it("shows a retry action if event loading fails", async () => {
    eventQuery = { data: null, isLoading: false, isError: true }
    const link = await renderPreview()
    await act(async () => link.click())
    const retry = Array.from(document.querySelectorAll("button")).find((button) => button.textContent === "Prøv igjen")
    await act(async () => retry?.click())
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  it("opens the drawer from the event id in the url", async () => {
    window.history.replaceState(null, "", "/arrangementer?q=konsert&event=testevent&id=event-one")
    await renderPreview()

    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.querySelector('[data-slot="drawer-title"]')?.textContent).toBe("Testevent")
    expect(mocks.query).toHaveBeenCalledWith(expect.objectContaining({ queryKey: ["event", "event-one"] }))
  })

  it("writes the event id to the url when the drawer opens and removes it on close", async () => {
    window.history.replaceState(null, "", "/arrangementer?q=konsert")
    const link = await renderPreview()
    await act(async () => link.click())

    const opened = new URLSearchParams(window.location.search)
    expect(opened.get("id")).toBe("event-one")
    expect(opened.get("event")).toBe("Testevent")
    expect(opened.get("q")).toBe("konsert")

    const close = document.querySelector<HTMLButtonElement>('button[aria-label="Lukk arrangement"]')
    await act(async () => close?.click())

    const closed = new URLSearchParams(window.location.search)
    expect(closed.get("id")).toBeNull()
    expect(closed.get("event")).toBeNull()
    expect(closed.get("q")).toBe("konsert")
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it("copies the selected event's full page URL", async () => {
    const link = await renderPreview()

    await act(async () => link.click())

    const copy = Array.from(document.querySelectorAll("button")).find((button) => button.textContent === "Kopier lenke")

    await act(async () => copy?.click())

    expect(mocks.copy).toHaveBeenCalledWith("https://online.test/arrangementer/Testevent/event-one")
  })
})

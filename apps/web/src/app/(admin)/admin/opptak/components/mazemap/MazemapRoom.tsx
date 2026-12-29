"use client"

import { useTRPC } from "@/utils/trpc/client"
import { hasValidMazemapRoom, type MazemapRoom as Room } from "@dotkomonline/rpc/mazemap"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  FieldError,
  Text,
} from "@dotkomonline/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { hoursToMilliseconds } from "date-fns"
import { useEffect, useRef, useState } from "react"
import { useDebounce } from "use-debounce"

const DEBOUNCE_MILLISECONDS = 250
const TYPING_REASONS: string[] = ["input-change", "input-paste"]
const EMPTY_ROOMS: Room[] = []

interface MazemapRoomProps {
  id?: string
  room: string
  link: string
  isCompact?: boolean
  shouldShowInvalidMessage?: boolean
  shouldAutoFocus?: boolean
  onSelect: (room: string, link: string) => void
  onRoomChange: (room: string) => void
}

export const MazemapRoom = ({
  id,
  room,
  link,
  isCompact = false,
  shouldShowInvalidMessage = true,
  shouldAutoFocus = false,
  onSelect,
  onRoomChange,
}: MazemapRoomProps) => {
  const trpc = useTRPC()
  const [isOpen, setIsOpen] = useState(false)
  const [draftRoom, setDraftRoom] = useState(room)
  const trimmedRoom = draftRoom.trim()
  const [query] = useDebounce(trimmedRoom, DEBOUNCE_MILLISECONDS)
  const containerRef = useRef<HTMLDivElement>(null)

  const { data, isFetching } = useQuery(
    trpc.mazemap.searchRooms.queryOptions(
      { query },
      { enabled: query !== "", staleTime: hoursToMilliseconds(1), placeholderData: keepPreviousData }
    )
  )

  const rooms = data ?? EMPTY_ROOMS
  const isWaitingForDebounce = trimmedRoom !== "" && trimmedRoom !== query
  const isSearching = isWaitingForDebounce || isFetching

  useEffect(() => {
    setDraftRoom(room)
  }, [room])

  useEffect(() => {
    const container = containerRef.current

    if (container === null) {
      return
    }

    const stopPropagation = (event: Event) => {
      event.stopPropagation()
    }

    container.addEventListener("pointerdown", stopPropagation)
    container.addEventListener("mousedown", stopPropagation)

    return () => {
      container.removeEventListener("pointerdown", stopPropagation)
      container.removeEventListener("mousedown", stopPropagation)
    }
  }, [])

  useEffect(() => {
    if (!shouldAutoFocus) {
      return
    }

    const frame = requestAnimationFrame(() => {
      const input = containerRef.current?.querySelector("input")

      if (input instanceof HTMLInputElement) {
        input.focus()
      }
    })

    return () => cancelAnimationFrame(frame)
  }, [shouldAutoFocus])

  const showsInvalid = draftRoom.trim() !== "" && !isOpen && !hasValidMazemapRoom(room, link)

  return (
    <div ref={containerRef} data-slot="mazemap-room" className="flex min-h-0 flex-1 flex-col gap-1.5">
      <Combobox
        onOpenChange={setIsOpen}
        items={rooms}
        value={null}
        onValueChange={(selected: Room | null) => {
          if (selected === null) {
            return
          }

          onSelect(selected.name, selected.link)
        }}
        inputValue={draftRoom}
        onInputValueChange={(next, eventDetails) => {
          if (!TYPING_REASONS.includes(eventDetails.reason)) {
            return
          }

          setDraftRoom(next)
          onRoomChange(next)
        }}
        filter={null}
        itemToStringLabel={(candidate: Room) => candidate.name}
        isItemEqualToValue={(a: Room, b: Room) => a.poiId === b.poiId}
        autoHighlight
      >
        <ComboboxInput
          id={id}
          aria-label="Rom"
          aria-invalid={showsInvalid || undefined}
          placeholder="Søk etter rom"
          showTrigger={false}
          className={
            isCompact
              ? "h-8 [&_input[aria-invalid]]:border-0 [&_input[aria-invalid]]:ring-0"
              : "w-full [&_input[aria-invalid]]:border-0 [&_input[aria-invalid]]:ring-0"
          }
        />
        <ComboboxContent anchor={containerRef} className="slot-popup min-w-(--anchor-width)">
          <ComboboxEmpty>{isSearching ? "Laster..." : "Ingen rom funnet"}</ComboboxEmpty>
          <ComboboxList>
            {(candidate: Room) => {
              const details = [candidate.building, candidate.floor].filter((part) => part !== null).join(" · ")

              return (
                <ComboboxItem key={candidate.poiId} value={candidate} className="flex-col items-start gap-0.5">
                  <Text element="span" className="w-full truncate text-xs font-medium leading-none">
                    {candidate.name}
                  </Text>
                  {details !== "" && (
                    <Text element="span" className="w-full truncate text-xs leading-none opacity-55">
                      {details}
                    </Text>
                  )}
                </ComboboxItem>
              )
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>

      {shouldShowInvalidMessage && showsInvalid && <FieldError className="text-xs">Velg et rom fra listen</FieldError>}
    </div>
  )
}

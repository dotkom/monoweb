"use client"

import { useTRPC } from "@/utils/trpc/client"
import {
  EventStatusSchema,
  type Event,
  type EventFilterQuery,
  type EventId,
  type EventStatus,
} from "@dotkomonline/rpc/event"
import { Combobox, ComboboxContent, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList } from "@dotkomonline/ui"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo, useState } from "react"

export type EventSelectOption = {
  label: string
  value: EventId
}

const DEFAULT_EVENT_SELECT_STATUSES: EventStatus[] = [EventStatusSchema.enum.PUBLIC, EventStatusSchema.enum.DRAFT]

export type EventSelectInputProps = {
  id?: string
  value: string
  onChange: (eventId: string) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  invalid?: boolean
  excludeChildEvents?: boolean
  excludeEventIds?: EventId[]
  filters?: EventFilterQuery
  byStatus?: EventStatus[]
  isEventSelectable?: (event: Event) => boolean
}

export function EventSelectInput({
  id,
  value,
  onChange,
  placeholder,
  disabled,
  required,
  invalid,
  excludeChildEvents = false,
  excludeEventIds,
  filters,
  byStatus = DEFAULT_EVENT_SELECT_STATUSES,
  isEventSelectable,
}: EventSelectInputProps) {
  const trpc = useTRPC()
  const [searchQuery, setSearchQuery] = useState("")
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState("")
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearchQuery(searchQuery)
    }, 300)

    return () => {
      clearTimeout(timeout)
    }
  }, [searchQuery])

  const { data, isFetching } = useQuery({
    ...trpc.event.all.queryOptions({
      filter: {
        excludingVisibility: [],
        ...filters,
        bySearchTerm: debouncedSearchQuery,
        excludingChildEvents: excludeChildEvents,
        byStatus,
      },
    }),
    placeholderData: keepPreviousData,
  })

  const events = useMemo(() => data?.items ?? [], [data])

  const selectedEventId = value.length > 0 ? value : null
  const { data: selectedEvent, isLoading: isSelectedEventLoading } = useQuery(
    trpc.event.get.queryOptions(selectedEventId ?? "", {
      enabled: Boolean(selectedEventId),
    })
  )

  const options = useMemo(() => {
    const fromSearch: EventSelectOption[] = events
      .filter(({ event }) => !excludeEventIds?.some((excludeId) => event.id === excludeId))
      .filter(({ event }) => isEventSelectable?.(event) ?? true)
      .map(({ event }) => ({
        label: event.title,
        value: event.id,
      }))

    if (
      selectedEvent?.event &&
      (isEventSelectable?.(selectedEvent.event) ?? true) &&
      !fromSearch.some((option) => option.value === selectedEvent.event.id)
    ) {
      fromSearch.push({
        value: selectedEvent.event.id,
        label: selectedEvent.event.title,
      })
    }

    return fromSearch
  }, [events, excludeEventIds, isEventSelectable, selectedEvent])

  const selectedOption = useMemo(() => {
    if (!selectedEventId) {
      return null
    }

    return options.find((option) => option.value === selectedEventId) ?? null
  }, [options, selectedEventId])

  const newFetchIsPending = isFetching || searchQuery !== debouncedSearchQuery

  return (
    <Combobox
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) {
          setSearchQuery("")
        }
      }}
      id={id}
      disabled={disabled}
      required={required}
      items={options}
      value={selectedOption}
      onValueChange={(next: EventSelectOption | null, eventDetails) => {
        if (eventDetails.reason === "input-clear") {
          return
        }

        onChange(next?.value ?? "")
      }}
      inputValue={open ? searchQuery : (selectedOption?.label ?? "")}
      onInputValueChange={(next) => {
        if (!open) {
          return
        }

        setSearchQuery(next)
      }}
      itemToStringLabel={(item: EventSelectOption) => item.label}
      isItemEqualToValue={(a: EventSelectOption, b: EventSelectOption) => a.value === b.value}
    >
      <ComboboxInput
        placeholder={isSelectedEventLoading ? "Henter arrangement..." : placeholder}
        showClear={!required}
        aria-invalid={invalid ? true : undefined}
      />
      <ComboboxContent>
        <ComboboxEmpty>{newFetchIsPending ? "Laster arrangementer..." : "Ingen arrangement funnet"}</ComboboxEmpty>
        <ComboboxList>
          {(item: EventSelectOption) => (
            <ComboboxItem key={item.value} value={item}>
              {item.label}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

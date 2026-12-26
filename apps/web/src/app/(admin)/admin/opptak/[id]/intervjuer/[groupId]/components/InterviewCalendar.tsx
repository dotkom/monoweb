"use client"

import { InterviewDetails } from "@/components/InterviewDetails"
import { getMapLocation } from "@/utils/mazemap"
import { CalendarSlot, SlotCalendar, SlotTime } from "../../../../components/Calendar/Calendar"
import { INTERVIEW_SLOT_COLORS } from "../../../../components/Calendar/slot-layout"
import { formatInterval, INTERVIEW_DATE_OPTIONS } from "../../../../components/Cells"
import { useRescheduleInterviewMutation } from "../../../../mutations"
import { toStoredInterviewDate } from "../../../../validation"
import { InterviewForm } from "../../../../components/InterviewForm"
import interactionPlugin from "@fullcalendar/interaction"
import { areIntervalsOverlapping, formatDate, max, min, subMilliseconds } from "date-fns"
import type {
  CommitteeApplicationInterviewPeriod,
  PublishedGroupMatching,
} from "@dotkomonline/rpc/committee-application"
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Text,
  Timeline,
  TimelineContent,
  TimelineDot,
  TimelineItem,
} from "@dotkomonline/ui"
import {
  IconArrowRight,
  IconCalendarClock,
  IconCalendarTime,
  IconHistory,
  IconMapPin,
  IconX,
} from "@tabler/icons-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useMemo, useRef, useState } from "react"

const ACTION_BUTTON_CLASSES = "h-12 gap-2 rounded-xl px-2 text-sm @min-[22rem]:text-base"

type InterviewDialog = {
  interviewId: string
  mode: "details" | "move"
  requestedStart?: Date
  hasRoomConflict?: boolean
}

type InterviewCalendarProps = {
  period: CommitteeApplicationInterviewPeriod
  focusDate?: Date
  onFocusDate: (date: Date) => void
  interviews: PublishedGroupMatching["matchedInterviews"]
}

function getCalendarPeriod(
  period: CommitteeApplicationInterviewPeriod,
  interviews: InterviewCalendarProps["interviews"]
) {
  const range = { ...period }

  for (const interview of interviews) {
    const start = INTERVIEW_DATE_OPTIONS.in(interview.startsAt)
    const lastMinute = INTERVIEW_DATE_OPTIONS.in(subMilliseconds(interview.endsAt, 1))
    const startDate = toStoredInterviewDate(start)
    const endDate = toStoredInterviewDate(lastMinute)

    range.interviewsStartDate = min([range.interviewsStartDate, startDate])
    range.interviewsEndDate = max([range.interviewsEndDate, endDate])

    if (startDate.getTime() !== endDate.getTime()) {
      range.interviewsStartTime = "00:00"
      range.interviewsEndTime = "24:00"
    }

    const firstHour = formatDate(start, "HH:00")
    const lastHour = `${String(lastMinute.getHours() + 1).padStart(2, "0")}:00`

    if (firstHour < range.interviewsStartTime) {
      range.interviewsStartTime = firstHour
    }

    if (lastHour > range.interviewsEndTime) {
      range.interviewsEndTime = lastHour
    }
  }

  return range
}

export function InterviewCalendar({ period, interviews, focusDate, onFocusDate }: InterviewCalendarProps) {
  const { id, groupId } = useParams<{ id: string; groupId: string }>()
  const [dialog, setDialog] = useState<InterviewDialog | null>(null)
  const reschedule = useRescheduleInterviewMutation()
  const isMoving = dialog?.mode === "move"
  const calendarPeriod = useMemo(() => getCalendarPeriod(period, interviews), [period, interviews])
  const triggerRef = useRef<HTMLElement>(null)
  const selectedInterview = interviews.find((interview) => interview.id === dialog?.interviewId)
  const location = getMapLocation(selectedInterview?.locationUrl ?? null)

  const events = useMemo(
    () =>
      interviews.map((interview) => ({
        id: interview.id,
        title: interview.name,
        start: interview.startsAt,
        end: interview.endsAt,
      })),
    [interviews]
  )

  let moveError: string | undefined

  if (dialog?.hasRoomConflict === true || reschedule.error?.data?.code === "CONFLICT") {
    moveError = "Rommet er opptatt på dette tidspunktet. Velg et annet rom."
  } else if (reschedule.isError) {
    moveError = "Kunne ikke flytte intervjuet. Prøv igjen."
  }

  return (
    <>
      <SlotCalendar
        heading="Intervjuer"
        period={calendarPeriod}
        focusDate={focusDate}
        slotEventOverlap={false}
        eventBackgroundColor={INTERVIEW_SLOT_COLORS.surface}
        eventBorderColor={INTERVIEW_SLOT_COLORS.surface}
        eventTextColor={INTERVIEW_SLOT_COLORS.text}
        plugins={[interactionPlugin]}
        eventStartEditable={!reschedule.isPending}
        eventDurationEditable={false}
        events={events}
        eventDrop={({ event, el: element, revert }) => {
          const interview = interviews.find((candidate) => candidate.id === event.id)
          const startsAt = event.start
          const endsAt = event.end

          if (startsAt === null || endsAt === null || interview === undefined) {
            revert()

            return
          }

          triggerRef.current = element

          const roomName = interview.locationName.trim().toLowerCase()
          const hasRoomConflict = interviews.some(
            (other) =>
              other.id !== interview.id &&
              other.locationName.trim().toLowerCase() === roomName &&
              areIntervalsOverlapping({ start: startsAt, end: endsAt }, { start: other.startsAt, end: other.endsAt })
          )

          if (hasRoomConflict) {
            revert()
            setDialog({ interviewId: interview.id, mode: "move", requestedStart: startsAt, hasRoomConflict })

            return
          }

          reschedule.mutate(
            {
              interviewId: interview.id,
              interview: {
                startsAt,
                locationName: interview.locationName,
                locationUrl: interview.locationUrl,
              },
            },
            {
              onError: () => {
                revert()
                setDialog({ interviewId: interview.id, mode: "move", requestedStart: startsAt })
              },
            }
          )
        }}
        slots={interviews}
        getSlotId={(interview) => interview.id}
        eventClick={({ event, el: element }) => {
          if (reschedule.isPending) {
            return
          }

          triggerRef.current = element
          reschedule.reset()
          setDialog({ interviewId: event.id, mode: "details" })
        }}
        renderSlot={(interview, { timeText }) => (
          <CalendarSlot
            isActive={interview.id === dialog?.interviewId}
            className="@container flex h-full items-center justify-between gap-1 px-1.5 text-xs leading-none"
          >
            <Text element="span" className="truncate font-medium">
              {interview.name}
            </Text>
            <SlotTime timeText={timeText} />
          </CalendarSlot>
        )}
      />

      <Dialog
        open={selectedInterview !== undefined}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setDialog(null)
          }
        }}
      >
        {selectedInterview !== undefined && (
          <DialogContent finalFocus={triggerRef} className="gap-4 overflow-y-auto p-2 sm:p-2 dark:bg-stone-800">
            <DialogHeader className="flex-row items-center gap-3 pt-2 pr-1 pl-3">
              {selectedInterview.imageUrl !== null && (
                <Avatar className="size-12" aria-hidden>
                  <AvatarImage src={selectedInterview.imageUrl} alt="" />
                  <AvatarFallback>{selectedInterview.name.charAt(0)}</AvatarFallback>
                </Avatar>
              )}
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Text size="sm" className="text-muted-foreground">
                  {isMoving ? "Flytt intervju med" : "Intervju med"}
                </Text>
                <DialogTitle className="wrap-anywhere text-xl leading-tight font-semibold">
                  {selectedInterview.name}
                </DialogTitle>
              </div>
              <DialogClose type="button" aria-label="Lukk" className="self-start">
                <IconX className="size-5" />
              </DialogClose>
            </DialogHeader>

            <InterviewDetails
              time={formatInterval(selectedInterview)}
              hasBackground={false}
              locationName={selectedInterview.locationName}
              room={isMoving ? null : (location?.room ?? null)}
            />

            {isMoving && (
              <InterviewForm
                submitLabel="Flytt intervju"
                description="Avtal tidspunktet med søkeren før du flytter intervjuet."
                startsAt={dialog.requestedStart ?? selectedInterview.startsAt}
                locationName={selectedInterview.locationName}
                locationUrl={selectedInterview.locationUrl}
                isSaving={reschedule.isPending}
                error={moveError}
                onCancel={() => {
                  reschedule.reset()
                  setDialog({ interviewId: selectedInterview.id, mode: "details" })
                }}
                onSave={(interview) => {
                  setDialog({ interviewId: selectedInterview.id, mode: "move" })
                  reschedule.mutate(
                    { interviewId: selectedInterview.id, interview },
                    {
                      onSuccess: () => {
                        onFocusDate(interview.startsAt)
                        setDialog(null)
                      },
                    }
                  )
                }}
              />
            )}

            {!isMoving && (
              <>
                <InterviewHistory interview={selectedInterview} />
                <div className="flex flex-col gap-2">
                  <Button
                    variant="outline"
                    className={ACTION_BUTTON_CLASSES}
                    onClick={() => setDialog({ interviewId: selectedInterview.id, mode: "move" })}
                    icon={<IconCalendarTime className="size-5" />}
                  >
                    Flytt intervju
                  </Button>
                  <div className="@container grid shrink-0 auto-cols-fr grid-flow-col gap-2">
                    {location !== null && (
                      <Button
                        element="a"
                        href={location.directionsUrl}
                        target="_blank"
                        rel="noreferrer"
                        variant="outline"
                        className={ACTION_BUTTON_CLASSES}
                        icon={<IconMapPin className="hidden size-5 @min-[19rem]:block" />}
                      >
                        Veibeskrivelse
                      </Button>
                    )}
                    <Button
                      element={Link}
                      href={`/admin/opptak/${id}/sokere/${groupId}/${selectedInterview.applicationId}`}
                      variant="default"
                      className={ACTION_BUTTON_CLASSES}
                      iconRight={<IconArrowRight className="hidden size-5 @min-[19rem]:block" />}
                    >
                      Se søknaden
                    </Button>
                  </div>
                </div>
              </>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}

type Interview = InterviewCalendarProps["interviews"][number]

function InterviewHistory({ interview }: { interview: Interview }) {
  const moves = interview.moveHistory?.toReversed() ?? []
  const original = moves[0]

  if (original === undefined) {
    return null
  }

  return (
    <details className="shrink-0 px-3 text-sm">
      <summary className="flex cursor-pointer items-center gap-2 text-muted-foreground hover:text-foreground">
        <IconHistory aria-hidden className="size-4" />
        Flyttehistorikk ({moves.length})
      </summary>
      <Timeline role="list" color="gray" bleedHorizontal="start" showRailStubs={false} className="mt-3">
        <TimelineItem role="listitem">
          <TimelineDot />
          <TimelineContent className="flex flex-col gap-1 pb-4">
            <p className="font-medium">Opprinnelig tid og sted</p>
            <HistorySlot slot={original} />
          </TimelineContent>
        </TimelineItem>
        {moves.map((move, index) => {
          // Each move stores the slot we left, so the next entry tells us where we moved to.
          const nextMove = moves[index + 1]

          return (
            <TimelineItem key={move.movedAt.toISOString()} role="listitem">
              <TimelineDot />
              <TimelineContent className="flex flex-col gap-1 pb-4">
                <p className="font-medium">{nextMove === undefined ? "Nåværende tid og sted" : "Flyttet til"}</p>
                <HistorySlot slot={nextMove ?? interview} />
                <p className="wrap-anywhere text-xs text-muted-foreground">
                  Flyttet av {move.movedByName} ·{" "}
                  {formatDate(move.movedAt, "d. MMM yyyy 'kl.' HH:mm", INTERVIEW_DATE_OPTIONS)}
                </p>
              </TimelineContent>
            </TimelineItem>
          )
        })}
      </Timeline>
    </details>
  )
}

function HistorySlot({ slot }: { slot: Pick<Interview, "startsAt" | "endsAt" | "locationName"> }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <IconCalendarClock aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="tabular-nums">{formatInterval(slot)}</span>
      </div>
      <div className="flex items-center gap-2">
        <IconMapPin aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="wrap-anywhere">{slot.locationName === "" ? "Møtested kommer" : slot.locationName}</span>
      </div>
    </>
  )
}

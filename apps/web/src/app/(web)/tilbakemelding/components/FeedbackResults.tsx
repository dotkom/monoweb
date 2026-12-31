"use client"

import type { AttendancePool, AttendeeGradeCount, AttendeeSummary } from "@dotkomonline/rpc/attendance"
import type { Event } from "@dotkomonline/rpc/event"
import type { FeedbackFormAnswer, FeedbackPublicResultsToken, FeedbackQuestion } from "@dotkomonline/rpc/feedback-form"
import { Table, TableBody, TableCell, TableRow, Text, Title } from "@dotkomonline/ui"
import { IconCalendarEvent, IconSchool } from "@tabler/icons-react"
import { formatDate, isSameDay } from "date-fns"
import { type ChartDataPointInput, FeedbackAnswerCard, QuestionPieChart } from "./FeedbackAnswerCard"

const formatPoolYears = (yearCriterias: number[][]): string => {
  const flat = yearCriterias.flat().toSorted((a, b) => a - b)
  return `${flat.join(". ")}. klasse`
}

interface Props {
  questions: FeedbackQuestion[]
  answers: FeedbackFormAnswer[]
  attendees: AttendeeSummary[]
  attendeeGradeCounts: AttendeeGradeCount[]
  attendedAttendeeCount: number
  registeredAttendeeCount?: number
  queuedAttendeeCount?: number
  event: Event
  pools: AttendancePool[]
  publicResultsToken?: FeedbackPublicResultsToken
}

export const FeedbackResults = ({
  questions,
  answers,
  attendees,
  attendeeGradeCounts,
  attendedAttendeeCount,
  registeredAttendeeCount,
  queuedAttendeeCount,
  event,
  pools,
  publicResultsToken,
}: Props) => {
  const sortedQuestions = questions.toSorted((a, b) => a.order - b.order)

  const formattedYears = formatPoolYears(pools.map((pool) => pool.yearCriteria))
  const eventDate = isSameDay(event.start, event.end)
    ? formatDate(event.start, "dd.MM.yyyy")
    : `${formatDate(event.start, "dd.MM.yyyy")} - ${formatDate(event.end, "dd.MM.yyyy")}`

  const ratingQuestions = sortedQuestions.filter((q) => q.type === "RATING")
  const multipleChoiceQuestions = sortedQuestions.filter(
    (q) => q.type === "SELECT" || q.type === "MULTISELECT" || q.type === "CHECKBOX"
  )
  const textQuestions = sortedQuestions.filter((q) => ["TEXT", "LONGTEXT"].includes(q.type))

  return (
    <div>
      <div className="flex flex-col gap-2 border-b border-gray-600 dark:border-stone-300">
        <Title element="h1" className="text-3xl">
          Tilbakemelding for {event.title}
        </Title>
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <IconCalendarEvent className="text-gray-800 dark:text-stone-300" width={16} height={16} />
            <Text className="text-gray-800 dark:text-stone-300">{eventDate}</Text>
          </div>
          <div className="flex items-center gap-1">
            <IconSchool className="text-gray-800 dark:text-stone-300" width={16} height={16} />
            <Text className="text-gray-800 dark:text-stone-300">{formattedYears}</Text>
          </div>
        </div>
      </div>
      <div className="mt-8">
        <Statistics
          answers={answers}
          attendees={attendees}
          attendeeGradeCounts={attendeeGradeCounts}
          attendedAttendeeCount={attendedAttendeeCount}
          registeredAttendeeCount={registeredAttendeeCount}
          queuedAttendeeCount={queuedAttendeeCount}
        />
      </div>
      <div className="flex flex-col gap-16">
        {ratingQuestions.length > 0 && (
          <QuestionCardList
            questions={ratingQuestions}
            canDelete={!publicResultsToken}
            answers={answers}
            title="Vurderinger"
          />
        )}
        {multipleChoiceQuestions.length > 0 && (
          <QuestionCardList
            questions={multipleChoiceQuestions}
            canDelete={!publicResultsToken}
            answers={answers}
            title="Flervalgspørsmål"
          />
        )}
        {textQuestions.length > 0 && (
          <QuestionCardList
            questions={textQuestions}
            canDelete={!publicResultsToken}
            answers={answers}
            title="Tilbakemeldinger"
          />
        )}
      </div>
    </div>
  )
}

interface QuestionCardListProps {
  questions: FeedbackQuestion[]
  answers: FeedbackFormAnswer[]
  title: string
  canDelete: boolean
}

const QuestionCardList = ({ questions, answers, title, canDelete }: QuestionCardListProps) => {
  return (
    <div>
      <Title element="h2" size="lg" className="border-b border-gray-600 mb-4 pb-2">
        {title}
      </Title>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {questions.map((question) => (
          <FeedbackAnswerCard key={question.id} question={question} answers={answers} canDelete={canDelete} />
        ))}
      </div>
    </div>
  )
}

const Statistics = ({
  answers,
  attendees,
  attendeeGradeCounts,
  attendedAttendeeCount,
  registeredAttendeeCount,
  queuedAttendeeCount,
}: {
  answers: FeedbackFormAnswer[]
  attendees: AttendeeSummary[]
  attendeeGradeCounts: AttendeeGradeCount[]
  attendedAttendeeCount: number
  registeredAttendeeCount?: number
  queuedAttendeeCount?: number
}) => {
  const data: ChartDataPointInput[] = attendeeGradeCounts.map(({ grade, count }) => ({
    name: `${grade}. klasse`,
    value: count,
    id: `${grade}`,
  }))

  const attendeeCount =
    attendees.length > 0 ? attendees.length : (registeredAttendeeCount ?? 0) + (queuedAttendeeCount ?? 0)
  const queuedCount =
    attendees.length > 0
      ? attendees.filter((attendee) => attendee.registeredAt === null).length
      : (queuedAttendeeCount ?? 0)

  return (
    <div className="flex flex-col md:flex-row gap-12">
      <div className="min-w-96 flex flex-col gap-4">
        <Title>Statistikk</Title>
        <div className="rounded overflow-hidden border border-gray-700 divide-y divide-gray-700">
          <Table>
            <TableBody>
              <StatisticsTableRow name="Påmeldte" value={attendeeCount} />
              <StatisticsTableRow name="Oppmøtte" value={attendedAttendeeCount} />
              <StatisticsTableRow name="Kø" value={queuedCount} />
              <StatisticsTableRow name="Svar" value={answers.length} />
            </TableBody>
          </Table>
        </div>
      </div>
      <div className="flex flex-col gap-4 w-full">
        <Title>Klassetrinn</Title>
        <QuestionPieChart data={data} />
      </div>
    </div>
  )
}

const StatisticsTableRow = ({ name, value }: { name: string; value: number }) => (
  <TableRow className="border-gray-700">
    <TableCell className="px-4 py-3">
      <Text>{name}</Text>
    </TableCell>
    <TableCell className="text-right px-4 py-3">
      <Text>{value}</Text>
    </TableCell>
  </TableRow>
)

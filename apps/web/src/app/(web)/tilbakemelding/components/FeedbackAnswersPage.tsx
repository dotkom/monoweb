import { FeedbackResults } from "@/app/tilbakemelding/components/FeedbackResults"
import { server } from "@/utils/trpc/server"
import { countAttendeesByGrade } from "@dotkomonline/rpc/attendance"
import type { EventId } from "@dotkomonline/rpc/event"
import type { FeedbackPublicResultsToken } from "@dotkomonline/rpc/feedback-form"
interface Props {
  eventId: EventId
  publicResultsToken?: FeedbackPublicResultsToken
}

export const FeedbackAnswersPage = async ({ eventId, publicResultsToken }: Props) => {
  const { event, attendance } = await server.event.get.query(eventId)
  const feedbackForm =
    publicResultsToken !== undefined
      ? await server.event.feedback.getPublicForm.query(publicResultsToken)
      : await server.event.feedback.getFormByEventId.query(eventId)

  const answers =
    publicResultsToken !== undefined
      ? await server.event.feedback.getPublicAnswers.query(publicResultsToken)
      : await server.event.feedback.getAllAnswers.query(feedbackForm.id)

  const attendees = attendance?.attendees ?? []
  const attendeeGradeCounts =
    publicResultsToken !== undefined
      ? await server.event.feedback.getPublicAttendeeGradeCounts.query(publicResultsToken)
      : countAttendeesByGrade(attendees)

  return (
    <FeedbackResults
      questions={feedbackForm.questions}
      answers={answers}
      attendees={attendees}
      attendeeGradeCounts={attendeeGradeCounts}
      attendedAttendeeCount={attendance?.attendedAttendeeCount ?? 0}
      registeredAttendeeCount={attendance?.registeredAttendeeCount}
      queuedAttendeeCount={attendance?.queuedAttendeeCount}
      event={event}
      pools={attendance?.pools ?? []}
      publicResultsToken={publicResultsToken}
    />
  )
}

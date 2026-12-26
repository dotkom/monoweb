"use client"

import { useAuthenticatedUser } from "@/utils/use-authenticated-user"
import {
  COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS,
  isInterviewAvailabilityValid,
  type CommitteeApplication,
  type CommitteeApplicationOpenPeriod,
} from "@dotkomonline/rpc/committee-application"
import { findActiveMembership } from "@dotkomonline/rpc/user"
import { Text, cn } from "@dotkomonline/ui"
import { getStudyGrade } from "@dotkomonline/utils"
import { useRef, useState, type FormEvent } from "react"
import { STUDY_YEARS } from "./components/ApplicationDetailsFields"
import { ApplicationDetailsStep } from "./components/ApplicationDetailsStep"
import { ApplicationHeader } from "./components/ApplicationHeader"
import { ApplicationFooter } from "./components/ApplicationFooter"
import { ApplicationInformationStep } from "./components/ApplicationInformationStep"
import { ApplicationSectionEditors } from "./components/ApplicationSectionEditors"
import { ApplicationSummaryStep, type ApplicationSummarySection } from "./components/ApplicationSummaryStep"
import { CommitteeSelectionStep } from "./components/groups/CommitteeSelectionStep"
import { GroupRankingStep } from "./components/groups/GroupRankingStep"
import { SelectedGroupsMenu } from "./components/groups/SelectedGroupsMenu"
import { InterviewAvailabilityStep } from "./components/availability/InterviewAvailabilityStep"
import { useApplicationGroups } from "./hooks/useApplicationGroups"
import { useApplicationSubmission } from "./hooks/useApplicationSubmission"
import { useGroupReview } from "./hooks/useGroupReview"
import { useUnsavedApplicationWarning } from "./hooks/useUnsavedApplicationWarning"
import {
  areInterviewIntervalsEqual,
  getApplicationInterviewWindows,
  getLocalInterviewDays,
  subtractInterviewIntervals,
} from "./interview-availability"
import styles from "./ApplicationFlow.module.css"

const STEPS = [
  { id: "information", title: "Informasjon" },
  { id: "groups", title: "Hvilke grupper vil du være med i?" },
  { id: "details", title: "La oss bli litt kjent" },
  { id: "availability", title: "Tid til intervju" },
  { id: "ranking", title: "Rekkefølge på grupper" },
  { id: "summary", title: "Se over søknaden" },
] as const

const STEP_TITLES = STEPS.map((step) => step.title)
const SUMMARY_STEP_INDEX = STEPS.findIndex((step) => step.id === "summary")
const EDIT_TITLE = "Rediger søknaden"
const CREATE_SUMMARY_INTRODUCTION = "Se over valgene dine før du sender inn. Du kan gå tilbake hvis du vil endre noe."
const EDIT_SUMMARY_INTRODUCTION = "Her kan du endre søknaden din. Trykk Rediger på den delen du vil oppdatere."

interface ApplicationFlowProps {
  applicationPeriod: CommitteeApplicationOpenPeriod
  application?: CommitteeApplication
}

export const ApplicationFlow = ({ applicationPeriod, application }: ApplicationFlowProps) => {
  const isEditingApplication = application !== undefined
  const { dbUser } = useAuthenticatedUser()
  const [stepIndex, setStepIndex] = useState(isEditingApplication ? SUMMARY_STEP_INDEX : 0)
  const [editingSection, setEditingSection] = useState<ApplicationSummarySection | null>(null)
  const step = STEPS[stepIndex].id
  const { applicationStepContent, applicationFooter, hasReviewedGroups } = useGroupReview(step === "groups")
  const {
    selectedGroups,
    selectedGroupIds,
    exclusiveGroups,
    additiveGroups,
    toggleGroup,
    moveGroup,
    setSelectedGroupIds,
  } = useApplicationGroups(applicationPeriod.groups, application)
  const [selectedStudyYear, setSelectedStudyYear] = useState<number | null>(application?.studyYear ?? null)
  const [aboutMe, setAboutMe] = useState(application?.aboutMe ?? "")
  const membership = dbUser === null ? null : findActiveMembership(dbUser)
  const grade = membership?.semester == null ? null : getStudyGrade(membership.semester)
  const studyYear = selectedStudyYear ?? (grade !== null && STUDY_YEARS.includes(grade) ? grade : null)

  const interviewWindows = getApplicationInterviewWindows(applicationPeriod)
  const [unavailability, setUnavailability] = useState(() =>
    application === undefined ? [] : subtractInterviewIntervals(interviewWindows, application.availabilityBlocks)
  )
  const interviewAvailability = subtractInterviewIntervals(interviewWindows, unavailability)
  const initialDraftRef = useRef({
    studyYear: selectedStudyYear,
    aboutMe,
    groupIds: selectedGroupIds,
    unavailability,
  })
  const initialDraft = initialDraftRef.current
  const hasChangedStudyYear = selectedStudyYear !== initialDraft.studyYear
  const hasChangedAboutMe = aboutMe !== initialDraft.aboutMe
  const hasChangedGroups = selectedGroupIds.join() !== initialDraft.groupIds.join()
  const hasChangedAvailability = !areInterviewIntervalsEqual(unavailability, initialDraft.unavailability)
  const hasChangedApplication = hasChangedStudyYear || hasChangedAboutMe || hasChangedGroups || hasChangedAvailability
  const hasLeftApplicationStart = application === undefined && stepIndex > 0
  const hasUnsavedApplication = hasLeftApplicationStart || hasChangedApplication
  useUnsavedApplicationWarning(hasUnsavedApplication)
  const submission = useApplicationSubmission(applicationPeriod.id, application?.id)

  const hasValidGroups =
    selectedGroups.length > 0 && exclusiveGroups.length <= COMMITTEE_APPLICATION_MAXIMUM_EXCLUSIVE_GROUPS
  const hasDetails = studyYear !== null && aboutMe.trim().length > 0
  const hasAvailability =
    interviewAvailability.length > 0 &&
    interviewAvailability.every((interval) => isInterviewAvailabilityValid(interval, applicationPeriod))
  const canContinue = {
    information: true,
    groups: hasReviewedGroups && hasValidGroups,
    details: hasDetails,
    availability: hasAvailability,
    ranking: true,
    summary:
      dbUser !== null &&
      hasValidGroups &&
      hasDetails &&
      hasAvailability &&
      (!isEditingApplication || hasChangedApplication),
  }[step]
  const submitLabel = isEditingApplication ? "Lagre endringer" : "Send søknad"
  const headerTitles = isEditingApplication ? [EDIT_TITLE] : STEP_TITLES
  const headerStepIndex = isEditingApplication ? 0 : stepIndex

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!canContinue || submission.isPending) {
      return
    }

    if (!isEditingApplication && step !== "summary") {
      setStepIndex(stepIndex + 1)

      return
    }

    if (studyYear !== null) {
      submission.submit({ studyYear, aboutMe, exclusiveGroups, additiveGroups, interviewAvailability })
    }
  }

  return (
    <div
      className={cn(
        styles.flow,
        "mx-auto flex w-full flex-col gap-2",
        step === "availability" ? "max-w-4xl" : "max-w-2xl"
      )}
    >
      <ApplicationHeader
        periodName={applicationPeriod.name}
        stepIndex={headerStepIndex}
        titles={headerTitles}
        shouldShowTimeline={!isEditingApplication}
      >
        {step === "groups" && (
          <SelectedGroupsMenu selectedGroups={selectedGroups} onRemoveGroup={(id) => toggleGroup(id, false)} />
        )}
      </ApplicationHeader>

      <form className="flex grow flex-col gap-8" noValidate={step === "availability"} onSubmit={handleSubmit}>
        <div ref={applicationStepContent} className="min-h-56 grow">
          {step === "information" && <ApplicationInformationStep />}

          {step === "groups" && (
            <CommitteeSelectionStep
              groups={applicationPeriod.groups}
              selectedGroupIds={selectedGroupIds}
              onSelectionChange={toggleGroup}
            />
          )}

          {step === "details" && (
            <ApplicationDetailsStep
              studyYear={studyYear}
              aboutMe={aboutMe}
              onStudyYearChange={setSelectedStudyYear}
              onAboutMeChange={setAboutMe}
            />
          )}

          {step === "availability" && (
            <InterviewAvailabilityStep
              applicationPeriod={applicationPeriod}
              interviewWindows={interviewWindows}
              unavailability={unavailability}
              availability={interviewAvailability}
              onUnavailabilityChange={setUnavailability}
            />
          )}

          {step === "ranking" && (
            <GroupRankingStep
              selectedExclusiveGroups={exclusiveGroups}
              selectedAdditiveGroups={additiveGroups}
              onMoveGroup={moveGroup}
            />
          )}

          {step === "summary" && (
            <ApplicationSummaryStep
              selectedExclusiveGroups={exclusiveGroups}
              selectedAdditiveGroups={additiveGroups}
              studyYear={studyYear}
              aboutMe={aboutMe}
              interviewDays={getLocalInterviewDays(interviewWindows, unavailability)}
              interviewAvailability={interviewAvailability}
              introduction={isEditingApplication ? EDIT_SUMMARY_INTRODUCTION : CREATE_SUMMARY_INTRODUCTION}
              shouldShowEmptyGroupSections={isEditingApplication}
              onEditSection={isEditingApplication ? setEditingSection : undefined}
            />
          )}
        </div>

        {step === "summary" && dbUser === null && (
          <Text role="alert">Du må være logget inn med en Online-bruker for å sende søknaden.</Text>
        )}
        {submission.error !== null && (
          <Text role="alert" className="text-destructive">
            Søknaden ble ikke sendt inn. {submission.error.message} Prøv igjen.
          </Text>
        )}

        <ApplicationFooter
          ref={applicationFooter}
          onBack={!isEditingApplication && stepIndex > 0 ? () => setStepIndex(stepIndex - 1) : undefined}
          isPending={submission.isPending}
          canContinue={canContinue}
          showScrollHint={step === "groups" && !hasReviewedGroups}
          nextLabel={step === "summary" ? submitLabel : "Neste"}
          pendingLabel={isEditingApplication ? "Lagrer endringene…" : "Sender søknaden…"}
        />
      </form>

      {isEditingApplication && (
        <ApplicationSectionEditors
          section={editingSection}
          applicationPeriod={applicationPeriod}
          groups={applicationPeriod.groups}
          selectedGroupIds={selectedGroupIds}
          additiveGroups={additiveGroups}
          studyYear={studyYear}
          aboutMe={aboutMe}
          interviewWindows={interviewWindows}
          unavailability={unavailability}
          onClose={() => setEditingSection(null)}
          onSaveGroupIds={setSelectedGroupIds}
          onSaveStudyYear={setSelectedStudyYear}
          onSaveAboutMe={setAboutMe}
          onSaveUnavailability={setUnavailability}
        />
      )}
    </div>
  )
}

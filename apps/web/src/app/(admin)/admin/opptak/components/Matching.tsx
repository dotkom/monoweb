"use client"

import { PermissionTooltip } from "@admin/components/PermissionTooltip"
import { useConfirmInterviewsMutation, useRunInterviewMatchingMutation } from "../mutations"
import { useApplicationPeriodGroupsQuery, useHasPassed } from "../queries"
import type { CommitteeApplicationPeriod } from "@dotkomonline/rpc/committee-application"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
  cn,
} from "@dotkomonline/ui"
import { IconArrowsShuffle, IconCancel, IconLoader2 } from "@tabler/icons-react"
import { useState } from "react"

export const Matching = ({ application }: { application: CommitteeApplicationPeriod }) => {
  const { applicationGroups, isSuccess, isError } = useApplicationPeriodGroupsQuery(application.id)

  const runInterviewMatching = useRunInterviewMatchingMutation()
  const confirmInterviews = useConfirmInterviewsMutation()
  const [isRunConfirmOpen, setIsRunConfirmOpen] = useState(false)
  const hasApplicationPeriodClosed = useHasPassed(application.applicationsCloseAt)

  const availableCount = applicationGroups.filter(
    (group) => group.interviewBlockCount > 0 && group.hasAllValidRooms
  ).length

  const isPending = runInterviewMatching.isPending || confirmInterviews.isPending
  const canRun = isSuccess && hasApplicationPeriodClosed
  const availabilityMessage = isError ? "Kunne ikke hente tilgjengelighet" : "Henter tilgjengelighet…"
  const hasMissingAvailability = availableCount < applicationGroups.length

  const runAndPublish = async () => {
    const input = {
      applicationPeriodId: application.id,
    }

    try {
      await runInterviewMatching.mutateAsync(input)
      await confirmInterviews.mutateAsync(input)
    } catch {
      // Each mutation shows its own error notification.
    }
  }

  return (
    <>
      <PermissionTooltip
        allowed={canRun}
        label={hasApplicationPeriodClosed ? availabilityMessage : "Søknadsperioden er ikke ferdig"}
        className={cn("flex", !canRun && "cursor-not-allowed")}
      >
        <Button
          variant="default"
          icon={<IconArrowsShuffle className="size-3.5" />}
          iconRight={isPending && <IconLoader2 className="size-3.5 animate-spin" />}
          disabled={!canRun || isPending}
          onClick={() => {
            if (hasMissingAvailability) {
              setIsRunConfirmOpen(true)

              return
            }

            void runAndPublish()
          }}
        >
          Fordel og publiser intervjuer
        </Button>
      </PermissionTooltip>

      <AlertDialog open={isRunConfirmOpen} onOpenChange={setIsRunConfirmOpen}>
        <AlertDialogContent size="md">
          <AlertDialogTitle>Vil du fordele og publisere intervjuene?</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="text-destructive">
              {`Bare ${availableCount} av ${applicationGroups.length} komiteer har registrert tider og rom.`}
            </span>
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel type="button" variant="secondary">
              <IconCancel className="size-4" />
              Nei
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              onClick={() => {
                void runAndPublish()
                setIsRunConfirmOpen(false)
              }}
            >
              <IconArrowsShuffle className="size-4" />
              Ja, fordel og publiser
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

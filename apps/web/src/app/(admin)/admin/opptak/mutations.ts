import { notifyFail, type NotificationProps, useQueryNotification } from "@admin/lib/notifications"
import { useTRPC } from "@/utils/trpc/client"
import type { AppRouter } from "@dotkomonline/rpc"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { TRPCClientErrorLike } from "@trpc/client"
import { useRouter } from "next/navigation"

export const notifyInterviewBlockTooShort = () =>
  notifyFail({
    title: "For kort tidsperiode",
    message: "Du kan ikke velge en tidsperiode mindre enn et intervju",
  })

export const notifyTooManyOverlappingInterviewBlocks = (maximumOverlapping: number) =>
  notifyFail({
    title: "For mange overlappende tider",
    message: `Du kan ikke ha mer enn ${maximumOverlapping} intervjutider som overlapper hverandre.`,
  })

const useMutationNotifications = (failedAction: string, loading?: NotificationProps) => {
  const notification = useQueryNotification()

  return {
    complete: notification.complete,
    onMutate: loading === undefined ? undefined : () => notification.loading(loading),
    onError: (err: TRPCClientErrorLike<AppRouter>) =>
      notification.fail({
        title: "Feil oppsto",
        message: `En feil oppsto under ${failedAction}: ${err.toString()}.`,
        error: err,
      }),
  }
}

export const useCreateApplicationPeriodMutation = () => {
  const trpc = useTRPC()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { complete, ...notify } = useMutationNotifications("opprettelse av opptaket", {
    title: "Oppretter opptak...",
    message: "Opptaket blir opprettet.",
  })

  return useMutation(
    trpc.committeeApplication.createPeriod.mutationOptions({
      ...notify,
      onSuccess: async (data) => {
        complete({ title: "Opptak opprettet", message: `Opptaket "${data.name}" har blitt opprettet.` })
        await queryClient.invalidateQueries({ queryKey: trpc.committeeApplication.findManyPeriods.queryKey() })
        router.replace(`/admin/opptak/${data.id}`)
      },
    })
  )
}

export const useSyncInterviewBlocksMutation = (applicationGroupId: string) => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  return useMutation(
    trpc.committeeApplication.setInterviewBlocks.mutationOptions({
      scope: { id: `interview-blocks:${applicationGroupId}` },
      onSuccess: async (blocks) => {
        queryClient.setQueryData(
          trpc.committeeApplication.findManyInterviewBlocks.queryKey({ applicationGroupId }),
          blocks
        )
        await queryClient.invalidateQueries(trpc.committeeApplication.findManyGroups.queryFilter())
      },
      onError: (err) => {
        notifyFail({
          title: "Feil oppsto",
          message: `En feil oppsto under lagring av intervjutidene: ${err.message}.`,
          autoClose: false,
        })
      },
    })
  )
}

export const useRunInterviewMatchingMutation = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { complete, ...notify } = useMutationNotifications("kjøring av matchealgoritmen", {
    title: "Kjører matchealgoritmen...",
    message: "Søkerne blir fordelt på ledige intervjutider.",
  })

  return useMutation(
    trpc.committeeApplication.generateInterviews.mutationOptions({
      ...notify,
      onSuccess: async (data, variables) => {
        complete({
          title: "Matching fullført",
          message: `${data.matchedInterviews} av ${data.totalWantedInterviews} intervjuer ble satt opp.`,
        })
        await queryClient.invalidateQueries(
          trpc.committeeApplication.findManyGroupMatchings.queryOptions({
            applicationPeriodId: variables.applicationPeriodId,
          })
        )
      },
    })
  )
}

export const useConfirmInterviewsMutation = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { complete, ...notify } = useMutationNotifications("opprettelse av intervjuene", {
    title: "Oppretter intervjuer...",
    message: "Intervjuene blir publisert.",
  })

  return useMutation(
    trpc.committeeApplication.confirmInterviews.mutationOptions({
      ...notify,
      onSuccess: async (data) => {
        complete({
          title: "Intervjuer opprettet",
          message: "Intervjuene er publisert. Du kan fortsatt flytte enkeltintervjuer.",
        })
        await queryClient.invalidateQueries({ queryKey: trpc.committeeApplication.findManyGroupMatchings.queryKey() })
        await queryClient.invalidateQueries(
          trpc.committeeApplication.getPeriodById.queryOptions({ applicationPeriodId: data.id })
        )
      },
    })
  )
}

function useInvalidateInterviews() {
  const application = useTRPC().committeeApplication
  const queryClient = useQueryClient()

  return async () => {
    await Promise.all([
      queryClient.invalidateQueries(application.findManyGroupMatchings.queryFilter()),
      queryClient.invalidateQueries(application.getApplicantDetails.queryFilter()),
      queryClient.invalidateQueries(application.findMyApplication.queryFilter()),
    ])
  }
}

export const useAssignInterviewMutation = (onAssigned?: (startsAt: Date) => void) => {
  const trpc = useTRPC()
  const invalidateInterviews = useInvalidateInterviews()

  return useMutation(
    trpc.committeeApplication.assignInterview.mutationOptions({
      onSettled: async (interview) => {
        await invalidateInterviews()

        if (interview !== undefined) {
          onAssigned?.(interview.startsAt)
        }
      },
    })
  )
}

export const useRescheduleInterviewMutation = () => {
  const trpc = useTRPC()
  const invalidateInterviews = useInvalidateInterviews()

  return useMutation(trpc.committeeApplication.rescheduleInterview.mutationOptions({ onSettled: invalidateInterviews }))
}

export const useDeleteApplicationPeriodMutation = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { complete, ...notify } = useMutationNotifications("sletting av opptaket", {
    title: "Sletter opptak...",
    message: "Opptaket blir slettet.",
  })

  return useMutation(
    trpc.committeeApplication.deletePeriod.mutationOptions({
      ...notify,
      onSuccess: async () => {
        complete({ title: "Opptak slettet", message: "Opptaket har blitt slettet." })
        await queryClient.invalidateQueries({ queryKey: trpc.committeeApplication.findManyPeriods.queryKey() })
      },
    })
  )
}

export const useUpdateApplicationPeriodMutation = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { complete, ...notify } = useMutationNotifications("oppdatering av opptaket", {
    title: "Oppdaterer opptak...",
    message: "Opptaket blir oppdatert.",
  })

  return useMutation(
    trpc.committeeApplication.updatePeriod.mutationOptions({
      ...notify,
      onSuccess: async (data) => {
        complete({ title: "Opptak oppdatert", message: `Opptaket "${data.name}" har blitt oppdatert.` })
        queryClient.removeQueries({ queryKey: trpc.committeeApplication.getApplicantDetails.queryKey() })
        await queryClient.invalidateQueries({ queryKey: trpc.committeeApplication.findManyGroupMatchings.queryKey() })
        await queryClient.invalidateQueries(
          trpc.committeeApplication.getPeriodById.queryOptions({ applicationPeriodId: data.id })
        )
        await queryClient.invalidateQueries(
          trpc.committeeApplication.findManyGroups.queryOptions({ applicationPeriodId: data.id })
        )
        await queryClient.invalidateQueries({ queryKey: trpc.committeeApplication.findManyPeriods.queryKey() })
      },
    })
  )
}

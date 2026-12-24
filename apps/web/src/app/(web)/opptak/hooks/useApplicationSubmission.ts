import { useTRPC } from "@/utils/trpc/client"
import type { CommitteeApplicationInterviewAvailability } from "@dotkomonline/rpc/committee-application"
import { useMutation } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useRef } from "react"
import type { ApplicationGroup } from "./useApplicationGroups"

interface ApplicationAnswers {
  studyYear: number
  aboutMe: string
  exclusiveGroups: ApplicationGroup[]
  additiveGroups: ApplicationGroup[]
  interviewAvailability: CommitteeApplicationInterviewAvailability[]
}

export const useApplicationSubmission = (applicationPeriodId: string, applicationId?: string) => {
  const router = useRouter()
  const { committeeApplication } = useTRPC()
  const isSubmitting = useRef(false)
  const mutationOptions = {
    retry: false,
    onSuccess: () => {
      router.replace("/opptak/intervjuer")
      router.refresh()
    },
    onError: () => {
      isSubmitting.current = false
    },
  }
  const creation = useMutation(committeeApplication.submitApplication.mutationOptions(mutationOptions))
  const update = useMutation(committeeApplication.updateApplication.mutationOptions(mutationOptions))
  const submission = applicationId === undefined ? creation : update

  const submit = ({ exclusiveGroups, additiveGroups, ...answers }: ApplicationAnswers) => {
    if (isSubmitting.current) {
      return
    }

    const rankedGroups = exclusiveGroups.map((group, index) => ({
      applicationGroupId: group.id,
      rank: index + 1,
    }))
    const unrankedGroups = additiveGroups.map((group) => ({
      applicationGroupId: group.id,
      rank: null,
    }))
    const application = {
      ...answers,
      groupSelections: [...rankedGroups, ...unrankedGroups],
    }

    isSubmitting.current = true

    if (applicationId === undefined) {
      creation.mutate({ ...application, applicationPeriodId })
    } else {
      update.mutate({ applicationId, application })
    }
  }

  return {
    submit,
    isPending: submission.isPending || submission.isSuccess,
    error: submission.error,
  }
}

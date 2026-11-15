import { useTRPC } from "@/utils/trpc/client"
import { useMutation, useQueryClient } from "@tanstack/react-query"

export const useStartInterestGroupMembershipMutation = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  return useMutation(
    trpc.group.startInterestGroupMembership.mutationOptions({
      onSuccess: async (_, input) => {
        await queryClient.invalidateQueries({ queryKey: trpc.group.allMembershipsByUserId.queryKey() })
        await queryClient.invalidateQueries({ queryKey: trpc.group.getMembers.queryKey(input) })
        await queryClient.invalidateQueries({ queryKey: trpc.user.getAuthorization.queryKey() })
      },
    })
  )
}

export const useEndInterestGroupMembershipMutation = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  return useMutation(
    trpc.group.endInterestGroupMembership.mutationOptions({
      onSuccess: async (_, input) => {
        await queryClient.invalidateQueries({ queryKey: trpc.group.allMembershipsByUserId.queryKey() })
        await queryClient.invalidateQueries({ queryKey: trpc.group.getMembers.queryKey(input) })
        await queryClient.invalidateQueries({ queryKey: trpc.user.getAuthorization.queryKey() })
      },
    })
  )
}

export const useRegisterForSidequest = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  return useMutation(
    trpc.sidequest.register.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.sidequest.findMany.infiniteQueryKey(),
        })
        await queryClient.invalidateQueries({ queryKey: trpc.sidequest.findById.queryKey() })
        await queryClient.invalidateQueries({
          queryKey: trpc.sidequest.findManyWithRequest.infiniteQueryKey(),
        })
      },
    })
  )
}

export const useDeregisterFromSidequest = () => {
  const trpc = useTRPC()
  const queryClient = useQueryClient()

  return useMutation(
    trpc.sidequest.deregister.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.sidequest.findMany.infiniteQueryKey(),
        })
        await queryClient.invalidateQueries({ queryKey: trpc.sidequest.findById.queryKey() })
        await queryClient.invalidateQueries({
          queryKey: trpc.sidequest.findManyWithRequest.infiniteQueryKey(),
        })
      },
    })
  )
}

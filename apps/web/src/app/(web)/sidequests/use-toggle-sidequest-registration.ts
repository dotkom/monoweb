import type { SidequestView } from "@dotkomonline/rpc/sidequest"
import { useDeregisterFromSidequest, useRegisterForSidequest } from "./mutations"

export const useToggleSidequestRegistration = (sidequest: SidequestView, userId: string | undefined) => {
  const registerForSidequestMutation = useRegisterForSidequest()
  const deregisterFromSidequestMutation = useDeregisterFromSidequest()

  const toggleSidequestRegistration = () => {
    if (userId === undefined) {
      return
    }

    if (sidequest.registrationState.isUserRegistered) {
      deregisterFromSidequestMutation.mutate({ sidequestId: sidequest.id })
      return
    }

    registerForSidequestMutation.mutate({ sidequestId: sidequest.id })
  }

  return {
    toggleSidequestRegistration,
    isRegistrationPending: registerForSidequestMutation.isPending || deregisterFromSidequestMutation.isPending,
  }
}

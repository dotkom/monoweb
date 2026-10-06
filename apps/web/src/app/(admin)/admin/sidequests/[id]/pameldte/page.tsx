"use client"

import { SidequestStatusSchema, getSidequestRegistrationsWithAndWithoutSeat } from "@dotkomonline/rpc/sidequest"
import { Text, Title } from "@dotkomonline/ui"
import { useGroupMembersAllQuery } from "../../../grupper/queries"
import { useSidequestRegistrationsQuery } from "../../queries"
import { SidequestRegistrationTable } from "../components/SidequestRegistrationTable"
import { useSidequestDetailsContext } from "../provider"

export default function SidequestRegistrationsPage() {
  const { sidequest } = useSidequestDetailsContext()
  const registrationsQuery = useSidequestRegistrationsQuery(sidequest.id)
  const membersQuery = useGroupMembersAllQuery(sidequest.interestGroupId)

  if (sidequest.status !== SidequestStatusSchema.enum.PUBLISHED) {
    return (
      <div className="flex flex-col gap-4">
        <Title element="h2" size="sm">
          Påmeldte
        </Title>
        <Text className="text-muted-foreground">Påmeldte vises når Sidequesten er publisert.</Text>
      </div>
    )
  }

  const registrations = registrationsQuery.data ?? []
  const { seated, queue } = getSidequestRegistrationsWithAndWithoutSeat({
    registrations,
    capacity: sidequest.capacity,
  })

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <Title element="h2" size="sm">
          Påmeldte
        </Title>
        <SidequestRegistrationTable
          registrations={seated}
          members={membersQuery.members ?? new Map()}
          interestGroupId={sidequest.interestGroupId}
          isLoading={registrationsQuery.isLoading || membersQuery.isLoading}
        />
      </div>

      {queue.length > 0 && (
        <div className="flex flex-col gap-4">
          <Title element="h2" size="sm">
            Venteliste
          </Title>
          <SidequestRegistrationTable
            registrations={queue}
            members={membersQuery.members ?? new Map()}
            interestGroupId={sidequest.interestGroupId}
            isLoading={registrationsQuery.isLoading || membersQuery.isLoading}
          />
        </div>
      )}
    </div>
  )
}

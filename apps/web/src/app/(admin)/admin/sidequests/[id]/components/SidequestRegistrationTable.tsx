"use client"

import type { GroupId, GroupMember } from "@dotkomonline/rpc/group"
import { isGroupMemberActive } from "@dotkomonline/rpc/group"
import type { SidequestSummary } from "@dotkomonline/rpc/sidequest"
import type { UserId } from "@dotkomonline/rpc/user"
import { Badge, DataTable, TextLink } from "@dotkomonline/ui"
import { createColumnHelper, getCoreRowModel, useReactTable } from "@tanstack/react-table"
import { DateTooltip } from "../../../components/DateTooltip"

type SidequestRegistrationRow = SidequestSummary["registrations"][number]

const columnHelper = createColumnHelper<SidequestRegistrationRow>()

interface Props {
  registrations: SidequestRegistrationRow[]
  members: Map<UserId, GroupMember>
  interestGroupId: GroupId
  isLoading: boolean
}
export const SidequestRegistrationTable = ({ registrations, members, interestGroupId, isLoading }: Props) => {
  const isActiveMember = (userId: string) => {
    return isGroupMemberActive(members.get(userId) ?? null, interestGroupId)
  }

  const columns = [
    columnHelper.accessor((registration) => registration.user?.name ?? null, {
      id: "name",
      header: () => "Navn",
      cell: (info) => {
        const user = info.row.original.user
        if (user === null) {
          return null
        }

        return <TextLink href={`/admin/brukere/${user.id}`}>{info.getValue()}</TextLink>
      },
    }),
    columnHelper.accessor("createdAt", {
      id: "createdAt",
      header: () => "Påmeldingsdato",
      cell: (info) => <DateTooltip date={info.getValue()} />,
    }),
    columnHelper.accessor((registration) => registration.user !== null && isActiveMember(registration.user.id), {
      id: "isActiveMember",
      header: () => "Medlemsstatus",
      cell: (info) => {
        if (info.row.original.user === null) {
          return null
        }

        if (info.getValue()) {
          return <Badge color="green">Medlem</Badge>
        }

        return <Badge color="gray">Ikke medlem</Badge>
      },
    }),
  ]

  const table = useReactTable({
    data: registrations,
    getCoreRowModel: getCoreRowModel(),
    columns,
  })

  return <DataTable table={table} isLoading={isLoading} />
}

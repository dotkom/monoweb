"use client"

import { FilterableDataTable } from "@admin/components/FilterableDataTable"
import {
  type ApplicantInterview,
  EmptyCell,
  formatInterval,
  InterviewLocation,
  TextCell,
} from "../../../components/Cells"
import { TextLink } from "@dotkomonline/ui"
import { createColumnHelper, getCoreRowModel } from "@tanstack/react-table"
import { useRouter } from "next/navigation"
import { useMemo } from "react"

export type ApplicantRow = {
  applicationId: string
  name: string
  rank?: number | null
  committees?: string[]
  interview?: ApplicantInterview | null
}

const columnHelper = createColumnHelper<ApplicantRow>()

interface ApplicantTableProps {
  rows: ApplicantRow[]
  getHref: (applicant: ApplicantRow) => string
  showCommittees?: boolean
  isLoading?: boolean
}

export const ApplicantTable = ({ rows, getHref, showCommittees, isLoading }: ApplicantTableProps) => {
  const router = useRouter()

  const columns = useMemo(() => {
    const nameColumn = columnHelper.accessor("name", {
      header: () => "Søker",
      sortingFn: "alphanumeric",
      cell: (info) => <TextLink href={getHref(info.row.original)}>{info.getValue()}</TextLink>,
    })

    if (showCommittees) {
      return [
        nameColumn,
        columnHelper.accessor((applicant) => (applicant.committees ?? []).join(", "), {
          id: "committees",
          header: () => "Komitéer søkt",
          cell: (info) => <TextCell value={info.getValue()} emptyLabel="Ingen komitéer" />,
        }),
      ]
    }

    const hasPriorities = rows.some((applicant) => typeof applicant.rank === "number")
    const priorityColumn = columnHelper.accessor("rank", {
      header: () => "Prioritet",
      cell: (info) => {
        const rank = info.getValue()

        return rank == null ? <EmptyCell>Ingen</EmptyCell> : <span className="font-medium">{rank}. prioritet</span>
      },
    })

    return [
      nameColumn,
      ...(hasPriorities ? [priorityColumn] : []),
      columnHelper.accessor((applicant) => applicant.interview?.locationName ?? null, {
        id: "location",
        header: () => "Rom",
        cell: (info) => <InterviewLocation interview={info.row.original.interview} />,
      }),
      columnHelper.accessor((applicant) => applicant.interview?.startsAt ?? null, {
        id: "interview",
        header: () => "Tidspunkt",
        cell: (info) => {
          const interview = info.row.original.interview

          return interview == null ? (
            <EmptyCell>Ikke satt opp</EmptyCell>
          ) : (
            <span className="text-sm tabular-nums">{formatInterval(interview)}</span>
          )
        },
      }),
    ]
  }, [getHref, showCommittees, rows])

  const tableOptions = useMemo(
    () => ({
      data: rows,
      getRowId: (applicant: ApplicantRow) => applicant.applicationId,
      getCoreRowModel: getCoreRowModel(),
      columns,
    }),
    [rows, columns]
  )

  return (
    <FilterableDataTable
      tableOptions={tableOptions}
      searchPlaceholder="Søk etter søker..."
      isLoading={isLoading}
      initialSorting={[{ id: showCommittees ? "name" : "interview", desc: false }]}
      onRowClick={(row) => router.push(getHref(row.original))}
    />
  )
}

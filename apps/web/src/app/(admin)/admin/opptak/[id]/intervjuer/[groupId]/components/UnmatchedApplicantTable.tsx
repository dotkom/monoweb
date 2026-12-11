import { AvailabilityIntervals, TextCell } from "../../../../components/Cells"
import type {
  CommitteeApplicationInterviewAvailability,
  PublishedGroupMatching,
} from "@dotkomonline/rpc/committee-application"
import { Text } from "@dotkomonline/ui"
import { createColumnHelper } from "@tanstack/react-table"

export type UnmatchedApplicant = PublishedGroupMatching["unmatchedApplicants"][number] & {
  availability?: CommitteeApplicationInterviewAvailability[]
}

const columnHelper = createColumnHelper<UnmatchedApplicant>()

export const unmatchedApplicantTable = {
  getRowId: (applicant: UnmatchedApplicant) => applicant.applicationId,
  columns: [
    columnHelper.accessor("name", {
      header: () => "Søker",
      cell: (info) => <Text className="text-sm">{info.getValue()}</Text>,
    }),
    columnHelper.accessor("email", {
      header: () => "E-post",
      cell: (info) => <TextCell value={info.getValue()} emptyLabel="Ingen e-post" />,
    }),
    columnHelper.accessor("phone", {
      header: () => "Telefon",
      cell: (info) => <TextCell value={info.getValue()} emptyLabel="Ingen telefonnummer" />,
    }),
    columnHelper.accessor((applicant) => applicant.availability?.length, {
      id: "availability",
      header: () => "Oppsatte tider",
      cell: (info) => <AvailabilityIntervals availability={info.row.original.availability ?? []} />,
    }),
  ],
}

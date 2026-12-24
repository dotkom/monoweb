import { EmptyCell, NumberCell } from "../../../../components/Cells"
import type { PublishedGroupMatching } from "@dotkomonline/rpc/committee-application"
import { Badge } from "@dotkomonline/ui"
import { createColumnHelper } from "@tanstack/react-table"

const columnHelper = createColumnHelper<PublishedGroupMatching>()

export const interviewTable = {
  columns: [
    columnHelper.accessor((row) => row.matchedInterviews.length, {
      id: "interviews",
      header: () => "Intervjuer",
      cell: (info) =>
        info.getValue() === 0 ? <EmptyCell>Ingen</EmptyCell> : <NumberCell>{info.getValue()}</NumberCell>,
    }),
    columnHelper.accessor((row) => row.unmatchedApplicants.length, {
      id: "unmatched",
      header: () => "Uten intervju",
      cell: (info) => {
        const count = info.getValue()

        return (
          <Badge color={count > 0 ? "red" : "green"} variant="default" className="tabular-nums">
            {count === 0 ? "Ingen" : count}
          </Badge>
        )
      },
    }),
  ],
  getRowId: (matching: PublishedGroupMatching) => matching.applicationGroupId,
  getGroupId: (matching: PublishedGroupMatching) => matching.groupId,
}

export function getInterviewHref(applicationPeriodId: string) {
  return (matching: PublishedGroupMatching) =>
    `/admin/opptak/${applicationPeriodId}/intervjuer/${matching.applicationGroupId}`
}

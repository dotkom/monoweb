"use client"

import { SidequestSortBySchema, SidequestStatusSchema } from "@dotkomonline/rpc/sidequest"
import { Button, Tabs, TabsContent, TabsList, TabsTrigger, Text, Title } from "@dotkomonline/ui"
import Link from "next/link"
import { SidequestTable } from "./components/SidequestTable"
import { useSidequestsWithRequestQuery } from "./queries"

export default function SidequestsPage() {
  const sidequestsInReviewQuery = useSidequestsWithRequestQuery({
    filter: {
      byStatus: [SidequestStatusSchema.enum.IN_REVIEW],
      sortBy: SidequestSortBySchema.enum.createdAt,
      orderBy: "desc",
    },
  })
  const processedSidequestsQuery = useSidequestsWithRequestQuery({
    filter: {
      byStatus: [SidequestStatusSchema.enum.PUBLISHED, SidequestStatusSchema.enum.REJECTED],
      sortBy: SidequestSortBySchema.enum.createdAt,
      orderBy: "desc",
    },
  })

  return (
    <div className="flex flex-col gap-4">
      <Title element="h1" className="text-4xl">
        Sidequests
      </Title>

      <Tabs defaultValue="in-review">
        <div className="flex items-center justify-between gap-4">
          <TabsList>
            <TabsTrigger value="in-review">Til vurdering</TabsTrigger>
            <TabsTrigger value="processed">Behandlet</TabsTrigger>
          </TabsList>
          <Button variant="default" element={Link} href="/admin/sidequests/ny">
            Ny Sidequest
          </Button>
        </div>

        <TabsContent value="in-review" className="pt-4">
          {sidequestsInReviewQuery.isError ? (
            <Text className="text-muted-foreground">Kunne ikke hente Sidequests til vurdering. Prøv igjen.</Text>
          ) : (
            <SidequestTable
              sidequests={sidequestsInReviewQuery.sidequests}
              isLoading={sidequestsInReviewQuery.isLoading}
              isFetchingNextPage={sidequestsInReviewQuery.isFetchingNextPage}
              hasNextPage={sidequestsInReviewQuery.hasNextPage}
              fetchNextPage={sidequestsInReviewQuery.fetchNextPage}
              isPlaceholderData={sidequestsInReviewQuery.isPlaceholderData}
            />
          )}
        </TabsContent>
        <TabsContent value="processed" className="pt-4">
          {processedSidequestsQuery.isError ? (
            <Text className="text-muted-foreground">Kunne ikke hente behandlede Sidequests. Prøv igjen.</Text>
          ) : (
            <SidequestTable
              sidequests={processedSidequestsQuery.sidequests}
              isLoading={processedSidequestsQuery.isLoading}
              isFetchingNextPage={processedSidequestsQuery.isFetchingNextPage}
              hasNextPage={processedSidequestsQuery.hasNextPage}
              fetchNextPage={processedSidequestsQuery.fetchNextPage}
              isPlaceholderData={processedSidequestsQuery.isPlaceholderData}
            />
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

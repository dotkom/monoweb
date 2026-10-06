"use client"

import { SidequestStatusSchema, type SidequestRequestReviewWrite } from "@dotkomonline/rpc/sidequest"
import { Title } from "@dotkomonline/ui"
import { formatDate } from "date-fns"
import { useUserQuery } from "../../brukere/queries"
import type { SidequestWriteFormData } from "../components/SidequestWriteForm"
import { SidequestWriteForm } from "../components/SidequestWriteForm"
import { useReviewSidequestRequestMutation, useSidequestImageUpload, useUpdateSidequestMutation } from "../mutations"
import { SidequestRequestReviewWriteForm } from "./components/SidequestRequestReviewWriteForm"
import { useSidequestDetailsContext } from "./provider"

export default function SidequestInfoPage() {
  const { sidequest } = useSidequestDetailsContext()
  const request = sidequest.request

  const { data: requestedByUser } = useUserQuery(request?.requestedById ?? null)

  const updateSidequest = useUpdateSidequestMutation()
  const uploadImage = useSidequestImageUpload()
  const reviewRequest = useReviewSidequestRequestMutation()

  const canManuallySetStatus = sidequest.request === null || sidequest.status === SidequestStatusSchema.enum.PUBLISHED
  const isRequestInReview = request !== null && sidequest.status === SidequestStatusSchema.enum.IN_REVIEW

  const onSubmitReview = (data: SidequestRequestReviewWrite) => {
    if (request === null) {
      return
    }

    reviewRequest.mutate({
      id: request.id,
      review: data,
    })
  }

  const onSubmitSidequest = (data: SidequestWriteFormData) => {
    updateSidequest.mutate({
      id: sidequest.id,
      sidequest: {
        ...data,
        imageUrl: data.imageUrl,
        status: canManuallySetStatus ? data.status : sidequest.status,
      },
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {request !== null && (
        <section className="flex flex-col gap-3 rounded-xl bg-gray-100 dark:bg-stone-800 p-4">
          <Title element="h2" size="sm">
            Søknad
          </Title>
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-3">
              <Title element="h3" className="text-base font-medium">
                Detaljer
              </Title>
              <dl className="grid gap-3 max-w-md sm:grid-cols-2">
                <RequestDetail label="Søker" value={requestedByUser?.name ?? null} />
                <RequestDetail label="Opprettet" value={formatDate(request.createdAt, "d. MMM yyyy HH:mm")} />
                <RequestDetail
                  label="Fordelt på personer"
                  value={request.expectedAttendeeCount !== null ? String(request.expectedAttendeeCount) : null}
                />
                <RequestDetail
                  label="Søkt beløp"
                  value={request.requestedAmountNok !== null ? `${request.requestedAmountNok} kr` : null}
                />
                <RequestDetail label="Tilleggsinformasjon" value={request.description} />
              </dl>
            </div>
            <div className="flex flex-col gap-3">
              <Title element="h3" className="text-base font-medium">
                Godkjenning
              </Title>
              {isRequestInReview ? (
                <SidequestRequestReviewWriteForm
                  defaultValues={{
                    reviewNote: request.reviewNote ?? null,
                    approvedAmountNok: String(request.approvedAmountNok ?? request.requestedAmountNok ?? ""),
                  }}
                  isPending={reviewRequest.isPending}
                  onSubmit={onSubmitReview}
                />
              ) : (
                <dl className="grid gap-3 max-w-md sm:grid-cols-2">
                  <RequestDetail
                    label="Behandlet"
                    value={request.reviewedAt !== null ? formatDate(request.reviewedAt, "d. MMM yyyy HH:mm") : null}
                  />
                  {sidequest.status === SidequestStatusSchema.enum.PUBLISHED && (
                    <RequestDetail
                      label="Godkjent beløp"
                      value={request.approvedAmountNok !== null ? `${request.approvedAmountNok} kr` : null}
                    />
                  )}
                  <div className="sm:col-span-2">
                    <RequestDetail label="Notat" value={request.reviewNote} />
                  </div>
                </dl>
              )}
            </div>
          </div>
        </section>
      )}

      <SidequestWriteForm
        defaultValues={{
          title: sidequest.title,
          description: sidequest.description,
          start: sidequest.start,
          end: sidequest.end,
          registerEnd: sidequest.registerEnd,
          deregisterDeadline: sidequest.deregisterDeadline,
          imageUrl: sidequest.imageUrl,
          locationTitle: sidequest.locationTitle,
          locationAddress: sidequest.locationAddress,
          locationLink: sidequest.locationLink,
          interestGroupId: sidequest.interestGroupId,
          status: sidequest.status,
          capacity: sidequest.capacity,
        }}
        disabled={updateSidequest.isPending}
        onFileUpload={uploadImage}
        onSubmit={onSubmitSidequest}
        submitLabel="Lagre Sidequest"
        canManuallySetStatus={canManuallySetStatus}
      />
    </div>
  )
}

function RequestDetail({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm font-medium">{label}</dt>
      <dd className="text-sm text-muted-foreground">{value != null && value !== "" ? value : "Ikke oppgitt"}</dd>
    </div>
  )
}

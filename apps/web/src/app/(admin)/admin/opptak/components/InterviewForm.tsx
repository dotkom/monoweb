"use client"

import { DateTimePickerField } from "@/components/forms/DateTimePickerField"
import { Form } from "@/components/forms/Form"
import type { InterviewSlotInput } from "@dotkomonline/rpc/committee-application"
import { hasValidMazemapRoom } from "@dotkomonline/rpc/mazemap"
import { Button, Text } from "@dotkomonline/ui"
import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { MazemapRoomField } from "./mazemap/MazemapRoomField"

const InterviewFormSchema = z
  .object({
    startsAt: z.date({ error: "Velg dato og tid" }),
    locationName: z.string(),
    locationUrl: z.string(),
  })
  .superRefine((data, ctx) => {
    if (!hasValidMazemapRoom(data.locationName, data.locationUrl === "" ? null : data.locationUrl)) {
      ctx.addIssue({
        code: "custom",
        message: "Velg et rom fra listen",
        path: ["locationName"],
      })
    }
  })

type InterviewFormValues = z.infer<typeof InterviewFormSchema>

interface InterviewFormProps {
  startsAt: Date
  locationName?: string
  locationUrl?: string | null
  submitLabel: string
  description: string
  isSaving: boolean
  error?: string
  onCancel: () => void
  onSave: (slot: InterviewSlotInput) => void
}

export function InterviewForm({
  startsAt,
  locationName = "",
  locationUrl = null,
  submitLabel,
  description,
  isSaving,
  error,
  onCancel,
  onSave,
}: InterviewFormProps) {
  const form = useForm<InterviewFormValues>({
    resolver: zodResolver(InterviewFormSchema),
    defaultValues: {
      startsAt,
      locationName,
      locationUrl: locationUrl ?? "",
    },
    disabled: isSaving,
  })
  const startsAtTime = startsAt.getTime()

  useEffect(() => {
    form.reset({
      startsAt: new Date(startsAtTime),
      locationName,
      locationUrl: locationUrl ?? "",
    })
  }, [form, startsAtTime, locationName, locationUrl])

  return (
    <Form
      form={form}
      className="gap-4"
      onSubmit={(data) => {
        onSave({
          startsAt: data.startsAt,
          locationName: data.locationName.trim(),
          locationUrl: data.locationUrl.trim() === "" ? null : data.locationUrl.trim(),
        })
      }}
    >
      <div className="flex flex-col gap-4 px-3">
        <Text className="text-sm text-muted-foreground">{description}</Text>
        <DateTimePickerField
          control={form.control}
          name="startsAt"
          label="Dato og tid"
          placeholder="Velg dato og tid"
          minuteStep={10}
          required
        />
        <MazemapRoomField control={form.control} name="locationName" urlName="locationUrl" label="Rom" required />
        {error !== undefined && (
          <Text role="alert" className="text-sm text-destructive">
            {error}
          </Text>
        )}
      </div>
      <div className="flex gap-2">
        <Button type="button" className="h-11 flex-1" variant="outline" onClick={onCancel} disabled={isSaving}>
          Avbryt
        </Button>
        <Button type="submit" className="h-11 flex-1" variant="default" disabled={isSaving}>
          {isSaving ? "Lagrer…" : submitLabel}
        </Button>
      </div>
    </Form>
  )
}

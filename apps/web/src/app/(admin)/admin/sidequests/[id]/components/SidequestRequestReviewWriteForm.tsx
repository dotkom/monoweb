import { SidequestStatusSchema, type SidequestRequestReviewWrite } from "@dotkomonline/rpc/sidequest"
import { Button } from "@dotkomonline/ui"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"
import { Form } from "@/components/forms/Form"
import { TextField } from "@/components/forms/TextField"

const FormSchema = z.object({
  reviewNote: z.string().nullable(),
  approvedAmountNok: z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+$/.test(value), "Beløpet må være et heltall i kroner"),
})

type FormData = z.infer<typeof FormSchema>

interface Props {
  defaultValues: Partial<FormData>
  isPending?: boolean
  onSubmit: (data: SidequestRequestReviewWrite) => void
}

export const SidequestRequestReviewWriteForm = ({ defaultValues, isPending = false, onSubmit }: Props) => {
  const form = useForm<FormData>({
    resolver: zodResolver(FormSchema),
    defaultValues,
  })

  const rejectRequest = form.handleSubmit((values) => {
    const reviewNote = values.reviewNote?.trim() ?? ""

    if (reviewNote === "") {
      form.setError("reviewNote", { message: "Skriv et notat når søknaden avvises" })
      return
    }

    onSubmit({
      status: SidequestStatusSchema.enum.REJECTED,
      reviewNote,
    })
  })

  return (
    <Form
      form={form}
      onSubmit={(values) => {
        const reviewNote = values.reviewNote?.trim() ?? ""

        onSubmit({
          status: SidequestStatusSchema.enum.PUBLISHED,
          approvedAmountNok: values.approvedAmountNok !== "" ? Number(values.approvedAmountNok) : null,
          reviewNote: reviewNote !== "" ? reviewNote : null,
        })
      }}
    >
      <TextField
        control={form.control}
        name="reviewNote"
        label="Notat til søker"
        placeholder="Skriv et notat til søkeren..."
      />
      <TextField
        control={form.control}
        name="approvedAmountNok"
        label="Godkjent beløp"
        description="La feltet stå tomt hvis det ikke innvilges støtte"
        type="number"
        placeholder="500"
      />
      <div className="flex flex-row gap-2">
        <Button type="submit" variant="default" className="w-fit" disabled={isPending}>
          Godkjenn og publiser
        </Button>
        <Button
          type="button"
          variant="destructive"
          className="w-fit"
          disabled={isPending}
          onClick={() => {
            void rejectRequest()
          }}
        >
          Avvis
        </Button>
      </div>
    </Form>
  )
}

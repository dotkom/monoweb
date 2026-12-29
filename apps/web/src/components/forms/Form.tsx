import { cn } from "@dotkomonline/ui"
import type { ReactNode } from "react"
import {
  FormProvider,
  type FieldValues,
  type SubmitErrorHandler,
  type SubmitHandler,
  type UseFormReturn,
} from "react-hook-form"

export function Form<TFieldValues extends FieldValues>({
  form,
  onSubmit,
  onInvalid,
  children,
  className,
}: {
  form: UseFormReturn<TFieldValues>
  onSubmit: SubmitHandler<TFieldValues>
  onInvalid?: SubmitErrorHandler<TFieldValues>
  children: ReactNode
  className?: string
}) {
  return (
    <FormProvider {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit, onInvalid)}
        className={cn("flex flex-col gap-5", className)}
      >
        {children}
      </form>
    </FormProvider>
  )
}

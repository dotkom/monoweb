"use client"

import { FieldShell, getFieldErrorMessage } from "@/components/forms/FieldShell"
import type { Control, FieldPathByValue, FieldValues } from "react-hook-form"
import { useController } from "react-hook-form"
import { MazemapRoom } from "./MazemapRoom"

type MazemapRoomFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>
  name: FieldPathByValue<TFieldValues, string>
  urlName: FieldPathByValue<TFieldValues, string>
  label?: string
  description?: string
  required?: boolean
}

export function MazemapRoomField<TFieldValues extends FieldValues>({
  control,
  name,
  urlName,
  label,
  description,
  required,
}: MazemapRoomFieldProps<TFieldValues>) {
  const room = useController({ control, name })
  const link = useController({ control, name: urlName })
  const error = getFieldErrorMessage(room.fieldState.error?.message)
  const id = String(name)

  return (
    <FieldShell id={id} label={label} description={description} required={required} error={error}>
      <MazemapRoom
        id={id}
        room={room.field.value}
        link={link.field.value}
        shouldShowInvalidMessage={false}
        onSelect={(nextRoom, nextLink) => {
          room.field.onChange(nextRoom)
          link.field.onChange(nextLink)
        }}
        onRoomChange={(nextRoom) => {
          room.field.onChange(nextRoom)
          link.field.onChange("")
        }}
      />
    </FieldShell>
  )
}

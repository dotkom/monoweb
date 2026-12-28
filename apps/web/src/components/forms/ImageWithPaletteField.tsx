"use client"

import type { ImagePalette } from "@dotkomonline/utils"
import { type FieldPathByValue, type FieldValues, useWatch } from "react-hook-form"
import { CheckboxField } from "./CheckboxField"
import { ImageUploadModalField, type ImageUploadModalFieldProps } from "./ImageUploadModalField"

type ImageWithPaletteFieldProps<TFieldValues extends FieldValues> = ImageUploadModalFieldProps<TFieldValues> & {
  paletteEnabledName: FieldPathByValue<TFieldValues, boolean | undefined>
  paletteLabel: string
  paletteDescription?: string
  paletteImageUrl?: string | null
  colorPalette?: ImagePalette | null
}

export function ImageWithPaletteField<TFieldValues extends FieldValues>({
  paletteEnabledName,
  paletteLabel,
  paletteDescription,
  paletteImageUrl,
  colorPalette,
  ...imageFieldProps
}: ImageWithPaletteFieldProps<TFieldValues>) {
  const { control, name, disabled } = imageFieldProps
  const imageUrl = useWatch({ control, name })
  const hasImage = typeof imageUrl === "string" && imageUrl !== ""

  const palette = hasImage && imageUrl === paletteImageUrl ? colorPalette : null
  const colors = palette == null ? [] : Object.values(palette).filter((color) => color !== null)
  const swatches = [...new Set(colors)]

  return (
    <>
      <div className="flex flex-col gap-3">
        <ImageUploadModalField {...imageFieldProps} />
        {swatches.length > 0 && (
          <ul aria-label="Farger fra bildet" className="flex flex-wrap gap-1.5">
            {swatches.map((color) => (
              <li
                key={color}
                title={color}
                className="size-6 rounded-md border border-black/10 dark:border-white/20"
                style={{ backgroundColor: color }}
              >
                <span className="sr-only">{color}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <CheckboxField
        control={control}
        name={paletteEnabledName}
        label={paletteLabel}
        description={paletteDescription}
        disabled={disabled === true || !hasImage}
      />
    </>
  )
}

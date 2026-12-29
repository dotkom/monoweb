"use client"

import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@dotkomonline/ui"
import type { ReactNode } from "react"

interface ApplicationEditDialogProps {
  isOpen: boolean
  title: string
  size?: "lg" | "xl" | "2xl"
  canSave: boolean
  onOpenChange: (isOpen: boolean) => void
  onSave: () => void
  children: ReactNode
}

export const ApplicationEditDialog = ({
  isOpen,
  title,
  size = "xl",
  canSave,
  onOpenChange,
  onSave,
  children,
}: ApplicationEditDialogProps) => (
  <Dialog open={isOpen} onOpenChange={onOpenChange}>
    <DialogContent size={size} className={size === "2xl" ? "sm:max-w-4xl" : undefined}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <DialogBody>{children}</DialogBody>
      <DialogFooter>
        <DialogClose type="button" variant="outline">
          Avbryt
        </DialogClose>
        <Button type="button" variant="default" disabled={!canSave} onClick={onSave}>
          Lagre endringer
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
)

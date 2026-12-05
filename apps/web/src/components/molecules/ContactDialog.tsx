"use client"

import { Link } from "@/components/link"
import { useTRPC } from "@/utils/trpc/client"
import { useAuthenticatedUser } from "@/utils/use-authenticated-user"
import { useFullPathname } from "@/utils/use-full-pathname"
import {
  CONTACT_BODY_MAX_LENGTH,
  CONTACT_TITLE_MAX_LENGTH,
  ContactMessageSchema,
  type ContactMessage,
} from "@dotkomonline/rpc/email"
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Text,
  Textarea,
  TextInput,
  Title,
  toast,
} from "@dotkomonline/ui"
import { createAuthorizeUrl } from "@dotkomonline/utils"
import { zodResolver } from "@hookform/resolvers/zod"
import { IconMail, IconX } from "@tabler/icons-react"
import { useMutation } from "@tanstack/react-query"
import { type ReactElement, useId, useState } from "react"
import { useForm } from "react-hook-form"

type ContactTarget = {
  type: "event" | "group"
  id: string
}

interface ContactDialogProps {
  target: ContactTarget
  title: string
  description: string
  children: ReactElement
}

export function ContactDialog({ target, title, description, children }: ContactDialogProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger render={children} />

      <DialogContent size="lg" className="p-0!">
        <DialogHeader className="flex-row flex items-center justify-between px-4 pt-4 rounded-t-lg">
          <DialogTitle asChild>
            <Title element="h1" size="lg">
              {title}
            </Title>
          </DialogTitle>
          <DialogClose aria-label="Lukk">
            <IconX aria-hidden className="size-[1.25em]" />
          </DialogClose>
        </DialogHeader>
        <DialogBody>
          <div className="flex flex-col gap-1 px-4 pb-4">
            <DialogDescription className="text-wrap">{description}</DialogDescription>

            <ContactForm target={target} onClose={() => setIsOpen(false)} />
          </div>
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

interface ContactFormProps {
  target: ContactTarget
  onClose: () => void
}

function ContactForm({ target, onClose }: ContactFormProps) {
  const trpc = useTRPC()
  const { dbUser: user, isLoading, isInvalid } = useAuthenticatedUser()
  const fullPathname = useFullPathname()
  const fieldId = useId()

  const form = useForm<ContactMessage>({
    mode: "onChange",
    resolver: zodResolver(ContactMessageSchema),
  })

  const procedure = target.type === "event" ? trpc.event.sendContactMessage : trpc.group.sendContactMessage
  const mutation = useMutation(
    procedure.mutationOptions({
      onSuccess: () => {
        toast.add({
          title: "Meldingen er sendt",
          description: "Du får en kopi på e-post.",
        })

        onClose()
      },
      onError: () => {
        toast.add({
          title: "Feil",
          description: "Kunne ikke sende meldingen. Vennligst prøv igjen senere.",
        })
      },
    })
  )

  if (isLoading) {
    return <Text className="pt-4">Laster bruker …</Text>
  }

  if (user == null || isInvalid) {
    return (
      <div className="flex flex-col gap-4 pt-4">
        <Text>Du må være logget inn for å sende en melding.</Text>
        <Button element="a" href={createAuthorizeUrl({ returnTo: fullPathname })} className="w-fit">
          Logg inn
        </Button>
      </div>
    )
  }

  if (user.email === null) {
    return (
      <Text className="pt-4">
        Du må ha en e-postadresse for å sende en melding. Legg til en e-postadresse i{" "}
        <Link href="/innstillinger/bruker" className="underline">
          brukerinnstillingene
        </Link>
        .
      </Text>
    )
  }

  return (
    <form
      method="post"
      onSubmit={form.handleSubmit((values) => mutation.mutate({ ...values, id: target.id }))}
      className="flex flex-col pt-4 gap-5"
    >
      <TextInput
        id={`${fieldId}-title`}
        label="Emne"
        required
        maxLength={CONTACT_TITLE_MAX_LENGTH}
        error={form.formState.errors.title?.message}
        {...form.register("title")}
      />
      <Textarea
        id={`${fieldId}-body`}
        label="Melding"
        required
        maxLength={CONTACT_BODY_MAX_LENGTH}
        error={form.formState.errors.body?.message}
        {...form.register("body")}
      />

      <div className="flex justify-end gap-4 pt-2">
        <Button variant="secondary" size="lg" onClick={onClose}>
          Avbryt
        </Button>
        <Button variant="default" type="submit" size="lg" disabled={!form.formState.isValid || mutation.isPending}>
          <IconMail aria-hidden className="size-[1.25em]" />
          {mutation.isPending ? "Sender …" : "Send"}
        </Button>
      </div>
    </form>
  )
}

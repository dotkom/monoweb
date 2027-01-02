import { SendEmailCommand } from "@aws-sdk/client-sesv2"
import type { SESv2Client } from "@aws-sdk/client-sesv2"
import { DeleteMessageCommand, type Message, ReceiveMessageCommand } from "@aws-sdk/client-sqs"
import { type SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs"
import { getLogger } from "@dotkomonline/logger"
import { SpanStatusCode, trace } from "@opentelemetry/api"
import z from "zod"
import type { ConfigurationWithAmazonSesEmail } from "../../configuration"
import { IllegalStateError } from "../../error"
import { InvalidArgumentError } from "../../error"
import { DEFAULT_EMAIL_FROM, DEFAULT_EMAIL_FROM_EMAIL_ADDRESS, emails, renderEmailTemplate } from "./email-template"
import type { EmailTemplate, EmailType, InferEmailData } from "./email-template"

// https://docs.aws.amazon.com/ses/latest/APIReference-V2/API_Attachment.html
const EmailAttachmentSchema = z.object({
  filename: z.string().min(1).max(255),
  contentType: z.string().min(1).max(78),
  rawContent: z.base64(),
  contentDescription: z.string().max(1000).optional(),
})

export type EmailAttachment = z.infer<typeof EmailAttachmentSchema>

export const EmailMessageSchema = z.object({
  fromEmailAddress: z.email(),
  fromName: z
    .string()
    .trim()
    .min(1)
    .regex(/^[^\r\n]+$/)
    .optional(),
  replyTo: z.email().array(),
  to: z.email().array(),
  cc: z.email().array(),
  bcc: z.email().array(),
  subject: z.string(),
  type: z.enum(Object.keys(emails) as EmailType[]),
  data: z.any(),
  attachments: EmailAttachmentSchema.array().default([]),
})

// In order to keep email sizes relatively small, and to prevent spam detection we batch the emails with 25 BCC recipients at a time
export const EMAIL_RECIPIENT_BATCH_SIZE = 25

// biome-ignore lint/suspicious/noExplicitAny: used for type inference only
export interface EmailSendOptions<TDef extends EmailTemplate<any, any>> {
  /**
   * The email address of the sender.
   */
  fromEmailAddress?: string
  /**
   * The name of the sender.
   */
  fromName?: string
  /**
   * The email addresses of the reply-to recipients.
   */
  replyTo?: string[]
  /**
   * The email addresses of the to recipients.
   */
  to?: string[]
  /**
   * The email addresses of the cc recipients.
   */
  cc?: string[]
  /**
   * The email addresses of the bcc recipients.
   */
  bcc?: string[]
  /**
   * The subject of the email.
   */
  subject: string
  /**
   * The definition of the email template.
   */
  definition: TDef
  /**
   * The data of the email template.
   */
  data: InferEmailData<TDef>
  /**
   * The attachments of the email.
   */
  attachments?: EmailAttachment[]
}

export interface EmailService {
  /**
   * Start the SQS Consumer for actually submitting emails to SES.
   *
   * NOTE: This function does not need a stop function, it can simply listen to a provided signal.
   */
  startWorker(signal: AbortSignal): void

  // biome-ignore lint/suspicious/noExplicitAny: used for type inference only
  send<TDef extends EmailTemplate<any, any>>(options: EmailSendOptions<TDef>): Promise<void>
}

export function getEmptyEmailService(): EmailService {
  const logger = getLogger("EmptyEmailService")

  logger.warn(
    "EmailService constructed with no-op implementations for email sending. This means that email will not be sent to recipients."
  )
  return {
    async send({
      fromEmailAddress = DEFAULT_EMAIL_FROM_EMAIL_ADDRESS,
      fromName,
      replyTo = [],
      to = [],
      cc = [],
      bcc = [],
      subject,
      definition,
    }) {
      logger.warn(
        "Discarding Email(FromEmailAddress=%s, FromName=%s, ReplyTo=%o, To=%o, Cc=%o, Bcc=%o, Subject=%s, TemplateType=%s) because EmptyEmailService is being used",
        fromEmailAddress,
        fromName ?? "<no name>",
        replyTo,
        to,
        cc,
        bcc,
        subject,
        definition.type
      )
    },
    startWorker(_) {
      logger.warn("EmailService#startWorker() called on EmptyEmailService")
    },
  }
}

export function getEmailService(
  sesClient: SESv2Client,
  sqsClient: SQSClient,
  configuration: ConfigurationWithAmazonSesEmail
): EmailService {
  const logger = getLogger("email-service")
  const tracer = trace.getTracer("@dotkomonline/monoweb-rpc/email-service")

  logger.info(
    "EmailService constructed against SQS Queue Url=%s with emails sent from AWS Region %s",
    configuration.email.awsSqsQueueUrl,
    configuration.email.awsSesRegion
  )

  async function processSqsMessage(message: Message): Promise<void> {
    return await tracer.startActiveSpan("EmailService/SendEmail", async (span) => {
      try {
        if (message.Body === undefined) {
          throw new IllegalStateError(
            `Received Message(ID=${message.MessageId ?? "<missing id>"}) with empty SQS MessageBody`
          )
        }

        const payload = EmailMessageSchema.safeParse(JSON.parse(message.Body))
        if (!payload.success) {
          logger.error(
            "Failed to parse email payload for Message(ID=%s): %o with data payload %o",
            message.MessageId ?? "<missing id>",
            payload.error.message,
            message.Body
          )
          throw new IllegalStateError(
            `Failed to parse email payload for Message(ID=${message.MessageId ?? "<missing id>"})`
          )
        }

        const emailTemplate = emails[payload.data.type]
        if (emailTemplate === undefined) {
          throw new IllegalStateError(`Failed to find email template for Type=${payload.data.type}`)
        }

        const html = await renderEmailTemplate(emailTemplate, payload.data.data)

        const sendEmailCommand = new SendEmailCommand({
          FromEmailAddress: formatSesFromEmailAddress(payload.data.fromEmailAddress, payload.data.fromName),
          ReplyToAddresses: payload.data.replyTo,
          Destination: {
            ToAddresses: payload.data.to,
            CcAddresses: payload.data.cc,
            BccAddresses: payload.data.bcc,
          },
          Content: {
            Simple: {
              Body: {
                Html: {
                  Charset: "UTF-8",
                  Data: html,
                },
              },
              Subject: {
                Charset: "UTF-8",
                Data: payload.data.subject,
              },
              Attachments: payload.data.attachments.map((attachment) => ({
                FileName: attachment.filename,
                ContentType: attachment.contentType,
                RawContent: Buffer.from(attachment.rawContent, "base64"),
                ContentDisposition: "ATTACHMENT",
                ContentTransferEncoding: "BASE64",
              })),
            },
          },
        })
        logger.info(
          "Sending Email(FromEmailAddress=%s, FromName=%s, ReplyTo=%o, To=%o, Cc=%o, Bcc=%o, Subject=%s, TemplateType=%s)",
          payload.data.fromEmailAddress,
          payload.data.fromName ?? "<no name>",
          payload.data.replyTo,
          payload.data.to,
          payload.data.cc,
          payload.data.bcc,
          payload.data.subject,
          payload.data.type
        )
        const sendEmailResponse = await sesClient.send(sendEmailCommand)
        logger.info(
          "Received Response(Status=%s) from AWS SES for ses:SendEmail after %s attempts",
          sendEmailResponse.$metadata.httpStatusCode ?? "<no code>",
          sendEmailResponse.$metadata.attempts ?? 1
        )

        // AWS SQS messages have to be marked as deleted by the consumer in order to be discarded from the queue. If
        // we do not do this, the user will receive multiple emails.
        const deleteMessageCommand = new DeleteMessageCommand({
          QueueUrl: configuration.email.awsSqsQueueUrl,
          ReceiptHandle: message.ReceiptHandle,
        })
        const deleteMessageResponse = await sqsClient.send(deleteMessageCommand)
        logger.info(
          "Received Response(Status=%s) from AWS SQS for sqs:DeleteMessage after %s attempts",
          deleteMessageResponse.$metadata.httpStatusCode ?? "<no code>",
          deleteMessageResponse.$metadata.attempts ?? 1
        )
      } finally {
        span.end()
      }
    })
  }

  return {
    async send({
      fromEmailAddress = DEFAULT_EMAIL_FROM_EMAIL_ADDRESS,
      replyTo = [],
      to = [],
      cc = [],
      bcc = [],
      subject,
      definition,
      data,
      fromName,
      attachments,
    }) {
      return await tracer.startActiveSpan("EmailService/QueueEmail", async (span) => {
        try {
          if (to.length === 0 && cc.length === 0 && bcc.length === 0) {
            throw new InvalidArgumentError("At least one email recipient is required.")
          }

          logger.info(
            "Posting Email(FromEmailAddress=%s, FromName=%s, ReplyTo=%o, To=%o, Cc=%o, Bcc=%o, Subject=%s, TemplateType=%s) to SQS Queue",
            fromEmailAddress,
            fromName ?? "<no name>",
            replyTo,
            to,
            cc,
            bcc,
            subject,
            definition.type
          )
          const result = definition.getSchema().safeParse(data)
          if (!result.success) {
            span.recordException(result.error)
            span.setStatus({ code: SpanStatusCode.ERROR })
            // NOTE: Recipients are interpolated using %o as they are an array. We also purposefully do NOT put the data
            // or the Zod error message into the error to avoid leaking potentially sensitive information to the client.
            logger.error("Failed to send email to %o due to invalid template data: %o", to, result.error)
            throw new InvalidArgumentError("Could not send email due to invalid template data.")
          }

          // NOTE: These are not SEMCONV attributes. See https://opentelemetry.io/blog/2025/how-to-name-your-span-attributes/
          span.addEvent("@aws-sdk/client-sesv2#SendEmailCommand", {
            "email.source": fromEmailAddress,
            "email.replyTo": replyTo,
            "email.to": to,
            "email.cc": cc,
            "email.bcc": bcc,
            "email.subject": subject,
          })

          const message = EmailMessageSchema.parse({
            fromEmailAddress,
            fromName,
            attachments,
            replyTo,
            to,
            cc,
            bcc,
            subject,
            type: definition.type,
            data: result.data,
          })

          const recipientBatches: { to: string[]; cc: string[]; bcc: string[] }[] = []

          for (const destination of ["to", "cc", "bcc"] as const) {
            for (const address of message[destination]) {
              let batch = recipientBatches.at(-1)
              const recipientCount = batch === undefined ? 0 : batch.to.length + batch.cc.length + batch.bcc.length

              if (batch === undefined || recipientCount === EMAIL_RECIPIENT_BATCH_SIZE) {
                batch = { to: [], cc: [], bcc: [] }
                recipientBatches.push(batch)
              }

              batch[destination].push(address)
            }
          }

          for (const recipients of recipientBatches) {
            const command = new SendMessageCommand({
              QueueUrl: configuration.email.awsSqsQueueUrl,
              MessageBody: JSON.stringify({ ...message, ...recipients }),
            })
            const response = await sqsClient.send(command)

            logger.info(
              "Posted Message(ID=%s) to AWS SQS Queue %s",
              response.MessageId ?? "<unknown>",
              configuration.email.awsSqsQueueUrl
            )
          }
        } finally {
          span.end()
        }
      })
    },
    startWorker(signal) {
      let interval: ReturnType<typeof setTimeout> | null = null
      async function work() {
        await tracer.startActiveSpan("EmailService/DiscoverEmails", { root: true }, async (span) => {
          try {
            // Queue the next recursive call as long as the abort controller hasn't been aborted.
            function enqueueWork() {
              if (!signal.aborted) {
                interval = setTimeout(work, configuration.email.awsSqsWorkerInterval)
              }
            }

            const command = new ReceiveMessageCommand({
              QueueUrl: configuration.email.awsSqsQueueUrl,
              MaxNumberOfMessages: 3,
              WaitTimeSeconds: 20,
              VisibilityTimeout: 30,
            })
            // Cancelling the root abort controller should also kill the SQS Long Polling.
            const response = await sqsClient.send(command, { abortSignal: signal })
            const messages = response.Messages

            if (messages === undefined || messages.length === 0) {
              enqueueWork()
              return
            }

            logger.info(
              "Discovered %s emails to deliver from SQS Queue(Url=%s)",
              messages.length,
              configuration.email.awsSqsQueueUrl
            )

            try {
              const promises = messages.map(processSqsMessage)
              await Promise.all(promises)
            } catch (error) {
              if (error instanceof Error) {
                span.setStatus({ code: SpanStatusCode.ERROR })
                span.recordException(error)
                throw error
              }
            }
            enqueueWork()
          } finally {
            span.end()
          }
        })
      }

      interval = setTimeout(work, configuration.email.awsSqsWorkerInterval)

      logger.info(
        "Starting EmailService Worker with interval of %d milliseconds",
        configuration.email.awsSqsWorkerInterval
      )

      signal.addEventListener("abort", () => {
        if (interval !== null) {
          clearInterval(interval)
        }
      })
    },
  }
}

function formatSesFromEmailAddress(fromEmailAddress: string, fromName?: string): string {
  if (fromName !== undefined) {
    // Ten Unicode code points fit within RFC 2047's 75-character encoded-word limit,
    // including four-byte UTF-8 characters. Encoding also handles punctuation in names.
    const nameParts = fromName.match(/.{1,10}/gu) ?? []
    const encodedName = nameParts.map((part) => `=?UTF-8?B?${Buffer.from(part).toString("base64")}?=`).join(" ")

    return `${encodedName} <${fromEmailAddress}>`
  }

  if (fromEmailAddress !== DEFAULT_EMAIL_FROM_EMAIL_ADDRESS) {
    return fromEmailAddress
  }

  return DEFAULT_EMAIL_FROM
}

import { createHmac, hkdfSync, randomBytes } from "node:crypto"
import type { KMS } from "@aws-sdk/client-kms"
import { CompactEncrypt, compactDecrypt } from "jose"
import type { z } from "zod"

const KEY_ALGORITHM = "A256KW"
const CONTENT_ALGORITHM = "A256GCM"
const KEY_BYTES = 32

export interface EncryptionService {
  encrypt<Schema extends z.ZodType>(schema: Schema, value: z.input<Schema>): Promise<string>
  decrypt<Schema extends z.ZodType>(schema: Schema, ciphertext: string): Promise<z.output<Schema>>

  /**
   * You can store this value in a searchable column. The same identifiers produce the same value for this key and
   * purpose, so the database can find a match or enforce uniqueness.
   */
  createLookupToken(purpose: string, ...identifiers: string[]): string
}

interface EncryptionServiceOptions {
  /**
   * The provider of the encryption key.
   */
  keyProvider: EncryptionKeyProvider

  /**
   * For committee applications this is the period ID used when creating the encrypted key.
   */
  keyContext: string
  encryptedKey: string

  /**
   * The namespace of the encryption service.
   *
   * @example "committee-application"
   */
  namespace: string
}

export async function getEncryptionService({
  keyProvider,
  keyContext,
  encryptedKey,
  namespace,
}: EncryptionServiceOptions): Promise<EncryptionService> {
  const key = await keyProvider.decryptKey(keyContext, encryptedKey)
  const lookupKey = Buffer.from(hkdfSync("sha256", key, keyContext, `${namespace}/lookups/v1`, KEY_BYTES))

  return {
    async encrypt(schema, value) {
      const parsed = schema.safeParse(value)

      if (!parsed.success) {
        throw new Error("The data to encrypt has an unexpected format")
      }

      const plaintext = JSON.stringify(parsed.data)

      return encryptText(plaintext, key)
    },

    async decrypt(schema, ciphertext) {
      const plaintext = await decryptText(ciphertext, key)

      try {
        const value = JSON.parse(plaintext)

        return schema.parse(value)
      } catch {
        // Parser errors can include private values.
        throw new Error("The encrypted data has an unexpected format")
      }
    },

    createLookupToken(purpose, ...identifiers) {
      const input = JSON.stringify([purpose, ...identifiers])

      return createHmac("sha256", lookupKey).update(input).digest("base64url")
    },
  }
}

export interface EncryptionKeyProvider {
  /**
   * You store the returned encrypted key on the record that owns the private data.
   */
  createEncryptedKey(keyContext: string): Promise<string>
  decryptKey(keyContext: string, encryptedKey: string): Promise<Uint8Array>
}

export function getLocalEncryptionKeyProvider(wrappingKey: string | null | undefined): EncryptionKeyProvider {
  return {
    async createEncryptedKey(keyContext) {
      if (keyContext === "") {
        throw new Error("A key context is required")
      }

      const key = randomBytes(KEY_BYTES).toString("base64")

      return encryptText(key, readKey(wrappingKey), keyContext)
    },

    async decryptKey(keyContext, encryptedKey) {
      const key = await decryptText(encryptedKey, readKey(wrappingKey), keyContext)

      return readKey(key)
    },
  }
}

export function getKmsEncryptionKeyProvider(
  kms: Pick<KMS, "generateDataKeyWithoutPlaintext" | "decrypt">,
  keyArn: string
): EncryptionKeyProvider {
  return {
    async createEncryptedKey(keyContext) {
      if (keyContext === "") {
        throw new Error("A key context is required")
      }

      const { CiphertextBlob } = await kms.generateDataKeyWithoutPlaintext({
        KeyId: keyArn,
        KeySpec: "AES_256",
        EncryptionContext: {
          keyContext,
        },
      })

      if (CiphertextBlob == null || CiphertextBlob.byteLength === 0) {
        throw new Error("KMS returned no encrypted key")
      }

      return Buffer.from(CiphertextBlob).toString("base64")
    },

    async decryptKey(keyContext, encryptedKey) {
      const { Plaintext } = await kms.decrypt({
        KeyId: keyArn,
        CiphertextBlob: Buffer.from(encryptedKey, "base64"),
        EncryptionContext: {
          keyContext,
        },
      })

      if (Plaintext?.byteLength !== KEY_BYTES) {
        throw new Error("KMS returned an invalid AES-256 key")
      }

      return Plaintext
    },
  }
}

function encryptText(plaintext: string, key: Uint8Array, keyContext?: string) {
  return new CompactEncrypt(Buffer.from(plaintext, "utf8"))
    .setProtectedHeader({
      alg: KEY_ALGORITHM,
      enc: CONTENT_ALGORITHM,
      context: keyContext,
    })
    .encrypt(key)
}

async function decryptText(ciphertext: string, key: Uint8Array, keyContext?: string) {
  const { plaintext, protectedHeader } = await compactDecrypt(ciphertext, key, {
    keyManagementAlgorithms: [KEY_ALGORITHM],
    contentEncryptionAlgorithms: [CONTENT_ALGORITHM],
  })

  if (keyContext !== undefined && protectedHeader.context !== keyContext) {
    throw new Error("Encrypted value belongs to a different context")
  }

  return Buffer.from(plaintext).toString("utf8")
}

function readKey(base64Key: string | null | undefined) {
  if (base64Key == null || base64Key === "") {
    throw new Error("An encryption key is required")
  }

  const key = Buffer.from(base64Key, "base64")

  if (key.length !== KEY_BYTES || key.toString("base64") !== base64Key) {
    throw new Error(`The encryption key must be ${KEY_BYTES} random bytes encoded as base64`)
  }

  return key
}

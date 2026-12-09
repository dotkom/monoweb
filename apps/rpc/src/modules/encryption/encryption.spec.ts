import { randomBytes } from "node:crypto"
import { CompactEncrypt, compactDecrypt } from "jose"
import { expect, it, vi } from "vitest"
import { z } from "zod"
import { getEncryptionService, getKmsEncryptionKeyProvider, getLocalEncryptionKeyProvider } from "./encryption-service"

const KEY_CONTEXT = "water/v1"
const NAMESPACE = "water"
const KMS_KEY_ARN = "arn:aws:kms:eu-north-1:000000000000:key/00000000-0000-0000-0000-000000000001"

const EventSchema = z.object({
  startsAt: z.coerce.date(),
})

it("can reopen a value after a restart and encrypts identical writes differently", async () => {
  const rootKey = randomBytes(32).toString("base64")
  const keys = getLocalEncryptionKeyProvider(rootKey)
  const encryptedKey = await keys.createEncryptedKey(KEY_CONTEXT)
  const encryption = await getEncryptionService({
    keyProvider: keys,
    keyContext: KEY_CONTEXT,
    encryptedKey,
    namespace: NAMESPACE,
  })
  const plaintext = "John Cena oh yeah"

  const first = await encryption.encrypt(z.string(), plaintext)
  const second = await encryption.encrypt(z.string(), plaintext)

  expect(first).not.toEqual(second)

  const restarted = getLocalEncryptionKeyProvider(rootKey)
  const restored = await getEncryptionService({
    keyProvider: restarted,
    keyContext: KEY_CONTEXT,
    encryptedKey,
    namespace: NAMESPACE,
  })

  await expect(restored.decrypt(z.string(), first)).resolves.toBe(plaintext)
})

it("rejects the wrong key and modified ciphertext", async () => {
  const keys = getLocalEncryptionKeyProvider(randomBytes(32).toString("base64"))
  const encryptedKey = await keys.createEncryptedKey(KEY_CONTEXT)
  const encryption = await getEncryptionService({
    keyProvider: keys,
    keyContext: KEY_CONTEXT,
    encryptedKey,
    namespace: NAMESPACE,
  })
  const otherEncryptedKey = await keys.createEncryptedKey(KEY_CONTEXT)
  const other = await getEncryptionService({
    keyProvider: keys,
    keyContext: KEY_CONTEXT,
    encryptedKey: otherEncryptedKey,
    namespace: NAMESPACE,
  })

  const encrypted = await encryption.encrypt(z.string(), "John Cena oh yeah")
  const parts = encrypted.split(".")
  const authenticationTag = Buffer.from(parts[4], "base64url")
  authenticationTag[0] ^= 1
  parts[4] = authenticationTag.toString("base64url")

  await expect(other.decrypt(z.string(), encrypted)).rejects.toThrow()
  await expect(encryption.decrypt(z.string(), parts.join("."))).rejects.toThrow()
  await expect(
    getEncryptionService({ keyProvider: keys, keyContext: "water/v2", encryptedKey, namespace: NAMESPACE })
  ).rejects.toThrow()

  const otherKeys = getLocalEncryptionKeyProvider(randomBytes(32).toString("base64"))
  await expect(
    getEncryptionService({ keyProvider: otherKeys, keyContext: KEY_CONTEXT, encryptedKey, namespace: NAMESPACE })
  ).rejects.toThrow()
})

it("requires a full-length, base64-encoded key before encrypting", async () => {
  const invalidKeys = [undefined, "", randomBytes(31).toString("base64"), `${randomBytes(32).toString("base64")}!`]

  for (const key of invalidKeys) {
    await expect(getLocalEncryptionKeyProvider(key).createEncryptedKey(KEY_CONTEXT)).rejects.toThrow()
  }
})

it("decrypts the encrypted key with the same KMS key and key context used to create it", async () => {
  const blob = Uint8Array.of(255, 0, 128, 42)
  const plaintextKey = randomBytes(32)
  const kms = {
    generateDataKeyWithoutPlaintext: vi.fn().mockResolvedValue({ CiphertextBlob: blob }),
    decrypt: vi.fn().mockResolvedValue({ Plaintext: plaintextKey }),
  }
  const keys = getKmsEncryptionKeyProvider(kms, KMS_KEY_ARN)

  expect(kms.generateDataKeyWithoutPlaintext).not.toHaveBeenCalled()
  await expect(keys.createEncryptedKey("")).rejects.toThrow("key context")
  const encryptedKey = await keys.createEncryptedKey(KEY_CONTEXT)

  expect(encryptedKey).toBe(Buffer.from(blob).toString("base64"))
  expect(kms.generateDataKeyWithoutPlaintext).toHaveBeenCalledExactlyOnceWith({
    KeyId: KMS_KEY_ARN,
    KeySpec: "AES_256",
    EncryptionContext: {
      keyContext: KEY_CONTEXT,
    },
  })
  expect(kms.decrypt).not.toHaveBeenCalled()

  const encryption = await getEncryptionService({
    keyProvider: keys,
    keyContext: KEY_CONTEXT,
    encryptedKey,
    namespace: NAMESPACE,
  })

  const ciphertext = await encryption.encrypt(z.string(), "John Cena oh yeah")
  const { plaintext, protectedHeader } = await compactDecrypt(ciphertext, plaintextKey)

  expect(protectedHeader).not.toHaveProperty("context")
  expect(Buffer.from(plaintext).toString("utf8")).toBe(JSON.stringify("John Cena oh yeah"))
  await expect(encryption.decrypt(z.string(), ciphertext)).resolves.toBe("John Cena oh yeah")
  expect(kms.decrypt).toHaveBeenCalledExactlyOnceWith({
    KeyId: KMS_KEY_ARN,
    CiphertextBlob: Buffer.from(blob),
    EncryptionContext: {
      keyContext: KEY_CONTEXT,
    },
  })
})

it("rejects incomplete KMS responses and propagates access denials", async () => {
  const kms = {
    generateDataKeyWithoutPlaintext: vi.fn().mockResolvedValue({}),
    decrypt: vi.fn().mockResolvedValue({ Plaintext: new Uint8Array(31) }),
  }
  const keys = getKmsEncryptionKeyProvider(kms, KMS_KEY_ARN)

  await expect(keys.createEncryptedKey(KEY_CONTEXT)).rejects.toThrow("no encrypted key")
  await expect(
    getEncryptionService({ keyProvider: keys, keyContext: KEY_CONTEXT, encryptedKey: "AQID", namespace: NAMESPACE })
  ).rejects.toThrow("invalid AES-256 key")

  kms.decrypt.mockRejectedValueOnce(new Error("Access denied"))
  await expect(
    getEncryptionService({ keyProvider: keys, keyContext: KEY_CONTEXT, encryptedKey: "AQID", namespace: NAMESPACE })
  ).rejects.toThrow("Access denied")
})

const keys = getLocalEncryptionKeyProvider(randomBytes(32).toString("base64"))
const encryptedKey = await keys.createEncryptedKey(KEY_CONTEXT)
const encryption = await getEncryptionService({
  keyProvider: keys,
  keyContext: KEY_CONTEXT,
  encryptedKey,
  namespace: NAMESPACE,
})

it("checks string constraints on write and read", async () => {
  const quotedTitle = '"hello"'
  const existingTitle = await encryption.encrypt(z.string(), quotedTitle)
  const emptyTitle = await encryption.encrypt(z.string(), "")

  await expect(encryption.decrypt(z.string().min(1), existingTitle)).resolves.toBe(quotedTitle)
  await expect(encryption.encrypt(z.string().min(1), "")).rejects.toThrow("unexpected format")
  await expect(encryption.decrypt(z.string().min(1), emptyTitle)).rejects.toThrow("unexpected format")
})

it("writes only the fields in the schema and restores dates from stored JSON", async () => {
  const startsAt = new Date("2026-10-06T12:00:00Z")
  const event = { startsAt, organizer: "Private name" }
  const ciphertext = await encryption.encrypt(EventSchema, event)
  const stored = await encryption.decrypt(z.unknown(), ciphertext)

  expect(stored).toEqual({ startsAt: startsAt.toISOString() })

  await expect(encryption.decrypt(EventSchema, ciphertext)).resolves.toEqual({ startsAt })
})

it("rejects malformed JSON without exposing the decrypted value", async () => {
  const dataKey = await keys.decryptKey(KEY_CONTEXT, encryptedKey)
  const ciphertext = await new CompactEncrypt(Buffer.from("Private text outside JSON"))
    .setProtectedHeader({
      alg: "A256KW",
      enc: "A256GCM",
    })
    .encrypt(dataKey)

  await expect(encryption.decrypt(EventSchema, ciphertext)).rejects.toThrow(
    new Error("The encrypted data has an unexpected format")
  )
})

it("rejects values that fail the schema before writing them", async () => {
  await expect(encryption.encrypt(EventSchema, { startsAt: "Invalid date" })).rejects.toThrow(
    new Error("The data to encrypt has an unexpected format")
  )
})

it("scopes repeatable lookup tokens to the namespace, purpose and ordered identifiers", async () => {
  const reopened = await getEncryptionService({
    keyProvider: keys,
    keyContext: KEY_CONTEXT,
    encryptedKey,
    namespace: NAMESPACE,
  })
  const otherNamespace = await getEncryptionService({
    keyProvider: keys,
    keyContext: KEY_CONTEXT,
    encryptedKey,
    namespace: "other",
  })
  const lookup = encryption.createLookupToken("member", "group", "user")

  expect(reopened.createLookupToken("member", "group", "user")).toBe(lookup)
  expect(otherNamespace.createLookupToken("member", "group", "user")).not.toBe(lookup)
  expect(encryption.createLookupToken("organizer", "group", "user")).not.toBe(lookup)
  expect(encryption.createLookupToken("member", "user", "group")).not.toBe(lookup)
})

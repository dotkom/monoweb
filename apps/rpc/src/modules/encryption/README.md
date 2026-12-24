# RPC field encryption

For an introduction to keys, ciphertext and context, read the [encryption crash course](./ENCRYPTION_CRASH_COURSE.md).

Each collection of private records has its own key. When you create the collection, store the encrypted key returned by
the key provider. Production uses AWS KMS and local development uses a wrapping key from the environment.

```ts
const encryptedKey = await keyProvider.createEncryptedKey(collectionId)
```

When reading or writing notes, use the collection ID and its stored key to create the encryption service. Reuse that service for
all notes in the batch so the provider only decrypts the collection key once.

```ts
const notes = await getEncryptionService({
  keyProvider,
  keyContext: collection.id,
  encryptedKey: collection.encryptedKey,
  namespace: "notes",
})
const ciphertext = await notes.encrypt(NoteSchema, note)
const restoredNote = await notes.decrypt(NoteSchema, ciphertext)
```

The schema checks the value on both writes and reads.

If the database needs to find a note by its owner, store `notes.createLookupToken("owner", userId)` in an indexed
column. Computing the token again for the same user lets you query that column. Someone reading the column can see
which tokens match, while the user ID stays encrypted. Changing the collection key, namespace, purpose, or identifiers
changes the token.

Each domain configures its own key provider. A local wrapping key is 32 random bytes encoded as base64.

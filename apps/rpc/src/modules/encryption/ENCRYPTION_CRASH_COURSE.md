# Encryption crash course

Imagine you write a note that says "Meet at noon." That sentence is the **plaintext**. Encryption uses a secret
value called a **key** to turn the note into **ciphertext**, the encrypted form you can store. Decryption uses
the same key to recover "Meet at noon."

## What is context?

**Context** is a label that says where something belongs. For example, a notebook ID can be the **key context**
for that notebook's key. The key provider checks the ID when it decrypts the key. You can then use the key
to read any note in that notebook.

## Why encrypt a key?

A **data key** encrypts the notes. A **wrapping key** encrypts the data key. That lets you store the encrypted
data key alongside the notes and keep the wrapping key somewhere else.

## What is a lookup token?

Encrypting the same text twice produces different ciphertext each time. When you need an exact match, you
can store a **lookup token** alongside the ciphertext. With the same key, settings and input, you get the
same token. Someone reading the tokens can see which ones match.

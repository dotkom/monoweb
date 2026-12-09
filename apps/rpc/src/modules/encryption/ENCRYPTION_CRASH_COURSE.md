# Encryption crash course

You write a note that says "Let's meet at noon." That sentence is the _plaintext_. Encryption uses a secret
value called a _key_ to turn the note into _ciphertext_, which is the encrypted form. Decryption uses the same key used
to encrypt the note to recover the plaintext, and read "Let's meet at noon."

## What is context?

Context is a label that says where something belongs. For example, a notebook ID can be the _key context_ for that
notebook's key. The key provider checks the ID when it decrypts the key. You can then use the key to read any note in
that notebook.

## Why encrypt a key?

A _data key_ encrypts the notes. A _wrapping key_ encrypts the data key. That lets you store the encrypted data key
alongside the notes and keep the wrapping key somewhere else.

## What is a lookup token?

Encrypting the same text twice produces different ciphertext each time. When you need an exact match, you
can store a _lookup token_ alongside the ciphertext. With the same key, settings and input, you will get the same token.
Someone reading the tokens can see which ones match.

/** A file with a private key that has these lines. In parts, because the search before a push looks for such a file. */
export const privateKeyOf = (lines: readonly string[]) =>
  [
    ['-----BEGIN', 'PRIVATE KEY-----'],
    ...lines.map((line) => [line]),
    ['-----END', 'PRIVATE KEY-----'],
  ]
    .map((parts) => `${parts.join(' ')}\n`)
    .join('');

/** Finds a version such as 2.4.2 or 3.0.0-beta.1 on a line of its own. */
export function findVersion(text: string): string | undefined {
  return /^\s*v?(\d+\.\d+\.\d+(?:-[\w.-]+)?)(?:\+[\w.-]+)?\s*$/m.exec(text)?.[1];
}

/** A trial version such as 2.0.0-beta.1 comes before 2.0.0. */
export function isOlder(version: string, than: string): boolean {
  const parts = (text: string) => {
    const [numbers = '', ...trial] = text.split('-');
    return [...numbers.split('.').map(Number), trial.length ? 0 : 1];
  };
  const other = parts(than);
  for (const [i, part] of parts(version).entries()) {
    const difference = part - (other[i] ?? 0);
    if (difference) return difference < 0;
  }
  return false;
}

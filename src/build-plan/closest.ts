/** How many letters have to be added, removed or replaced to make one text out of the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++)
      next.push(
        Math.min(
          (next[j] ?? 0) + 1,
          (row[j + 1] ?? 0) + 1,
          (row[j] ?? 0) + (a[i] === b[j] ? 0 : 1),
        ),
      );
    row = next;
  }
  return row.at(-1) ?? 0;
}

/** The name that somebody most likely meant. Undefined only when there is none at all. */
export function closest(name: string, names: readonly string[]): string | undefined {
  const one = name.toLowerCase();
  const far = (found: string) => {
    const other = found.toLowerCase();
    const steps = distance(one, other);
    // Whoever wrote only the first part of a name meant that one, however long the rest is.
    return other.startsWith(one) ? steps / 1000 : steps;
  };
  return names.toSorted((a, b) => far(a) - far(b))[0];
}

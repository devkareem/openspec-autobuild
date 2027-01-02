// Finds out if a command erases data. A list of words only adds marks. What a session has found counts as well, and
// nobody takes a mark away. When in doubt, the person is asked.

/** Programs that start scripts of a package.json by their names. */
const STARTS_SCRIPTS =
  /\b(?:npm|npx|pnpm|yarn|bun|node --run|run-s|run-p|npm-run-all|concurrently|turbo|nx|lerna)\b/;

/** What npm takes for these words. */
const SHORT: Record<string, readonly string[]> = {
  ...{ t: ['test'], tst: ['test'], i: ['install'], add: ['install'] },
  ...{ ci: ['install'], ic: ['install'], 'clean-install': ['install'] },
  ...{ it: ['install', 'test'], 'install-test': ['install', 'test'] },
  ...{ cit: ['install', 'test'], 'install-ci-test': ['install', 'test'] },
};

/** The scripts in the text of a package.json. Whatever else is in there, or nothing, is none. */
export function scriptsIn(text: string | undefined): Record<string, string> {
  try {
    const { scripts } = JSON.parse(text ?? '{}') as { scripts?: Record<string, unknown> };
    return Object.fromEntries(
      Object.entries(scripts ?? {}).flatMap(([name, script]) =>
        typeof script === 'string' ? [[name, script]] : [],
      ),
    );
  } catch {
    return {};
  }
}

/**
 * The command with every script that it can start, also those that run by themselves before and after another one.
 * A word that only looks like the name of a script counts too, because one script too many does no harm.
 */
export function behind(command: string, scripts: Readonly<Record<string, string>>): string[] {
  const found = new Set([command]);
  // A set also gives what is added while it is gone through.
  for (const text of found) {
    if (!STARTS_SCRIPTS.test(text)) continue;
    const typed = text.split(/[\s"'`;&|()]+/).map((word) => word.replace(/^npm:/, ''));
    const words = typed.flatMap((word) => [
      word,
      ...(Object.hasOwn(SHORT, word) ? (SHORT[word] ?? []) : []),
    ]);
    const isInstall = text.trim() === 'yarn' || words.includes('install');
    for (const word of [...words, ...(isInstall ? ['install', 'prepare'] : [])])
      for (const name of [`pre${word}`, word, `post${word}`])
        if (Object.hasOwn(scripts, name)) found.add(scripts[name] ?? '');
  }
  return [...found];
}

/** Words that commands have which erase something. */
const WORDS =
  /^(?:reset|drop|dropdb|truncate|prune|wipe|destroy|purge|erase|nuke|flush|flushall|flushdb)$/;
/** Forms that do the same, each without such a word. */
const FORMS = [
  /\b(?:down|compose\s+rm)\b[^;&|]*\s(?:-[a-z]*v[a-z]*|--volumes)\b/,
  /\bvolume\s+(?:rm|remove)\b/,
  /\bmigrat\w*:(?:fresh|refresh|undo)\b/,
  /\bdelete\s+from\b/i,
  /\bpg_restore\b[^;&|]*\s(?:-[a-z]*c|--clean)\b/,
  /\bdb:(?:setup|schema:load|structure:load|test:prepare|seed:replant|recreate)\b/,
  /--accept-data-loss\b/,
];

/** What in these texts looks like a command that erases data, and where it stands. */
export function markIn(texts: readonly string[]): { mark: string; text: string } | undefined {
  for (const text of texts) {
    const words = text
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .toLowerCase()
      .split(/[^a-z]+/);
    const form = () => FORMS.flatMap((one) => one.exec(text)?.[0] ?? [])[0];
    const mark = words.find((word) => WORDS.test(word)) ?? form();
    if (mark !== undefined) return { mark, text };
  }
  return undefined;
}

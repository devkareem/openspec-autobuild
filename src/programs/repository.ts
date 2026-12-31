/** With these, somebody who starts this program from a hook or an alias of Git points it to another repository. */
const OF_ANOTHER =
  /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|NAMESPACE|PREFIX)$/i;

/** The variables without them, for a program that works in the repository of its own folder. */
export const withoutRepository = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([name]) => !OF_ANOTHER.test(name)));

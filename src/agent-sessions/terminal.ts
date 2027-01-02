// What the variables of the terminal mean. A session gets all of them, also those that belong to another
// agent. So this is decided here, once for every agent, and no adapter has rules of its own.

/**
 * A key, a token or a password has a name with this end. Nobody can list all of these names, because each
 * agent has dozens, and a project has its own.
 */
const SECRET =
  /(?:KEY|TOKEN|TOKEN_BEDROCK|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIALS?|HEADERS|PASS|PWD|PW)$/i;
/** Where a terminal stands, and words that only end like one. */
const NO_SECRET = /^(?:OLD)?PWD$|(?:BY|COM|SUR|TRES)PASS$/i;
/** Such as USE_API_KEY=1. Without this, each 1 in a log would be replaced. */
const SWITCH = /^(?:\d|true|false|yes|no|on|off)$/i;

/** If a value with this name may not be shown or written down. */
export const isSecret = (name: string, value: string): boolean =>
  value !== '' && SECRET.test(name) && !NO_SECRET.test(name) && !SWITCH.test(value);

/** The secrets in the terminal, by name. They are kept only to replace them, in case a session prints them. */
export const secretsIn = (env: NodeJS.ProcessEnv): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).flatMap(([name, value = '']) =>
      isSecret(name, value) ? [[name, value]] : [],
    ),
  );

/** Agents give these to the programs that they start. With them, a session would look like a nested one. */
const OUTER_SESSION = [
  /^(AI_AGENT|CLAUDECODE|CLAUDE_(PID|EFFORT|JOB_DIR|AGENT_SDK_VERSION))$/i,
  /^CLAUDE_CODE_(CHILD_SESSION|CHILD_NOTES_DIR|SESSION_ID|SESSION_ATTENDED|ENTRYPOINT|EXECPATH|MESSAGING_SOCKET|MESSAGING_TOKEN|BRIDGE_SESSION_ID|REMOTE|REMOTE_SESSION_ID|SSE_PORT|STARTER_READS_FOLDER_SETTINGS)$/i,
  /^CODEX_(CI|VERSION|SESSION_ID|THREAD_ID|TOOL_CALL_ID|SANDBOX|SANDBOX_NETWORK_DISABLED|PERMISSION_PROFILE|MANAGED_BY_NPM|MANAGED_PACKAGE_ROOT|APPLY_PATCH_PRESERVE_LINE_ENDINGS)$/i,
];

/** The variables without those of an agent that has started this program, whichever agent it is. */
export const withoutOuterSession = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(env).filter(([name]) => !OUTER_SESSION.some((names) => names.test(name))),
  );

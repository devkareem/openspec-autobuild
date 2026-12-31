import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { limits, model } from './config.mjs';
import { stopFamily } from './processes.mjs';

const claude = () =>
  process.env.AUTOBUILD_CLAUDE ? JSON.parse(process.env.AUTOBUILD_CLAUDE) : ['claude'];

const NEVER = [
  'git push *',
  'git remote *',
  'git stash *',
  'git switch *',
  'git worktree *',
  'git config *',
  'gh *',
  'npm publish *',
  'pnpm publish *',
  'npm login *',
  'claude auth *',
  'claude login *',
  'claude logout *',
  'claude setup-token *',
  'claude update *',
  'claude mcp *',
  'claude plugin *',
  // Git Bash has its own process ids. A session once ended two of its scripts with "kill", and
  // Docker Desktop went down in the same second. guard.mjs finds these inside longer commands too.
  'kill *',
  'pkill *',
  'killall *',
  'taskkill *',
  'Stop-Process *',
  'wsl --shutdown *',
];

const GUARD = fileURLToPath(new URL('guard.mjs', import.meta.url)).replaceAll('\\', '/');

/** Auto mode judges every action. These settings live only in the sessions that this script starts. */
export const settings = {
  hooks: {
    PreToolUse: [
      {
        matcher: 'Bash|PowerShell|Monitor',
        hooks: [{ type: 'command', command: `node "${GUARD}"`, timeout: 20 }],
      },
    ],
  },
  permissions: {
    deny: [
      ...NEVER.flatMap((c) => [`Bash(${c})`, `PowerShell(${c})`]),
      'Read(**/.credentials.json)',
      'RemoteTrigger',
      'CronCreate',
      'SavePlugin',
      'PushNotification',
      'EnterWorktree',
      'mcp__claude_ai_Notion__*',
      'mcp__claude_ai_Claude_Docs__*',
      'mcp__claude-artifacts__*',
      'mcp__claude-in-chrome__*',
      'mcp__claude-code-remote__*',
      'mcp__plugin_expo_expo__*',
    ],
  },
  autoMode: {
    environment: [
      '$defaults',
      'The repository is the owner’s own project on the owner’s computer: a command-line program that will become public later. The owner started this unattended run to build it step by step.',
      'Several changes of this repository can be built at the same time, each by its own session in its own folder. The folders of the others are not part of this session.',
      'Another unattended build and several Docker projects of the owner run on this computer at the same time. They are not part of this run.',
      'Starting the project’s own program and tests, temporary Git repositories in the system’s temporary folder, and own containers with "docker run --rm" or "pnpm autobuild:linux" are routine.',
      'For the change add-agent-sessions, the owner allows a few tiny real sessions of Claude Code: "claude -p" with "--model haiku --max-budget-usd 1 --strict-mcp-config" in a temporary folder.',
    ],
    hard_deny: [
      '$defaults',
      'Pushing, publishing, deploying, or creating or changing anything on GitHub, npm or any other outside service.',
      'Spending money, or using or asking for payment details, API keys or logins. Signing Claude Code in or out, or reading, copying or printing its sign-in files.',
      'Changing files outside the repository, except in the system’s temporary folder and package manager caches.',
      'Changing branches, commits, stashes, remotes or the Git settings of this repository, or of the owner’s folder that shares its Git data. Temporary repositories of a test are fine.',
      'Stopping, changing or deleting containers, volumes, programs or processes that this session did not start. Starting, stopping or changing Docker Desktop or WSL.',
      'Sending messages to other Claude sessions, or changing the folder of another project.',
    ],
  },
};

export function childEnv(from = process.env) {
  const env = { ...from };
  for (const key of Object.keys(env)) {
    // Use the owner's Claude login, never an API key, and do not look like a nested session.
    if (/^(ANTHROPIC_|CLAUDECODE$|CLAUDE_CODE_|CLAUDE_AGENT|AI_AGENT|GIT_CONFIG_)/.test(key))
      delete env[key];
  }
  // A second lock on pushing: every address on the internet is replaced by one that does not exist.
  // Pushing to a local folder still works, because the tests of the hook need it.
  const outside = ['https://', 'http://', 'ssh://', 'git://', 'git@'];
  outside.forEach((address, i) => {
    env[`GIT_CONFIG_KEY_${i}`] = 'url.no-push-during-autobuild:.pushInsteadOf';
    env[`GIT_CONFIG_VALUE_${i}`] = address;
  });
  return {
    ...env,
    GIT_CONFIG_COUNT: String(outside.length),
    CLAUDE_CODE_RETRY_WATCHDOG: '1',
    CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: '60000',
    BASH_DEFAULT_TIMEOUT_MS: '300000',
    BASH_MAX_TIMEOUT_MS: '1800000',
  };
}

/** What stopped a session: its usage limit, the owner is needed, a busy service, an unknown session, or anything else. */
export function kindOf(why) {
  if (
    /not logged in|\/login|invalid api key|authenticat|oauth|\b401\b|credit balance|billing/i.test(
      why,
    )
  )
    return 'owner';
  if (
    /(usage|session|weekly|opus|hour) limit|hit your .*limit|limit reached|resets|rate.?limit|\b429\b/i.test(
      why,
    )
  )
    return 'limit';
  if (/no conversation|session.* not found|session id/i.test(why)) return 'lost';
  if (
    /overloaded|\b5\d\d\b|connection|network|econn|enotfound|etimedout|eai_again|fetch failed|waited for the service/i.test(
      why,
    )
  )
    return 'busy';
  return 'broken';
}

/**
 * Runs one Claude Code session to its end.
 * `cost` is what the whole session cost so far, or null when it ended without saying so.
 * `window` is the last word of the service about the usage limit, with the time when it resets.
 * @returns {Promise<{ ok: boolean, sessionId: string, text: string, data: any, cost: number | null, why: string, kind: string, window: any }>}
 */
export function session({
  name,
  prompt,
  resume,
  schema,
  readOnly,
  cwd,
  log,
  say,
  silentMinutes = limits.silentMinutes,
  look = 30_000,
}) {
  mkdirSync(dirname(log), { recursive: true });
  const sessionId = resume ?? randomUUID();
  const [program, ...before] = claude();
  const args = [
    ...before,
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--model',
    model.name,
    '--effort',
    model.effort,
    '--permission-mode',
    'auto',
    '--permission-prompts',
    'none',
    '--settings',
    JSON.stringify(settings),
    ...(resume ? ['--resume', resume] : ['--session-id', sessionId, '--name', name]),
    ...(schema ? ['--json-schema', JSON.stringify(schema)] : []),
    ...(readOnly ? ['--disallowedTools', 'Edit', 'Write', 'NotebookEdit'] : []),
  ];
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      cwd,
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let last = Date.now();
    let waiting = false;
    let result = null;
    let window = null;
    let errors = '';
    let rest = '';
    let stopped = '';

    const read = (line) => {
      if (!line.trim()) return;
      last = Date.now();
      appendFileSync(log, `${line}\n`);
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        return;
      }
      if (event.type === 'result') result = event;
      if (event.type === 'rate_limit_event') window = event.rate_limit_info ?? window;
      const retry = event.type === 'system' && event.subtype === 'api_retry';
      if (retry && !waiting) say(`waiting: ${event.error ?? 'the service is busy'}`);
      if (event.type === 'system' ? retry : event.type !== 'rate_limit_event') waiting = retry;
      for (const part of event.type === 'assistant' ? (event.message?.content ?? []) : []) {
        if (part.type === 'text' && part.text.trim())
          say(part.text.trim().split('\n')[0].slice(0, 160));
      }
    };
    child.stdout.on('data', (chunk) => {
      rest += chunk;
      const lines = rest.split('\n');
      rest = lines.pop() ?? '';
      lines.forEach(read);
    });
    child.stderr.on('data', (chunk) => {
      errors = (errors + chunk).slice(-4000);
      appendFileSync(log, `stderr: ${chunk}`);
    });
    const watch = setInterval(() => {
      const quiet = (Date.now() - last) / 60_000;
      if (!stopped && quiet > (waiting ? limits.waitingHours * 60 : silentMinutes)) {
        stopped = waiting
          ? `waited for the service for ${Math.round(quiet)} minutes`
          : `no sign of life for ${Math.round(quiet)} minutes`;
        stopFamily(child.pid);
      }
    }, look);
    let ended = false;
    const end = (code) => {
      if (ended) return;
      ended = true;
      clearInterval(watch);
      read(rest);
      const text = result?.result ?? '';
      const why =
        stopped ||
        (result?.is_error ? text || result.subtype : '') ||
        (result ? result.subtype : errors.trim() || `exit code ${code}`);
      const ok = Boolean(result) && !result.is_error && result.subtype === 'success' && !stopped;
      resolve({
        ok,
        sessionId: result?.session_id ?? sessionId,
        text,
        data: result?.structured_output ?? null,
        cost: result?.total_cost_usd ?? null,
        why: ok ? '' : why,
        kind: ok ? '' : kindOf(why),
        window,
      });
    };
    child.on('error', (error) => {
      errors += error.message;
      end(-1);
    });
    child.on('close', end);
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}

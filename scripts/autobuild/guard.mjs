// Claude Code runs this before every shell command of a session, and refuses the command on exit code 2.
//
// Twice, Docker Desktop and all its containers went down in the second in which a session ended a program
// from Git Bash: once with "kill", once when a "timeout" ran out. The likely reason: Git Bash also ends
// everything whose parent has the same process id, without a look at which one is older. Windows gives
// ids out again, and the program that started Docker Desktop is long gone.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Where a command can start: a line, after ; & | ( { ` ! or a quote, and after words like "do" or A=1.
const WORDS = String.raw`(?:(?:do|then|else|elif|if|while|until|time|exec|command|env|nohup|sudo|xargs|\w+=\S*)\s+)*`;
const START = String.raw`(?:^|[;&|({\`!"'])\s*${WORDS}(?:\/usr)?(?:\/bin\/)?`;
// The same without quotes, except after "bash -c": these words are common inside a text.
const STRICT = String.raw`(?:^|[;&|({\`!]|-c(?:ommand)?\s+["'])\s*${WORDS}`;
const TIMEOUT = new RegExp(
  `${START}timeout(?:\\.exe)?\\s+(?:["']?[\\d.$]|-[ksvf]\\b|--(?:kill|signal|foreground|preserve|verbose))`,
  'm',
);
const KILL = new RegExp(`${START}(?:kill|pkill|killall)(?:\\.exe)?\\s+["']?[-%$\\d\\w]`, 'm');
const STOP = new RegExp(
  `${STRICT}(?:taskkill(?:\\.exe)?|stop-process|spps|stop-service|restart-service|stop-computer|restart-computer)\\b|\\|\\s*(?:stop-process|spps|kill)\\b|${STRICT}wsl(?:\\.exe)?\\s+(?:--shutdown|--terminate|-t|--unregister)\\b`,
  'im',
);
// Only what looks, and only own containers that remove themselves.
const DOCKER = new RegExp(
  `${STRICT}docker(?:\\.exe)?\\s+(?!(?:ps|images|info|version|--version|inspect|logs|pull|help)\\b|image\\s+(?:ls|inspect)\\b|container\\s+(?:ls|inspect)\\b|run\\s(?:[^\\n;|&]*\\s)?--rm\\b)`,
  'im',
);

const RUN = /autobuild(?::|\.mjs["']?\s+)(?:start|stop|run|lane|plan)\b/;

const END =
  'To end a program that you started, look up its Windows process id and use "node scripts/autobuild/end.mjs <id>". It checks that the program is yours.';

export function refusal(command, tool = 'Bash') {
  if (tool !== 'PowerShell' && TIMEOUT.test(command))
    return `"timeout" is blocked in Git Bash. It can end programs that are not yours, and it has taken down Docker Desktop with the owner's other projects. Use the "timeout" setting of this tool, or the limit of the program itself, such as "--testTimeout" of Vitest or "--max-time" of curl.`;
  if (KILL.test(command))
    return `"kill" is blocked. It can end programs that are not yours, and it has taken down Docker Desktop with the owner's other projects. ${END}`;
  if (STOP.test(command))
    return `Stopping programs this way is blocked, because other work is running on this computer. ${END}`;
  if (RUN.test(command)) return 'Only the owner starts and stops the run that you are part of.';
  if (DOCKER.test(command))
    return 'This Docker command is blocked, because the containers on this computer belong to other projects. You may look ("docker ps", "docker logs"), and start your own container with "docker run --rm". For the Linux test, use "pnpm autobuild:linux", or "pnpm autobuild:linux <command>".';
  return '';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { tool_name: tool, tool_input: input } = JSON.parse(readFileSync(0, 'utf8'));
  const why = refusal(input?.command ?? '', tool);
  if (why) {
    console.error(why);
    process.exit(2);
  }
}

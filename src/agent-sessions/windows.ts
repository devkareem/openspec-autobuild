// Asks Windows about its programs, and ends single ones by their own number. One PowerShell stays open for
// this, because each start of it takes a second or more. It ends by itself when this program ends.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import type { Socket } from 'node:net';
import { join } from 'node:path';
import type { Program } from './family.js';

/** The full path, because Windows would look into the current folder first. */
const POWERSHELL = join(
  process.env.SystemRoot ?? 'C:\\Windows',
  'System32/WindowsPowerShell/v1.0/powershell.exe',
);

/**
 * Windows gives the number of a program to nobody else while somebody holds on to that program. So this
 * takes hold of all programs first, reads their start times, and only then asks who has which number and
 * parent. The other way around, a number could have been given to a stranger in between.
 */
const LIST = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Programs {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Entry {
    public uint Size, Usage, Id;
    public IntPtr Heap;
    public uint Module, Threads, Parent;
    public int Priority;
    public uint Flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
  }
  [DllImport("kernel32", SetLastError = true)]
  static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint id);
  [DllImport("kernel32", CharSet = CharSet.Unicode)]
  static extern bool Process32FirstW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32", CharSet = CharSet.Unicode)]
  static extern bool Process32NextW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32")]
  static extern IntPtr OpenProcess(uint access, bool inherit, uint id);
  [DllImport("kernel32")]
  static extern bool GetProcessTimes(IntPtr program, out long started, out long ended, out long kernel, out long user);
  [DllImport("kernel32")]
  static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32", CharSet = CharSet.Unicode)]
  static extern IntPtr CreateJobObjectW(IntPtr attributes, string name);
  [DllImport("kernel32")]
  static extern bool AssignProcessToJobObject(IntPtr job, IntPtr program);
  [DllImport("kernel32")]
  static extern bool IsProcessInJob(IntPtr program, IntPtr job, out bool isIn);

  static long TimeOf(IntPtr handle) {
    long started, ended, kernel, user;
    bool isKnown = GetProcessTimes(handle, out started, out ended, out kernel, out user) && ended == 0;
    return isKnown ? started / 10000 - 11644473600000 : -1;
  }

  // A group in which Windows itself puts everything that this program starts. It has no limits and ends
  // nobody. It only tells later who belongs to it.
  static readonly Dictionary<string, IntPtr> groups = new Dictionary<string, IntPtr>();
  // Gives back when it was started, or -1.
  public static long Follow(string mark, uint id, uint parent, long after, long before) {
    IntPtr handle = OpenProcess(0x1101, false, id);
    if (handle == IntPtr.Zero) return -1;
    try {
      long time = TimeOf(handle);
      if (time < after || time > before) return -1;
      if (!Snapshot().Exists(entry => entry.Id == id && entry.Parent == parent)) return -1;
      IntPtr job = CreateJobObjectW(IntPtr.Zero, null);
      if (job == IntPtr.Zero) return -1;
      if (AssignProcessToJobObject(job, handle)) { groups[mark] = job; return time; }
      CloseHandle(job);
      return -1;
    } finally { CloseHandle(handle); }
  }

  public static void Forget(string mark) {
    IntPtr job;
    if (!groups.TryGetValue(mark, out job)) return;
    groups.Remove(mark);
    CloseHandle(job);
  }

  static List<Entry> Snapshot() {
    IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
    if (snapshot == new IntPtr(-1)) throw new System.ComponentModel.Win32Exception();
    try {
      var all = new List<Entry>();
      var entry = new Entry();
      entry.Size = (uint)Marshal.SizeOf(typeof(Entry));
      for (bool more = Process32FirstW(snapshot, ref entry); more; more = Process32NextW(snapshot, ref entry))
        all.Add(entry);
      return all;
    } finally { CloseHandle(snapshot); }
  }

  public static string List(string mark) {
    IntPtr job;
    bool isGroup = groups.TryGetValue(mark, out job);
    var held = new Dictionary<uint, IntPtr>();
    try {
      foreach (Entry entry in Snapshot()) {
        IntPtr handle = OpenProcess(0x1000, false, entry.Id);
        if (handle != IntPtr.Zero) held[entry.Id] = handle;
      }
      var text = new StringBuilder();
      foreach (Entry entry in Snapshot()) {
        IntPtr handle;
        if (!held.TryGetValue(entry.Id, out handle)) continue;
        long time = TimeOf(handle);
        if (time < 0) continue;
        bool isIn = false;
        if (isGroup) IsProcessInJob(handle, job, out isIn);
        text.Append(entry.Id + " " + entry.Parent + " " + time + " " + (isIn ? "in " : "- ") + entry.Name + "\\n");
      }
      return text.ToString();
    } finally { foreach (IntPtr handle in held.Values) CloseHandle(handle); }
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Found {
    public uint Attributes;
    public System.Runtime.InteropServices.ComTypes.FILETIME Created, Read, Written;
    public uint SizeHigh, SizeLow, Tag, Reserved;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string Short;
  }
  [DllImport("kernel32", CharSet = CharSet.Unicode)]
  static extern IntPtr FindFirstFileW(string path, out Found found);
  [DllImport("kernel32")]
  static extern bool FindClose(IntPtr search);

  // This looks at the link itself and never at what is behind it.
  public static string LinkType(string path) {
    Found found;
    IntPtr search = FindFirstFileW(path, out found);
    if (search == new IntPtr(-1)) return "unknown";
    FindClose(search);
    if ((found.Attributes & 0x400) == 0) return "unknown";
    if (found.Tag == 0xA0000003) return "junction";
    if (found.Tag != 0xA000000C) return "unknown";
    return (found.Attributes & 0x10) == 0 ? "file" : "dir";
  }
}`;

/**
 * It reads one line for each question:
 *   follow <mark> <number> <parent> <time> <time>
 *                                          puts the program in a group that this parent has started between
 *                                          these times, and says when that was
 *   forget <mark>
 *   look <mark> [<number> <start time>]... ends these programs, and lists all that are there then
 *   links <path>...                        says what kind of link each is. The paths are in base64
 * Before it ends one, it takes hold of it and compares the start time. The time before the end is certain
 * too, for one that needs long.
 */
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${LIST}
'@
function Get-Time($date) { ([DateTimeOffset]$date).ToUnixTimeMilliseconds() }
function Write-Line($text) { [Console]::Out.WriteLine($text) }
function Stop-One([int]$id, [long]$started) {
  try {
    $program = [Diagnostics.Process]::GetProcessById($id)
    $null = $program.Handle
    if ((Get-Time $program.StartTime) -ne $started) { return }
    $until = [DateTimeOffset]::UtcNow
    $program.Kill()
    if ($program.WaitForExit(5000)) { $until = $program.ExitTime }
    Write-Line "ended $id $(Get-Time $until)"
  } catch { }
}
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $words = @($line -split ' ' | Where-Object { $_ })
    if ($words[0] -eq 'follow') {
      $time = [Programs]::Follow($words[1], $words[2], $words[3], $words[4], $words[5])
      if ($time -ge 0) { Write-Line "followed $time" }
    }
    if ($words[0] -eq 'forget') { [Programs]::Forget($words[1]) }
    if ($words[0] -eq 'look') {
      for ($i = 2; $i + 1 -lt $words.Count; $i += 2) { Stop-One $words[$i] $words[$i + 1] }
      Write-Line "asked $(Get-Time ([DateTimeOffset]::UtcNow))"
      [Console]::Out.Write([Programs]::List($words[1]))
    }
    if ($words[0] -eq 'links') {
      for ($i = 1; $i -lt $words.Count; $i++) {
        $path = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($words[$i]))
        Write-Line "link $([Programs]::LinkType($path))"
      }
    }
    Write-Line 'done'
  } catch { Write-Line "failed $($_.Exception.Message -replace '\\s+', ' ')" }
}`;

/** This only ends a PowerShell that hangs. A busy computer can need many seconds for an answer. */
const LONGEST = 2 * 60_000;

/** Answers one question after the other. */
class Shell {
  readonly #child: ChildProcessWithoutNullStreams;
  #rest = '';
  #lines: string[] = [];
  #answer: ((lines: string[] | Error) => void) | undefined;

  constructor() {
    this.#child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const { stdin, stdout, stderr } = this.#child;
    stdout.setEncoding('utf8');
    stdout.on('data', (text: string) => {
      this.#read(text);
    });
    stderr.resume();
    stdin.on('error', () => undefined);
    this.#child.on('error', (error) => {
      this.#end(error);
    });
    this.#child.on('exit', (code) => {
      this.#end(new Error(`PowerShell ended with code ${code ?? 'unknown'}.`));
    });
    // It must not keep this program from ending.
    this.#child.unref();
    for (const stream of [stdin, stdout, stderr]) (stream as unknown as Socket).unref();
  }

  ask(question: string): Promise<string[]> {
    const { stdin, stdout } = this.#child;
    const socket = stdout as unknown as Socket;
    socket.ref();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#end(new Error('PowerShell did not answer.'));
        this.#child.kill();
      }, LONGEST);
      this.#answer = (answer) => {
        clearTimeout(timer);
        socket.unref();
        this.#answer = undefined;
        if (answer instanceof Error) reject(answer);
        else resolve(answer);
      };
      this.#lines = [];
      stdin.write(`${question}\n`);
    });
  }

  #end(error: Error): void {
    this.#answer?.(error);
  }

  #read(text: string): void {
    const lines = (this.#rest + text).split(/\r?\n/);
    this.#rest = lines.pop() ?? '';
    for (const line of lines) {
      if (line === 'done') this.#answer?.(this.#lines);
      else if (line.startsWith('failed ')) this.#end(new Error(line.slice('failed '.length)));
      else this.#lines.push(line);
    }
  }
}

let shell: Shell | undefined;
let last: Promise<unknown> = Promise.resolve();

/** Asks one question. A new PowerShell gets a second and a third chance when something went wrong. */
async function ask(question: string): Promise<string[]> {
  for (let tries = 1; ; tries++)
    try {
      shell ??= new Shell();
      return await shell.ask(question);
    } catch (error) {
      shell = undefined;
      if (tries === 3) throw error;
    }
}

export interface WindowsLook {
  /** The time just before the list was made. */
  asked: number;
  list: Program[];
  /** When those ended that were ended for this question. */
  ended: Map<Program, number>;
}

/** One question at a time, whoever asks. */
function inTurn(question: string): Promise<string[]> {
  const answer = last.then(() => ask(question));
  last = answer.catch(() => undefined);
  return answer;
}

/** The kinds of links that Windows has, with the names that Node uses for them. */
export type LinkType = 'junction' | 'dir' | 'file';

/** The kind of each link, whatever it leads to, also when that is gone. Undefined for anything else. */
export async function linksInWindows(paths: readonly string[]): Promise<(LinkType | undefined)[]> {
  const words = paths.map((path) => Buffer.from(path, 'utf16le').toString('base64'));
  const lines = await inTurn(`links ${words.join(' ')}`);
  const kinds = lines.flatMap((line) => /^link (\w+)$/.exec(line)?.[1] ?? []);
  if (kinds.length !== paths.length) throw new Error('Windows did not name the kind of each link.');
  const known: readonly LinkType[] = ['junction', 'dir', 'file'];
  return kinds.map((kind) => known.find((one) => one === kind));
}

/** A mark is only a name, but nothing else may get into a line. */
const nameOf = (mark?: string) => (mark && /^[\w-]+$/.test(mark) ? mark : '-');

/** So far the clock of Node may be from that of Windows. It was up to two milliseconds behind. */
const APART = 1000;

/**
 * Lets Windows remember everything that this program starts, which we have started between these times. Gives
 * back when that was, in the time of Windows. Undefined when it is not possible, such as when it has ended
 * already. Windows is asked who has started it too, because the times alone are not exact enough to know
 * that it is not a stranger who got the same number.
 */
export async function followInWindows(
  mark: string,
  pid: number,
  after: number,
  before: number,
): Promise<number | undefined> {
  const times = `${after - APART} ${before + APART}`;
  const lines = await inTurn(`follow ${nameOf(mark)} ${pid} ${process.pid} ${times}`);
  const [, started] = lines.map((line) => /^followed (\d+)$/.exec(line)).find(Boolean) ?? [];
  return started === undefined ? undefined : Number(started);
}

export const forgetInWindows = (mark: string) => inTurn(`forget ${nameOf(mark)}`);

/**
 * Ends these programs, if each is still the one with its start time, and lists all that are there then.
 * Those that belong to the mark are marked.
 */
export async function askWindows(
  mark?: string,
  programs: readonly Program[] = [],
): Promise<WindowsLook> {
  const ends = programs.map(({ pid, started }) => ` ${pid} ${started}`).join('');
  const lines = await inTurn(`look ${nameOf(mark)}${ends}`);
  const list: Program[] = [];
  const ended = new Map<Program, number>();
  let asked: number | undefined;
  for (const line of lines) {
    const [first = '', second = '', third = '', isIn = '', ...name] = line.split(' ');
    if (first === 'asked') asked = Number(second);
    else if (first === 'ended') {
      const program = programs.find(({ pid }) => pid === Number(second));
      if (program) ended.set(program, Number(third));
    } else if (/^\d+$/.test(first))
      list.push({
        ...{ pid: Number(first), parent: Number(second), started: Number(third) },
        ...{ name: name.join(' '), marked: isIn === 'in' },
      });
  }
  if (asked === undefined || list.length === 0) throw new Error('Windows named no programs.');
  return { asked, list, ended };
}

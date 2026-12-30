// Which repository an address of Git means. The same one can be written in many ways, and SSH can have a
// name of its own for a computer. So addresses are never compared as they are written.
import { existsSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findOnPath, run } from '../../src/programs/index.ts';
import { git } from './git.ts';

/**
 * The addresses of a remote, the way Git uses them. Its settings can give an address a short form, or send
 * pushes somewhere else, so nobody reads them from the settings directly.
 */
export const addressesOf = (top: string, name: string, kind: 'reads' | 'pushes'): string[] =>
  git(top, ['remote', 'get-url', ...(kind === 'pushes' ? ['--push'] : []), '--all', name], {
    allow: [2],
  })
    .split('\n')
    .filter(Boolean);

export interface Where {
  /** The computer, or an empty text for a folder of this one. */
  host: string;
  /** Such as octocat/hello, as it was written, or the full path of a folder. */
  path: string;
}

const URL_FORM = /^([a-z][a-z0-9+.-]*):\/\/(?:[^/]*@)?(\[[^\]]*\]|[^/:]*)(?::\d*)?(.*)$/i;
/** git@github.com:octocat/hello.git. One letter in front of the ":" is a drive of Windows. */
const SHORT_FORM = /^(?:[^/@:]*@)?(\[[^\]]*\]|[^/\\:@]{2,}):(?!:)(.*)$/;

/** What SSH takes a name for, from the settings of the person. It connects to nobody for that. */
async function realHost(top: string, host: string, ssh: string | undefined): Promise<string> {
  // A name that begins with "-" would be an option.
  if (ssh === undefined || !/^\w[\w.-]*$/.test(host)) return host;
  const { out } = await run(ssh, ['-G', host], { cwd: top });
  return /^hostname (\S+)/m.exec(out)?.[1] ?? host;
}

const folder = (path: string): Where => {
  const found = [path, `${path}.git`].find((one) => existsSync(one)) ?? path;
  const real = existsSync(found) ? realpathSync.native(found) : found;
  return { host: '', path: real.replaceAll('\\', '/').replace(/(?<=.)(?:\/\.git)?\/*$/, '') };
};

export async function whereIs(
  top: string,
  address: string,
  ssh = findOnPath('ssh'),
): Promise<Where> {
  const [, scheme = '', urlHost = '', urlPath = ''] = URL_FORM.exec(address) ?? [];
  if (scheme.toLowerCase() === 'file' && !urlHost) return folder(fileURLToPath(address));
  const [, shortHost = '', shortPath = ''] = scheme ? [] : (SHORT_FORM.exec(address) ?? []);
  const written = (urlHost || shortHost).toLowerCase().replace(/\.$/, '');
  if (!written) return folder(resolve(top, address));
  const bySsh = !scheme || /ssh/i.test(scheme);
  const host = bySsh ? (await realHost(top, written, ssh)).toLowerCase() : written;
  return {
    host,
    path: (urlPath || shortPath)
      .replace(/^\/+/, '')
      .replace(/\/+$/, '')
      .replace(/\.git$/i, ''),
  };
}

/** Also www.github.com, and ssh.github.com for networks that block the usual way. */
export const isGitHub = ({ host }: Where) => /^(?:.+\.)?github\.com$/.test(host);

/** GitHub and the folders of Windows do not know a difference between a and A. */
const plain = (where: Where) =>
  isGitHub(where)
    ? `github.com ${where.path}`.toLowerCase()
    : where.host || process.platform !== 'win32'
      ? `${where.host} ${where.path}`
      : ` ${where.path}`.toLowerCase();

export const isSame = (one: Where, other: Where) => plain(one) === plain(other);

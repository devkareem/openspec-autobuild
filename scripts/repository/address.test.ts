import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newFolder, programFolder } from '../../test/helpers.js';
import { isGitHub, isSame, whereIs } from './address.ts';

// SSH can give a computer a name of its own. This stands in for "ssh -G", which prints what it means.
const ssh = join(
  programFolder(
    'ssh',
    "const name = process.argv.at(-1); console.log('user git\\nhostname ' + (/^(github-work|-.*)$/.test(name) ? 'github.com' : name) + '\\nport 22');",
  ),
  process.platform === 'win32' ? 'ssh.cmd' : 'ssh',
);
const top = newFolder();
const where = (address: string) => whereIs(top, address, ssh);

describe('the same repository on GitHub', () => {
  it.each([
    'https://github.com/octocat/x.git',
    'https://github.com/octocat/x',
    'https://GitHub.com/Octocat/X/',
    'http://github.com/octocat/x.git',
    'https://www.github.com/octocat/x.git',
    'https://github.com./octocat/x.git',
    'https://github.com:443/octocat/x.git',
    `https://${['octocat', 'a@b'].join(':')}@github.com/octocat/x.git`,
    'git@github.com:octocat/x.git',
    'github.com:octocat/x.git',
    'git@github.com:/octocat/x.git',
    'ssh://git@github.com/octocat/x.git',
    'ssh://git@github.com:22/octocat/x.git',
    `ssh://${['git', 'ssh.github.com'].join('@')}:443/octocat/x.git`,
    'git+ssh://git@github.com/octocat/x.git',
    'git://github.com/octocat/x.git',
    'git@github-work:octocat/x.git',
    'ssh://github-work/octocat/x.git',
  ])('is found in form %#', async (address) => {
    const one = await where(address);
    expect(isGitHub(one), address).toBe(true);
    expect(isSame(one, await where('https://github.com/octocat/x.git')), address).toBe(true);
    expect(isSame(one, await where('https://github.com/octocat/y.git'))).toBe(false);
  });

  it.each([
    'https://gitlab.com/octocat/x.git',
    'git@nas:octocat/x.git',
    'https://notgithub.com/octocat/x.git',
    'https://github.com.example.com/octocat/x.git',
    'https://example.com/github.com/octocat/x.git',
    '/srv/github.com/octocat/x.git',
    'C:\\github.com\\octocat\\x.git',
    '../github.com:octocat/x.git',
  ])('and not in another place, form %#', async (address) => {
    const one = await where(address);
    expect(isGitHub(one), address).toBe(false);
    expect(isSame(one, await where('https://github.com/octocat/x.git')), address).toBe(false);
  });

  it('is not found behind a name of SSH when there is no SSH that could say so', async () => {
    const one = await whereIs(top, 'git@github-work:octocat/x.git', '');
    expect(one).toEqual({ host: 'github-work', path: 'octocat/x' });
  });

  it('never gives a name to SSH that SSH would take for an option', async () => {
    const one = await where('ssh://-oProxyCommand=calc/octocat/x.git');
    // The stand-in would say github.com to that.
    expect(one.host).toBe('-oproxycommand=calc');
  });
});

it('the same folder is found in each way to write it', async () => {
  const folder = newFolder('a remote (é)');
  const all = [
    folder,
    `${folder}/`,
    join(folder, '..', 'a remote (é)'),
    new URL(`file:///${folder.replaceAll('\\', '/').replace(/^\//, '')}`).href,
    `file://localhost/${folder.replaceAll('\\', '/').replace(/^\//, '')}`,
  ];
  if (process.platform === 'win32') all.push(folder.toUpperCase(), folder.replaceAll('\\', '/'));
  for (const one of all) expect(isSame(await where(one), await where(folder)), one).toBe(true);
  expect(isSame(await where(newFolder('a remote (é)')), await where(folder))).toBe(false);
});

it('a folder on another computer is not looked for on this one', async () => {
  expect(await where('file://server/share/x.git')).toEqual({ host: 'server', path: 'share/x' });
});

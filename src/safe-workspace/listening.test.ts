import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { fromLsof, fromNetstat, fromTable, listening } from './listening.js';

const SERVER = `
const server = require('node:net').createServer();
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
process.stdin.on('data', () => server.close(() => console.log('closed')));
process.stdin.on('end', () => process.exit());`;

it('finds a program that listens, and knows when that one has ended', async () => {
  const own = createServer().listen(0, '127.0.0.1');
  await once(own, 'listening');
  const server = spawn(process.execPath, ['-e', SERVER], { stdio: ['pipe', 'pipe', 'inherit'] });
  const [text] = (await once(server.stdout, 'data')) as [Buffer];
  const port = Number(text.toString());

  const { all, isThere } = await listening();
  const found = all.find(({ ports }) => ports.includes(port));
  if (!found) throw new Error(`Nobody listens on ${port}.`);
  expect(found.program).toMatchObject({ pid: server.pid });
  expect(found.program?.name).toMatch(/node/i);
  expect(isThere(found)).toBe(true);
  // This program itself is no other one.
  const { port: ofTest } = own.address() as AddressInfo;
  expect(all.some(({ ports }) => ports.includes(ofTest))).toBe(false);
  own.close();

  // A program that only closes its port has not stopped.
  server.stdin.write('close');
  await once(server.stdout, 'data');
  const closed = await listening();
  expect(closed.all.some(({ ports }) => ports.includes(port))).toBe(false);
  expect(closed.isThere(found)).toBe(true);
  server.stdin.end();
  await once(server, 'exit');
  expect((await listening()).isThere(found)).toBe(false);
});

it('reads the list of Windows in every language', () => {
  const list = `
Aktive Verbindungen

  Proto  Lokale Adresse         Remoteadresse          Status           PID
  TCP    0.0.0.0:4001           0.0.0.0:0              ABHÖREN          111
  TCP    127.0.0.1:4002         127.0.0.1:50001        HERGESTELLT      222
  TCP    [::]:4003              [::]:0                 ABHÖREN          333
  UDP    0.0.0.0:4004           *:*                                     444
`;
  expect(fromNetstat(list.replaceAll('\n', '\r\n'))).toEqual([
    { port: 4001, pid: 111 },
    { port: 4003, pid: 333 },
  ]);
});

it('reads the list of macOS', () => {
  const list = 'p111\nf12\nn*:4001\nf13\nn127.0.0.1:4002\np333\nf5\nn[::1]:4003\n';
  expect(fromLsof(list)).toEqual([
    { port: 4001, pid: 111 },
    { port: 4002, pid: 111 },
    { port: 4003, pid: 333 },
  ]);
  expect(fromLsof('')).toEqual([]);
});

it('reads the tables of Linux', () => {
  const table = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:0FA1 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 7001 1 0000000000000000 100 0 0 10 0
   1: 0100007F:0FA2 0100007F:C351 01 00000000:00000000 00:00000000 00000000  1000        0 7002 1 0000000000000000 20 4 30 10 -1
   2: 00000000000000000000000001000000:0FA3 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000     0        0 7003 1 0000000000000000 100 0 0 10 0
`;
  expect(fromTable(table)).toEqual([
    { port: 4001, socket: '7001' },
    { port: 4003, socket: '7003' },
  ]);
});

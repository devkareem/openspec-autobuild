import { describe, expect, it } from 'vitest';
import { Secrets } from './secrets.js';

const PLACE = '[secret KEY]';

describe('A secret is replaced', () => {
  it.each([
    ['an ordinary one', 'a1b2c3d4'],
    ['with signs of patterns', 'a.b*c+(d)[e]{f}|^$\\-/'],
    ['with quotes and a line break', 'say "hi"\\n and\n\tbye'],
    ['with letters of other scripts', 'schlüssel-計画-🔑'],
    ['a short one', 'x9'],
    ['with spaces around it', '  a1b2c3d4  '],
  ])('in every common spelling: %s', (_, secret) => {
    const secrets = new Secrets({ KEY: secret });
    const json = JSON.stringify({ text: `before ${secret} after` });
    for (const text of [
      `before ${secret} after`,
      `${secret}${secret}`,
      json,
      JSON.stringify({ inner: json }),
      `https://example.com/?key=${encodeURIComponent(secret)}&x=1`,
    ]) {
      const clean = secrets.clean(text);
      expect(clean).toContain(PLACE);
      expect(secrets.clean(clean)).toBe(clean);
      for (const form of [secret.trim(), JSON.stringify(secret.trim()).slice(1, -1)])
        expect(clean.replaceAll(PLACE, '')).not.toContain(form);
    }
    const line = secrets.cleanLine(json);
    expect((JSON.parse(line) as { text: string }).text).toContain(PLACE);
  });

  it('also line by line, when it has several', () => {
    const lines = ['-----BEGIN MADE UP-----', 'AAAABBBBCCCCDDDD', 'EEEEFFFFGGGGHHHH', 'end'];
    const secrets = new Secrets({ KEY: lines.join('\n') });
    expect(secrets.clean(`x\n${lines.join('\r\n')}\n`)).toBe(
      `x\n${PLACE}\r\n${PLACE}\r\n${PLACE}\r\nend\n`,
    );
    expect(secrets.clean('This is the end.')).toBe('This is the end.');
  });

  it('as a number, as the name of a part, and never by breaking the JSON', () => {
    const secrets = new Secrets({ KEY: '12345678', TYPE: 'result', ONE: '1' });
    const line = '{"type":"result","pin":12345678,"list":[true,null,2.5,"1"],"12345678":{}}';
    expect(JSON.parse(secrets.cleanLine(line))).toEqual({
      ...{ type: '[secret TYPE]', pin: PLACE, list: [true, null, 2.5, '[secret ONE]'] },
      [PLACE]: {},
    });
  });

  it('the longest one first, and each under its own name', () => {
    const secrets = new Secrets({ SHORT: 'abc', LONG: 'abcdef', EMPTY: '', SPACE: '  ' });
    expect(secrets.clean('abcdef abc a b')).toBe('[secret LONG] [secret SHORT] a b');
  });

  it('while everything else stays exactly as it was', () => {
    const line = '{ "big": 12345678901234567890, "a": 1.0, "u": "\\u00e9" }';
    expect(new Secrets({ KEY: 'other' }).cleanLine(line)).toBe(line);
    expect(new Secrets({}).cleanLine(line)).toBe(line);
    expect(new Secrets({}).clean('text')).toBe('text');
  });
});

import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readJson, readLines, readLock, sha256File, verifyInputs, writeJson } from '../src/io';

const dir = mkdtempSync(join(tmpdir(), 'pipeline-io-'));

async function collect(lines: AsyncIterable<string>): Promise<string[]> {
  const out: string[] = [];
  for await (const line of lines) out.push(line);
  return out;
}

describe('io', () => {
  it('reads plain and gzipped files line by line', async () => {
    writeFileSync(join(dir, 'a.txt'), 'one\r\ntwo\n');
    writeFileSync(join(dir, 'a.txt.gz'), gzipSync('one\ntwo\n'));
    expect(await collect(readLines(join(dir, 'a.txt')))).toEqual(['one', 'two']);
    expect(await collect(readLines(join(dir, 'a.txt.gz')))).toEqual(['one', 'two']);
  });

  it('writes stable JSON with a trailing newline', () => {
    writeJson(join(dir, 'x.json'), { b: 1 });
    expect(readFileSync(join(dir, 'x.json'), 'utf8')).toBe('{\n  "b": 1\n}\n');
    expect(readJson(join(dir, 'x.json'))).toEqual({ b: 1 });
    expect(readLock(join(dir, 'missing.json'))).toEqual({});
  });

  it('verifies and updates input hashes', async () => {
    const file = join(dir, 'input.csv');
    writeFileSync(file, 'data');
    const hash = await sha256File(file);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);

    const entry = {
      name: 'S',
      version: null,
      url: 'u',
      license: 'l',
      downloaded_at: null,
      files: {},
    };
    const lock = { src: entry };
    expect(await verifyInputs(lock, 'other', [file], false)).toEqual([
      'В sources.lock.json нет источника "other"',
    ]);
    expect(await verifyInputs(lock, 'src', [file], false)).toEqual([
      expect.stringContaining('не зафиксирован'),
    ]);
    expect(await verifyInputs(lock, 'src', [file], true)).toEqual([]);
    expect(entry.files).toEqual({ 'input.csv': hash });
    expect(await verifyInputs(lock, 'src', [file], false)).toEqual([]);
    writeFileSync(file, 'changed');
    expect(await verifyInputs(lock, 'src', [file], false)).toEqual([
      expect.stringContaining('не совпадает'),
    ]);
  });
});

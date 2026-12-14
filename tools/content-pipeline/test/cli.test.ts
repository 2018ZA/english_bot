import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const fixtures = join(import.meta.dirname, 'fixtures');

function run(args: string[]): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, ['--import', 'tsx', 'src/cli.ts', ...args], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: 0, out };
  } catch (error) {
    const e = error as { status: number; stdout: string; stderr: string };
    return { code: e.status, out: `${e.stdout}${e.stderr}` };
  }
}

describe('CLI', () => {
  let dir: string;
  let lock: string;
  const p = (name: string) => join(dir, name);

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'pipeline-'));
    lock = p('sources.lock.json');
    copyFileSync(join(root, 'sources.lock.json'), lock);
  });

  it('refuses inputs whose hashes are not locked', () => {
    const result = run([
      'words',
      '--cefrj',
      join(fixtures, 'cefrj.csv'),
      '--kaikki',
      join(fixtures, 'kaikki.jsonl'),
      '--out',
      p('a.json'),
      '--lock',
      lock,
    ]);
    expect(result.code).toBe(1);
    expect(result.out).toContain('хеш не зафиксирован');
  });

  it('runs words → examples → export reproducibly', () => {
    const words = (out: string, extra: string[] = []) =>
      run([
        'words',
        '--cefrj',
        join(fixtures, 'cefrj.csv'),
        '--kaikki',
        join(fixtures, 'kaikki.jsonl'),
        '--out',
        out,
        '--lock',
        lock,
        ...extra,
      ]);
    expect(words(p('a.json'), ['--update-lock']).code).toBe(0);
    const locked = JSON.parse(readFileSync(lock, 'utf8'));
    expect(Object.keys(locked.cefrj.files)).toEqual(['cefrj.csv']);

    const second = words(p('b.json'), ['--report', p('report.json')]);
    expect(second.code).toBe(0);
    expect(readFileSync(p('a.json'), 'utf8')).toBe(readFileSync(p('b.json'), 'utf8'));
    expect(JSON.parse(readFileSync(p('report.json'), 'utf8'))).toMatchObject({
      cefrj_version: '1.5',
      matched: 6,
    });

    const examples = run([
      'examples',
      '--words',
      p('a.json'),
      '--cefrj',
      join(fixtures, 'cefrj.csv'),
      '--tatoeba',
      join(fixtures, 'tatoeba'),
      '--out',
      p('c.json'),
      '--lock',
      lock,
      '--update-lock',
    ]);
    expect(examples.code).toBe(0);
    expect(examples.out).toContain('"needs_example"');

    const exported = run(['export', '--words', p('c.json'), '--out', p('words.json')]);
    expect(exported.code).toBe(0);
    const file = JSON.parse(readFileSync(p('words.json'), 'utf8'));
    expect(file.type).toBe('words');
    expect(file.items.length).toBeGreaterThan(0);
  });

  it('fails on a changed input and on schema errors', () => {
    const changed = p('cefrj.csv');
    writeFileSync(changed, `${readFileSync(join(fixtures, 'cefrj.csv'), 'utf8')}cat,noun,A1,,,\n`);
    const result = run([
      'words',
      '--cefrj',
      changed,
      '--kaikki',
      join(fixtures, 'kaikki.jsonl'),
      '--out',
      p('d.json'),
      '--lock',
      lock,
    ]);
    expect(result.code).toBe(1);
    expect(result.out).toContain('не совпадает');

    const draft = JSON.parse(readFileSync(p('c.json'), 'utf8'));
    const ok = draft.items.find((w: { flags: string[] }) => w.flags.length === 0);
    writeFileSync(
      p('bad.json'),
      JSON.stringify({ type: 'words-draft', items: [{ ...ok, ipa: '' }] }),
    );
    const bad = run(['export', '--words', p('bad.json'), '--out', p('e.json')]);
    expect(bad.code).toBe(1);
    expect(bad.out).toContain('не прошли схему');
  });

  it('prints usage for an unknown command and missing params', () => {
    expect(run(['nope']).out).toContain('Команда');
    expect(run(['export']).out).toContain('--words');
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as client from '../src/client';
import {
  buildOpenApi,
  ERROR_CODE_LIST,
  patchReferralLinkRequestSchema,
  patchSettingsRequestSchema,
} from '../src/index';

type Doc = {
  openapi: string;
  info: { version: string };
  paths: Record<string, Record<string, Record<string, unknown>>>;
  components?: { securitySchemes?: Record<string, unknown> };
};

describe('buildOpenApi', () => {
  const doc = buildOpenApi('1.2.3') as Doc;

  it('builds an OpenAPI 3 document with the given version', () => {
    expect(doc.openapi).toMatch(/^3\./);
    expect(doc.info.version).toBe('1.2.3');
  });

  it('documents every route with a summary and responses', () => {
    const operations = Object.values(doc.paths).flatMap((methods) => Object.values(methods));
    expect(operations.length).toBeGreaterThan(30);
    for (const op of operations) {
      expect(op.summary).toEqual(expect.any(String));
      expect(op.responses).toBeDefined();
    }
  });

  it('describes query parameters and request bodies from the schemas', () => {
    const activity = doc.paths['/api/v1/admin/activity']?.get as { parameters: { name: string }[] };
    expect(activity.parameters.map((p) => p.name)).toEqual(
      expect.arrayContaining(['from', 'to', 'granularity']),
    );
    const answers = doc.paths['/api/v1/sessions/{id}/answers']?.post as {
      requestBody: { content: Record<string, unknown> };
    };
    expect(Object.keys(answers.requestBody.content)).toEqual(['application/json']);
  });

  it('is stable: the same input gives the same document', () => {
    expect(JSON.stringify(buildOpenApi('1.2.3'))).toBe(JSON.stringify(doc));
  });
});

describe('точка входа client', () => {
  it('экспортирует константы и чистые функции', () => {
    expect(client.ERROR_CODE_LIST).toEqual(ERROR_CODE_LIST);
    expect(client.normalizeAnswer('  I’m   Fine! ')).toBe("i'm fine");
    expect(client.isNicknameFormatValid('Ann_1')).toBe(true);
  });

  it('не тянет zod в бандл фронтендов', () => {
    const source = readFileSync(join(import.meta.dirname, '../src/client.ts'), 'utf8');
    const runtimeImports = source
      .split('\n')
      .filter((l) => /^export (\*|\{)/.test(l))
      .map((l) => l.match(/from '(.+)'/)?.[1]);
    expect(runtimeImports).toEqual(['./constants', './normalize']);
    for (const file of ['constants.ts', 'normalize.ts']) {
      expect(readFileSync(join(import.meta.dirname, '../src', file), 'utf8')).not.toMatch(
        /from 'zod'/,
      );
    }
  });
});

describe('PATCH-схемы админки', () => {
  it('требуют хотя бы одно поле', () => {
    expect(patchSettingsRequestSchema.safeParse({}).success).toBe(false);
    expect(patchReferralLinkRequestSchema.safeParse({}).success).toBe(false);
    expect(patchSettingsRequestSchema.safeParse({ churn_threshold_days: 14 }).success).toBe(true);
    expect(patchReferralLinkRequestSchema.safeParse({ status: 'paused' }).success).toBe(true);
  });
});

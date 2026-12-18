import { existsSync, readFileSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../server/app.js';
import {
  ORGANIZATION_CAPABILITIES,
  ORGANIZATION_ROLES,
  canPerform,
  capabilitiesForRole,
} from '../server/organization-policy.js';

const docUrl = new URL('../docs/programmes-and-milestones.md', import.meta.url);
const document = readFileSync(docUrl, 'utf8');
const origin = 'http://localhost:5173';

const ORG_A = 'GORGANIZATIONAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const ORG_B = 'GORGANIZATIONBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB';

function documentedCapabilities(role: string): string[] {
  const row = document.split('\n').find((line) => line.startsWith('| `' + role + '`'));
  expect(row, `role ${role} is documented`).toBeDefined();
  const cell = row!.split('|')[2]!;
  return [...cell.matchAll(/`([^`]+)`/g)].map((match) => match[1]!);
}

describe('programmes and milestones documentation', () => {
  it('documents the same role capabilities as the membership policy', () => {
    for (const role of ORGANIZATION_ROLES) {
      expect(documentedCapabilities(role)).toEqual([...capabilitiesForRole(role)]);
    }
  });

  it('matches the documented allowed and denied ownership examples', () => {
    const manager = { organizationWallet: ORG_A, role: 'manager' };
    expect(canPerform(manager, ORG_A, 'record:create')).toBe(true);
    expect(canPerform(manager, ORG_B, 'record:create')).toBe(false);
    expect(canPerform({ organizationWallet: ORG_A, role: 'auditor' }, ORG_A, 'record:create')).toBe(
      false,
    );
  });

  it('does not promise programme or milestone capabilities that do not exist', () => {
    expect(document).toContain('There are no `programme:*` or `milestone:*` capabilities yet.');
    expect(ORGANIZATION_CAPABILITIES.filter((c) => /^(programme|milestone):/.test(c))).toEqual([]);
  });

  it('does not promise programme or milestone routes that do not exist', async () => {
    expect(document).toContain('`/api/programmes` returns `404`');
    expect(document).toContain('`/api/milestones` returns `404`');
    for (const path of ['/api/programmes', '/api/milestones']) {
      const response = await request(app).get(path).set('Origin', origin);
      expect(response.status).toBe(404);
      expect(response.body).toEqual({ error: 'Route not found.' });
    }
    const transition = await request(app)
      .post('/api/milestones/example/transitions')
      .set('Origin', origin)
      .send({});
    expect(transition.status).toBe(404);
    expect(transition.body).toEqual({ error: 'Route not found.' });
  });

  it('keeps reported completion separate from independent verification', () => {
    expect(document).toMatch(/## Completion is not independent verification/);
    expect(document).toMatch(/still a claim by that organization/);
  });

  it('has relative links that resolve to files in the repository', () => {
    const links = [...document.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map((match) => match[1]!);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links.filter((href) => !/^[a-z]+:/i.test(href))) {
      expect(existsSync(new URL(link, docUrl)), link).toBe(true);
    }
  });
});

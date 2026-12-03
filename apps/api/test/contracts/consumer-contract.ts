import { expect } from 'vitest';
import request from 'supertest';
import type { ConsumerFixture, ConsumerName } from './consumer-fixture';

/** Structured observation so a 500 cannot masquerade as a correct denial. */
export type Observation = {
  status: number;
  hasFact: boolean;
  text: string;
};

type Probe = (fx: ConsumerFixture, token: string) => Promise<Observation>;

async function get(server: any, token: string, path: string): Promise<Observation> {
  const r = await request(server).get(path).set('authorization', `Bearer ${token}`);
  return {
    status: r.status,
    hasFact: false,
    text: JSON.stringify(r.body ?? ''),
  };
}

function withFact(obs: Observation, hasFact: boolean): Observation {
  return { ...obs, hasFact: obs.status === 200 && hasFact };
}

export const CONSUMERS: Record<ConsumerName, Probe> = {
  project: async (fx, token) => {
    const obs = await get(fx.server, token, `/projects/${fx.projectId}`);
    return withFact(obs, obs.text.includes(fx.projectId));
  },
  assets: async (fx, token) => {
    const obs = await get(fx.server, token, `/projects/${fx.projectId}/assets`);
    return withFact(obs, obs.text.includes(fx.assetId));
  },
  file: async (fx, token) => {
    const obs = await get(fx.server, token, `/files/${fx.fileId}`);
    return withFact(obs, true);
  },
  handover: async (fx, token) => {
    const obs = await get(fx.server, token, `/handovers/${fx.handoverId}`);
    return withFact(obs, obs.text.includes(fx.handoverId));
  },
  anchor: async (fx, token) => {
    const obs = await get(fx.server, token, `/anchors/${fx.anchorId}`);
    return withFact(obs, obs.text.includes(fx.projectId));
  },
  schedule: async (fx, token) => {
    const obs = await get(fx.server, token, '/schedule/me');
    return withFact(obs, obs.text.includes(fx.taskTitle));
  },
  inbox: async (fx, token) => {
    const obs = await get(fx.server, token, '/inbox/me');
    return withFact(obs, obs.text.includes(fx.taskTitle));
  },
  search: async (fx, token) => {
    const obs = await get(
      fx.server,
      token,
      '/search?q=' + encodeURIComponent('契约内部项目'),
    );
    return withFact(obs, obs.text.includes(fx.projectId));
  },
};

/** Explicit registry: a new read surface must be added here and in CONSUMERS. */
export const CONSUMER_MANIFEST: Record<ConsumerName, { endpoint: string; owner: string }> = {
  project: { endpoint: '/projects/:id', owner: 'collaboration' },
  assets: { endpoint: '/projects/:id/assets', owner: 'knowledge' },
  file: { endpoint: '/files/:id', owner: 'knowledge' },
  handover: { endpoint: '/handovers/:id', owner: 'knowledge' },
  anchor: { endpoint: '/anchors/:id', owner: 'discovery' },
  schedule: { endpoint: '/schedule/me', owner: 'collaboration' },
  inbox: { endpoint: '/inbox/me', owner: 'discovery' },
  search: { endpoint: '/search', owner: 'discovery' },
};

export type ConsumerMatrix = Record<ConsumerName, boolean>;

/**
 * The harness distinguishes ALLOW (200 with the fact), DENY/ABSENT (403/404 or
 * 200 without the fact) and ERROR (5xx/401 or a leak of identifiers) instead of
 * treating every non-200 as a correct denial.
 */
export async function assertConsumerMatrix(
  fx: ConsumerFixture,
  token: string,
  expected: ConsumerMatrix,
  label: string,
) {
  expect(Object.keys(expected).sort(), `${label}: matrix incomplete`).toEqual(
    Object.keys(CONSUMERS).sort(),
  );
  for (const [name, probe] of Object.entries(CONSUMERS)) {
    const obs = await probe(fx, token);
    const want = expected[name as ConsumerName];
    if (want) {
      expect(obs.status, `${label}: ${name} status`).toBe(200);
      expect(obs.hasFact, `${label}: ${name} fact`).toBe(true);
    } else {
      expect(obs.status, `${label}: ${name} must not error`).toBeLessThan(500);
      expect(obs.status, `${label}: ${name} must not be unauthenticated`).not.toBe(401);
      expect(obs.hasFact, `${label}: ${name} leaked fact`).toBe(false);
      expect(obs.text, `${label}: ${name} leaked project id`).not.toContain(fx.projectId);
      expect(obs.text, `${label}: ${name} leaked task title`).not.toContain(fx.taskTitle);
    }
  }
}

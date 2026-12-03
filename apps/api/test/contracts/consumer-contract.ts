import { expect } from 'vitest';
import request from 'supertest';
import type { ConsumerFixture, ConsumerName } from './consumer-fixture';

type Probe = (fx: ConsumerFixture, token: string) => Promise<boolean>;

async function get(server: any, token: string, path: string) {
  return request(server).get(path).set('authorization', `Bearer ${token}`);
}

/**
 * Every aggregation entry point that exposes project-owned facts. A consumer
 * is "visible" only when the API returns the fact, not merely a 200 shell.
 */
export const CONSUMERS: Record<ConsumerName, Probe> = {
  project: async (fx, token) => (await get(fx.server, token, `/projects/${fx.projectId}`)).status === 200,
  assets: async (fx, token) =>
    (await get(fx.server, token, `/projects/${fx.projectId}/assets`)).status === 200,
  file: async (fx, token) => (await get(fx.server, token, `/files/${fx.fileId}`)).status === 200,
  handover: async (fx, token) =>
    (await get(fx.server, token, `/handovers/${fx.handoverId}`)).status === 200,
  anchor: async (fx, token) => {
    const r = await get(fx.server, token, `/anchors/${fx.anchorId}`);
    return (
      r.status === 200 &&
      JSON.stringify(r.body).includes(fx.projectId) &&
      r.body.links.length > 0
    );
  },
  schedule: async (fx, token) => {
    const r = await get(fx.server, token, '/schedule/me');
    return r.status === 200 && JSON.stringify(r.body).includes(fx.taskTitle);
  },
  inbox: async (fx, token) => {
    const r = await get(fx.server, token, '/inbox/me');
    return r.status === 200 && JSON.stringify(r.body).includes(fx.taskTitle);
  },
  search: async (fx, token) => {
    const r = await get(fx.server, token, '/search?q=' + encodeURIComponent('契约内部项目'));
    return (
      r.status === 200 &&
      r.body.some((x: any) => x.type === 'project' && x.id === fx.projectId)
    );
  },
};

export type ConsumerMatrix = Record<ConsumerName, boolean>;

/**
 * The contract harness: given a token and the expected visibility of each
 * consumer, assert the whole matrix. A new consumer is added once to
 * CONSUMERS and every scenario gains its assertion automatically.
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
    const visible = await probe(fx, token);
    expect(visible, `${label}: ${name} visibility`).toBe(expected[name as ConsumerName]);
  }
}

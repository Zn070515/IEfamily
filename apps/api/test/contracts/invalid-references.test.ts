import { test, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../setup';
import { resetAndSeed } from '../helpers';
import { pool } from '../../src/platform/db';
import { buildConsumerFixture, type ConsumerFixture } from './consumer-fixture';

let app: any;
let fx: ConsumerFixture;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
  fx = await buildConsumerFixture(app);
});

test('a link whose target disappears is hidden instead of breaking the anchor', async () => {
  const linked = await request(app)
    .post(`/anchors/${fx.anchorId}/links`)
    .set('authorization', `Bearer ${fx.ownerToken}`)
    .send({ kind: 'handover', refId: fx.handoverId, label: '即将失效的交接' });
  expect(linked.status).toBe(201);
  expect(linked.body.links.some((x: any) => x.kind === 'handover')).toBe(true);

  await pool.query('DELETE FROM handover_packages WHERE id = $1', [fx.handoverId]);

  const after = await request(app)
    .get(`/anchors/${fx.anchorId}`)
    .set('authorization', `Bearer ${fx.ownerToken}`);
  expect(after.status).toBe(200);
  expect(after.body.links.some((x: any) => x.kind === 'handover')).toBe(false);
  expect(after.body.links.some((x: any) => x.kind === 'project')).toBe(true);
});

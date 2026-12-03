import { test, expect, beforeAll } from 'vitest';
import { createApp } from '../setup';
import { resetAndSeed } from '../helpers';
import { buildConsumerFixture, setMembershipEnded, type ConsumerFixture } from './consumer-fixture';
import { assertConsumerMatrix } from './consumer-contract';

let app: any;
let fx: ConsumerFixture;

beforeAll(async () => {
  app = await createApp();
  await resetAndSeed(app);
  fx = await buildConsumerFixture(app);
});

test('active participant resolves every consumer', async () => {
  await assertConsumerMatrix(fx, fx.participantToken, {
    project: true,
    assets: true,
    file: true,
    handover: true,
    anchor: true,
    schedule: true,
    inbox: true,
    search: true,
  }, 'participant');
});

test('active non-participant sees no internal fact anywhere', async () => {
  await assertConsumerMatrix(fx, fx.nonParticipantToken, {
    project: false,
    assets: false,
    file: false,
    handover: false,
    anchor: false,
    schedule: false,
    inbox: false,
    search: false,
  }, 'non-participant');
});

test('pending members get no internal fact', async () => {
  await assertConsumerMatrix(fx, fx.pendingToken, {
    project: false,
    assets: false,
    file: false,
    handover: false,
    anchor: false,
    schedule: false,
    inbox: false,
    search: false,
  }, 'pending');
});

test('observers get no internal fact', async () => {
  await assertConsumerMatrix(fx, fx.observerToken, {
    project: false,
    assets: false,
    file: false,
    handover: false,
    anchor: false,
    schedule: false,
    inbox: false,
    search: false,
  }, 'observer');
});

test('successor department sees only the handover and its fixed files', async () => {
  await assertConsumerMatrix(fx, fx.successorToken, {
    project: false,
    assets: false,
    file: true,
    handover: true,
    anchor: false,
    schedule: false,
    inbox: false,
    search: false,
  }, 'successor');
});

test('leaving the department removes every consumer, including successor files', async () => {
  await setMembershipEnded(fx.participantId, true);
  try {
    await assertConsumerMatrix(fx, fx.participantToken, {
      project: false,
      assets: false,
      file: false,
      handover: false,
      anchor: false,
      schedule: false,
      inbox: false,
      search: false,
    }, 'ended-participant');
  } finally {
    await setMembershipEnded(fx.participantId, false);
  }
});

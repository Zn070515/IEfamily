import { test, expect, beforeAll } from 'vitest';
import { GamesService, QUESTION_COUNT } from '../src/contexts/experience/games/games.service';
import { resetAndSeed } from './helpers';
import { pool } from '../src/platform/db';

const games = new GamesService();

type Actor = { id: string; kind: 'member'; departmentCode: null };

async function actorOf(username: string): Promise<Actor> {
  const r = await pool.query('SELECT id FROM accounts WHERE username = $1', [username]);
  return { id: r.rows[0].id, kind: 'member', departmentCode: null };
}

beforeAll(async () => {
  await resetAndSeed();
});

test('full game: create, join, start, answer, majority scoring, finish', async () => {
  const a1 = await actorOf('a1');
  const b1 = await actorOf('b1');

  const room = await games.create(a1);
  expect(room.code).toHaveLength(6);

  const joined = await games.join(b1, room.code);
  expect(joined.players.map((p) => p.id).sort()).toEqual([a1.id, b1.id].sort());

  const started = await games.start(a1, room.id);
  expect(started.status).toBe('playing');
  expect(started.phase).toBe('answering');
  expect(started.round).toBe(1);
  expect(started.questionCount).toBe(QUESTION_COUNT);
  expect(started.question?.options).toHaveLength(4);

  for (let round = 1; round <= QUESTION_COUNT; round += 1) {
    expect((await games.state(a1, room.id)).phase).toBe('answering');

    const first = await games.answer(a1, room.id, round, 0);
    expect(first.allAnswered).toBe(false);
    const second = await games.answer(b1, room.id, round, 0);
    expect(second.allAnswered).toBe(true);

    const revealed = await games.reveal(null, room.id);
    if (round < QUESTION_COUNT) {
      expect(revealed.finished).toBe(false);
      expect(revealed.result.majority).toEqual([0]);
      const next = await games.advance(room.id);
      expect(next?.round).toBe(round + 1);
    } else {
      expect(revealed.finished).toBe(true);
      expect(await games.advance(room.id)).toBeNull();
    }
  }

  const finalState = await games.publicState(room.id);
  expect(finalState.status).toBe('finished');
  expect(finalState.players.every((p) => p.score === QUESTION_COUNT)).toBe(true);
});

test('only the host starts and only players answer the current round', async () => {
  const a1 = await actorOf('a1');
  const b1 = await actorOf('b1');
  const a2 = await actorOf('a2');

  const room = await games.create(a1);
  await games.join(b1, room.code);

  await expect(games.start(b1, room.id)).rejects.toThrow(/host/);
  await games.start(a1, room.id);

  await expect(games.answer(b1, room.id, 2, 1)).rejects.toThrow(/round/);
  const dup = await games.answer(a1, room.id, 1, 1);
  expect(dup.duplicate).toBe(false);
  const again = await games.answer(a1, room.id, 1, 2);
  expect(again.duplicate).toBe(true);

  await expect(games.state(a2, room.id)).rejects.toThrow(/pending|player|verified/);
});

test('concurrent reveal settles exactly once', async () => {
  const a1 = await actorOf('a1');
  const b1 = await actorOf('b1');

  const room = await games.create(a1);
  await games.join(b1, room.code);
  await games.start(a1, room.id);
  await games.answer(a1, room.id, 1, 1);
  await games.answer(b1, room.id, 1, 1);

  const [r1, r2] = await Promise.all([
    games.reveal(null, room.id),
    games.reveal(null, room.id),
  ]);
  const skipped = [r1.skipped, r2.skipped].filter(Boolean);
  expect(skipped).toHaveLength(1);

  const state = await games.publicState(room.id);
  expect(state.players.every((p) => p.score === 1)).toBe(true);
});

test('answer deadline is persisted and cleared on reveal', async () => {
  const a1 = await actorOf('a1');
  const room = await games.create(a1);
  await games.start(a1, room.id);

  const started = await games.publicState(room.id);
  expect(started.answerDeadline).toBeTruthy();

  await games.answer(a1, room.id, 1, 2);
  await games.reveal(null, room.id);

  const revealed = await games.publicState(room.id);
  expect(revealed.answerDeadline).toBeNull();
});

test('reveal rolls back completely when scoring fails', async () => {
  const a1 = await actorOf('a1');
  const room = await games.create(a1);
  await games.start(a1, room.id);
  await games.answer(a1, room.id, 1, 0);

  await pool.query(
    `CREATE OR REPLACE FUNCTION fail_game_score() RETURNS trigger AS $$
     BEGIN RAISE EXCEPTION 'injected scoring failure'; END; $$ LANGUAGE plpgsql;`,
  );
  await pool.query(
    `CREATE TRIGGER fail_game_score_trg BEFORE UPDATE ON game_players
     FOR EACH ROW EXECUTE FUNCTION fail_game_score();`,
  );

  try {
    await expect(games.reveal(null, room.id)).rejects.toThrow();

    const state = await games.publicState(room.id);
    expect(state.phase).toBe('answering');
    expect(state.lastResult).toBeNull();
    expect(state.players.every((p) => p.score === 0)).toBe(true);
  } finally {
    await pool.query('DROP TRIGGER IF EXISTS fail_game_score_trg ON game_players');
    await pool.query('DROP FUNCTION IF EXISTS fail_game_score()');
  }
});

test('answers after the persisted deadline are rejected', async () => {
  const a1 = await actorOf('a1');
  const room = await games.create(a1);
  await games.start(a1, room.id);

  await pool.query(
    `UPDATE game_rooms SET answer_deadline = now() - interval '1 second' WHERE id = $1`,
    [room.id],
  );

  await expect(games.answer(a1, room.id, 1, 0)).rejects.toThrow(/closed/);
});

test('a stale settlement cannot close the current round', async () => {
  const a1 = await actorOf('a1');
  const room = await games.create(a1);
  await games.start(a1, room.id);
  await games.answer(a1, room.id, 1, 0);

  const stale = await games.reveal(null, room.id, 2);
  expect(stale.skipped).toBe(true);

  const state = await games.publicState(room.id);
  expect(state.phase).toBe('answering');
  expect(state.round).toBe(1);
});

test('concurrent starts settle once', async () => {
  const a1 = await actorOf('a1');
  const room = await games.create(a1);

  const results = await Promise.allSettled([
    games.start(a1, room.id),
    games.start(a1, room.id),
  ]);
  const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
  const rejected = results.filter((r) => r.status === 'rejected').length;
  expect(fulfilled).toBe(1);
  expect(rejected).toBe(1);
});

test('pending accounts cannot read a waiting room', async () => {
  const a1 = await actorOf('a1');
  const a2 = await actorOf('a2');
  const room = await games.create(a1);
  await expect(games.state(a2, room.id)).rejects.toThrow(/pending|verified/);
});

test('state restores whether the player already answered the current round', async () => {
  const a1 = await actorOf('a1');
  const room = await games.create(a1);
  await games.start(a1, room.id);

  const before = await games.state(a1, room.id);
  expect(before.myChoice).toBeNull();

  await games.answer(a1, room.id, 1, 2);
  const after = await games.state(a1, room.id);
  expect(after.myChoice).toBe(2);
  expect(after.answered).toBe(1);

  await games.reveal(null, room.id);
  await games.advance(room.id);
  const nextRound = await games.state(a1, room.id);
  expect(nextRound.myChoice).toBeNull();
});

test('mid-game joins are closed; existing players can reconnect', async () => {
  const a1 = await actorOf('a1');
  const b1 = await actorOf('b1');
  const room = await games.create(a1);
  await games.start(a1, room.id);

  await expect(games.join(b1, room.code)).rejects.toThrow(/started/);
  const rejoin = await games.join(a1, room.code);
  expect(rejoin.status).toBe('playing');
});

test('players can re-enter a finished room, others cannot', async () => {
  const a1 = await actorOf('a1');
  const b1 = await actorOf('b1');
  const room = await games.create(a1);
  await games.start(a1, room.id);
  await pool.query(
    `UPDATE game_rooms SET status = 'finished', phase = 'finished', finished_at = now() WHERE id = $1`,
    [room.id],
  );

  const rejoin = await games.join(a1, room.code);
  expect(rejoin.status).toBe('finished');
  await expect(games.join(b1, room.code)).rejects.toThrow(/finished/);
});

test('pending accounts cannot create rooms', async () => {
  const a2 = await actorOf('a2');
  await expect(games.create(a2)).rejects.toThrow(/pending|verified/);
});

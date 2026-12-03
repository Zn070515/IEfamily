import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { pool, withTx } from '../../../platform/db';
import { SessionAccount } from '../../../platform/session-account';
import { requireCulturalMember } from '../../membership/access';
import { QUESTIONS } from './questions';

export const QUESTION_COUNT = 5;
export const ANSWER_MS = Number(process.env.GAME_ANSWER_MS || 20000);
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type QuestionForClient = { round: number; text: string; options: string[] };

function questionFor(room: any): QuestionForClient | null {
  if (!room.round || room.round < 1) return null;
  const index = room.question_indexes[room.round - 1];
  const q = QUESTIONS[index];
  if (!q) return null;
  return { round: room.round, text: q.text, options: q.options };
}

@Injectable()
export class GamesService {
  async create(actor: SessionAccount) {
    await requireCulturalMember(actor);

    for (let attempt = 0; attempt < 8; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) code += ALPHABET[randomInt(ALPHABET.length)];
      try {
        const room = await pool.query(
          `INSERT INTO game_rooms (code, host_id) VALUES ($1, $2) RETURNING id, code`,
          [code, actor.id],
        );
        await pool.query(
          `INSERT INTO game_players (room_id, account_id) VALUES ($1, $2)
           ON CONFLICT DO NOTHING`,
          [room.rows[0].id, actor.id],
        );
        return { id: room.rows[0].id, code: room.rows[0].code };
      } catch (e: any) {
        if (e?.code !== '23505') throw e;
      }
    }
    throw new ConflictException('could not allocate a room code');
  }

  async join(actor: SessionAccount, code: string) {
    await requireCulturalMember(actor);

    // Join is serialized with start/answer/reveal on the room row. Mid-game
    // admission is closed: only existing players may reconnect after start.
    const roomId = await withTx(async (c) => {
      const r = await c.query('SELECT * FROM game_rooms WHERE code = $1 FOR UPDATE', [
        code.toUpperCase(),
      ]);
      if (r.rowCount === 0) throw new NotFoundException('room not found');
      const room = r.rows[0];

      const player = await c.query(
        'SELECT 1 FROM game_players WHERE room_id = $1 AND account_id = $2',
        [room.id, actor.id],
      );

      if (room.status === 'finished') {
        if (player.rowCount === 0) throw new ConflictException('room already finished');
        return room.id as string;
      }
      if (room.status === 'playing') {
        if (player.rowCount === 0) throw new ConflictException('room already started');
        return room.id as string;
      }

      await c.query(
        `INSERT INTO game_players (room_id, account_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [room.id, actor.id],
      );
      return room.id as string;
    });

    return this.state(actor, roomId);
  }

  async state(actor: SessionAccount, roomId: string) {
    await requireCulturalMember(actor);
    const state = await this.publicState(roomId);
    const isPlayer = state.players.some((p) => p.id === actor.id);
    if (!isPlayer && state.status !== 'waiting') {
      throw new ForbiddenException('not a player in this room');
    }
    const personal = await this.personalRound(actor, state.roomId, state.round);
    return { ...state, isHost: state.hostId === actor.id, ...personal };
  }

  /** Per-actor round state: whether they answered and how many have. */
  private async personalRound(actor: SessionAccount, roomId: string, round: number) {
    if (round < 1) return { myChoice: null, answered: 0 };
    const mine = await pool.query(
      'SELECT choice FROM game_answers WHERE room_id = $1 AND round = $2 AND account_id = $3',
      [roomId, round, actor.id],
    );
    const count = await pool.query(
      'SELECT count(*)::int AS n FROM game_answers WHERE room_id = $1 AND round = $2',
      [roomId, round],
    );
    return {
      myChoice: mine.rows[0] ? Number(mine.rows[0].choice) : null,
      answered: count.rows[0].n,
    };
  }

  async publicState(roomId: string) {
    const room = await this.room(roomId);
    const players = await pool.query(
      `SELECT p.account_id, p.score, a.display_name
         FROM game_players p JOIN accounts a ON a.id = p.account_id
        WHERE p.room_id = $1 ORDER BY p.joined_at`,
      [roomId],
    );

    return {
      roomId: room.id,
      code: room.code,
      hostId: room.host_id,
      status: room.status,
      phase: room.phase,
      round: room.round,
      questionCount: room.question_indexes.length || QUESTION_COUNT,
      question: questionFor(room),
      lastResult: room.phase === 'answering' ? null : room.last_result || null,
      answerDeadline: room.answer_deadline || null,
      players: players.rows.map((p) => ({
        id: p.account_id,
        displayName: p.display_name,
        score: p.score,
      })),
      isHost: false,
    };
  }

  async start(actor: SessionAccount, roomId: string) {
    await requireCulturalMember(actor);
    const room = await this.room(roomId);
    if (room.host_id !== actor.id) throw new ForbiddenException('only the host can start');
    if (room.status !== 'waiting') throw new ConflictException('room already started');

    const indexes = [...QUESTIONS.keys()];
    for (let i = indexes.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
    }
    const picked = indexes.slice(0, QUESTION_COUNT);

    const started = await pool.query(
      `UPDATE game_rooms
          SET status = 'playing', phase = 'answering', round = 1,
              question_indexes = $2, last_result = NULL,
              answer_deadline = now() + ($3 || ' milliseconds')::interval
        WHERE id = $1 AND status = 'waiting'
        RETURNING id`,
      [roomId, picked, ANSWER_MS],
    );
    if (started.rowCount === 0) throw new ConflictException('room already started');
    return this.state(actor, roomId);
  }

  async answer(actor: SessionAccount, roomId: string, round: number, choice: number) {
    await requireCulturalMember(actor);

    return withTx(async (c) => {
      // Lock the room so answers serialize with start/reveal/advance.
      const roomResult = await c.query(
        'SELECT * FROM game_rooms WHERE id = $1 FOR UPDATE',
        [roomId],
      );
      if (roomResult.rowCount === 0) throw new NotFoundException('room not found');
      const room = roomResult.rows[0];

      if (room.status !== 'playing' || room.phase !== 'answering') {
        throw new ConflictException('not accepting answers');
      }
      if (round !== room.round) throw new ConflictException('wrong round');
      if (room.answer_deadline && new Date(room.answer_deadline).getTime() <= Date.now()) {
        throw new ConflictException('round closed');
      }

      const player = await c.query(
        'SELECT 1 FROM game_players WHERE room_id = $1 AND account_id = $2',
        [roomId, actor.id],
      );
      if (player.rowCount === 0) throw new ForbiddenException('not a player in this room');

      const inserted = await c.query(
        `INSERT INTO game_answers (room_id, round, account_id, choice)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (room_id, round, account_id) DO NOTHING
         RETURNING choice`,
        [roomId, round, actor.id, choice],
      );
      const total = await c.query(
        'SELECT count(*)::int AS n FROM game_players WHERE room_id = $1',
        [roomId],
      );
      const answered = await c.query(
        'SELECT count(*)::int AS n FROM game_answers WHERE room_id = $1 AND round = $2',
        [roomId, round],
      );
      return {
        duplicate: inserted.rowCount === 0,
        answered: answered.rows[0].n,
        total: total.rows[0].n,
        allAnswered: answered.rows[0].n >= total.rows[0].n,
      };
    });
  }

  async reveal(actor: SessionAccount | null, roomId: string, expectedRound?: number) {
    // Claim, score and persist in one transaction: a crash mid-way rolls back the
    // claim, so a retry can still settle the round exactly once. A stale timer can
    // only settle the round it was scheduled for.
    return withTx(async (c) => {
      const claimed = await c.query(
        `UPDATE game_rooms SET phase = 'revealed'
          WHERE id = $1 AND phase = 'answering' AND status = 'playing'
            AND ($2::int IS NULL OR round = $2)
          RETURNING *`,
        [roomId, expectedRound ?? null],
      );
      if (!claimed.rowCount) {
        const current = await c.query(
          'SELECT status, last_result FROM game_rooms WHERE id = $1',
          [roomId],
        );
        const row = current.rows[0];
        return {
          result: row?.last_result ?? null,
          finished: row?.status === 'finished',
          skipped: true,
        };
      }
      const room = claimed.rows[0];

      const answers = await c.query(
        `SELECT account_id, choice FROM game_answers WHERE room_id = $1 AND round = $2`,
        [roomId, room.round],
      );
      const counts = [0, 0, 0, 0];
      const choices: Record<string, number> = {};
      for (const row of answers.rows) {
        counts[row.choice] += 1;
        choices[row.account_id] = row.choice;
      }
      const max = Math.max(...counts);
      const majority =
        max > 0 ? counts.map((value, i) => (value === max ? i : -1)).filter((i) => i >= 0) : [];

      const players = await c.query(
        'SELECT account_id FROM game_players WHERE room_id = $1',
        [roomId],
      );
      const scoredIds = players.rows
        .filter((p: any) => {
          const choice = choices[p.account_id];
          return choice !== undefined && majority.includes(choice);
        })
        .map((p: any) => p.account_id);

      if (scoredIds.length > 0) {
        await c.query(
          `UPDATE game_players SET score = score + 1
            WHERE room_id = $1 AND account_id = ANY($2::uuid[])`,
          [roomId, scoredIds],
        );
      }

      const result = {
        round: room.round,
        counts,
        majority,
        choices,
        questionCount: room.question_indexes.length,
      };
      const finished = room.round >= room.question_indexes.length;

      await c.query(
        `UPDATE game_rooms
            SET last_result = $2,
                phase = $3,
                status = $4,
                answer_deadline = NULL,
                finished_at = CASE WHEN $4 = 'finished' THEN now() ELSE finished_at END
          WHERE id = $1`,
        [
          roomId,
          JSON.stringify(result),
          finished ? 'finished' : 'revealed',
          finished ? 'finished' : 'playing',
        ],
      );

      const scores = await c.query(
        `SELECT p.account_id, p.score, a.display_name
           FROM game_players p JOIN accounts a ON a.id = p.account_id
          WHERE p.room_id = $1 ORDER BY p.score DESC, a.display_name`,
        [roomId],
      );

      return {
        result,
        finished,
        skipped: false,
        scores: scores.rows.map((x: any) => ({
          id: x.account_id,
          displayName: x.display_name,
          score: x.score,
        })),
      };
    });
  }

  /** Read contract for Memory: finished room facts. */
  async memorySource(actor: SessionAccount, roomId: string) {
    await requireCulturalMember(actor);
    const room = await this.room(roomId);
    if (room.status !== 'finished') throw new ConflictException('game is not finished');
    const me = await pool.query(
      'SELECT 1 FROM game_players WHERE room_id = $1 AND account_id = $2',
      [roomId, actor.id],
    );
    if (me.rowCount === 0) throw new ForbiddenException('not a player in this room');
    const players = await pool.query(
      'SELECT account_id FROM game_players WHERE room_id = $1',
      [roomId],
    );
    return {
      title: '默契挑战',
      participants: players.rows.map((x: any) => x.account_id as string),
      at: room.finished_at,
    };
  }

  async advance(roomId: string) {
    const r = await pool.query(
      `UPDATE game_rooms
          SET round = round + 1, phase = 'answering',
              answer_deadline = now() + ($2 || ' milliseconds')::interval
        WHERE id = $1 AND phase = 'revealed' AND status = 'playing'
        RETURNING *`,
      [roomId, ANSWER_MS],
    );
    if (r.rowCount === 0) return null;
    return questionFor(r.rows[0]);
  }

  async room(roomId: string) {
    const r = await pool.query('SELECT * FROM game_rooms WHERE id = $1', [roomId]);
    if (r.rowCount === 0) throw new NotFoundException('room not found');
    return r.rows[0];
  }

  async roomByCode(code: string) {
    const r = await pool.query('SELECT * FROM game_rooms WHERE code = $1', [
      code.toUpperCase(),
    ]);
    if (r.rowCount === 0) throw new NotFoundException('room not found');
    return r.rows[0];
  }
}

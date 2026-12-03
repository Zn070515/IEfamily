ALTER TABLE game_players DROP CONSTRAINT game_players_room_id_fkey;
ALTER TABLE game_players
  ADD CONSTRAINT game_players_room_id_fkey
  FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE;

ALTER TABLE game_answers DROP CONSTRAINT game_answers_room_id_fkey;
ALTER TABLE game_answers
  ADD CONSTRAINT game_answers_room_id_fkey
  FOREIGN KEY (room_id) REFERENCES game_rooms(id) ON DELETE CASCADE;

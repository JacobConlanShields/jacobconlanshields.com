CREATE TABLE IF NOT EXISTS media_items (
  id TEXT PRIMARY KEY,
  collection TEXT NOT NULL CHECK (collection IN (
    'spincline_design_build',
    'spincline_finished_products',
    'spincline_in_action',
    'photography'
  )),
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'video')),
  r2_base TEXT NOT NULL CHECK (r2_base IN ('SPINCLINE', 'PHOTO')),
  r2_key TEXT NOT NULL UNIQUE,
  title TEXT DEFAULT '',
  description TEXT DEFAULT '',
  width INTEGER,
  height INTEGER,
  aspect_ratio REAL,
  poster_r2_key TEXT,
  is_public INTEGER DEFAULT 1,
  sort_index INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_items_collection_public_order
  ON media_items(collection, is_public, sort_index DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS multipart_uploads (
  key TEXT PRIMARY KEY,
  upload_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  r2_base TEXT NOT NULL,
  media_type TEXT NOT NULL,
  original_filename TEXT,
  content_type TEXT,
  part_size INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schlep_games (
  code TEXT PRIMARY KEY,
  state_json TEXT NOT NULL,
  near_token TEXT,
  far_token TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  winner TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  archive_id TEXT,
  respawn_request_json TEXT,
  respawn_declined_from INTEGER
);

CREATE TABLE IF NOT EXISTS schlep_archive_games (
  id TEXT PRIMARY KEY,
  code_hash TEXT,
  source TEXT NOT NULL,
  mode TEXT NOT NULL,
  rules_json TEXT NOT NULL,
  board_width INTEGER NOT NULL,
  board_length INTEGER NOT NULL,
  engine_version TEXT NOT NULL,
  rules_version TEXT NOT NULL,
  near_kind TEXT NOT NULL,
  far_kind TEXT NOT NULL,
  near_ai TEXT,
  far_ai TEXT,
  first_player INTEGER NOT NULL,
  status TEXT NOT NULL,
  result TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS schlep_archive_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL,
  ply INTEGER,
  actor INTEGER,
  ai TEXT,
  move_json TEXT,
  client_at TEXT,
  recorded_at TEXT NOT NULL,
  UNIQUE(game_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_schlep_archive_events_game
  ON schlep_archive_events(game_id, seq);

CREATE TABLE IF NOT EXISTS schlep_agent_games (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  agent_name TEXT NOT NULL,
  level TEXT NOT NULL,
  board TEXT NOT NULL,
  state_json TEXT NOT NULL,
  archive_id TEXT,
  status TEXT NOT NULL,
  result TEXT,
  move_count INTEGER NOT NULL DEFAULT 0,
  eval_json TEXT NOT NULL DEFAULT '[]',
  question TEXT,
  answer TEXT,
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  ended_at TEXT
);

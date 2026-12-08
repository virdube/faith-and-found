// Database setup for His Plan — Faith & Found.
// Uses Node's built-in SQLite (node:sqlite) so the app has zero npm dependencies.
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, 'data', 'faithandfound.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS members (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL,
  age INTEGER NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('woman','man')),
  seeking TEXT NOT NULL CHECK (seeking IN ('women','men','everyone')),
  city TEXT NOT NULL DEFAULT '',
  relationship_with_christ TEXT NOT NULL DEFAULT '',
  identity_in_christ TEXT NOT NULL DEFAULT '',
  devotions TEXT NOT NULL DEFAULT '',
  church TEXT NOT NULL DEFAULT '',
  faith_journey TEXT NOT NULL DEFAULT '',
  about TEXT NOT NULL DEFAULT '',
  values_json TEXT NOT NULL DEFAULT '[]',
  looking_for TEXT NOT NULL DEFAULT '',
  favorite_verse TEXT NOT NULL DEFAULT '',
  languages TEXT NOT NULL DEFAULT '',
  photo_data TEXT,
  photo_mime TEXT,
  is_starter INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS swipes (
  swiper_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  target_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('like','pass')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (swiper_id, target_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sender_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  member_id INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

function memberToProfile(row, viewerId) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    age: row.age,
    gender: row.gender,
    seeking: row.seeking,
    city: row.city,
    relationshipWithChrist: row.relationship_with_christ,
    identityInChrist: row.identity_in_christ,
    devotions: row.devotions,
    church: row.church,
    faithJourney: row.faith_journey,
    about: row.about,
    values: JSON.parse(row.values_json || '[]'),
    lookingFor: row.looking_for,
    favoriteVerse: row.favorite_verse,
    languages: row.languages,
    isStarter: !!row.is_starter,
    isMine: viewerId != null && row.id === viewerId,
    hasPhoto: !!row.photo_data,
    photoUrl: row.photo_data ? `/api/photo/${row.id}` : null,
    createdAt: row.created_at,
  };
}

module.exports = { db, memberToProfile, DB_PATH };

// His Plan — Faith & Found — standalone server.
// Zero npm dependencies: Node's built-in http, crypto and sqlite only.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { db, memberToProfile } = require('./src/db');
const seedMembers = require('./src/seed-data');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const COOKIE_NAME = 'faf_session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

// ---------- seeding ----------
function seed() {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM members WHERE is_starter = 1').get();
  if (count > 0) return;
  const insert = db.prepare(`
    INSERT INTO members (name, age, gender, seeking, city, relationship_with_christ,
      identity_in_christ, devotions, church, faith_journey, about, values_json,
      looking_for, favorite_verse, languages, is_starter)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 1)`);
  for (const m of seedMembers) {
    insert.run(
      m.name, m.age, m.gender, m.seeking, m.city, m.relationshipWithChrist,
      m.identityInChrist, m.devotions, m.church, m.faithJourney, m.about,
      JSON.stringify(m.values), m.lookingFor, m.favoriteVerse,
    );
  }
  console.log(`Seeded ${seedMembers.length} starter members.`);
}
seed();

// The starter members who "already like" each new joiner (as in the original app).
function welcomeLikes(newMemberId) {
  const names = seedMembers.filter((m) => m.welcomesNewMembers).map((m) => m.name);
  const rows = db
    .prepare(`SELECT id FROM members WHERE is_starter = 1 AND name IN (${names.map(() => '?').join(',')})`)
    .all(...names);
  const insert = db.prepare(
    "INSERT OR IGNORE INTO swipes (swiper_id, target_id, action) VALUES (?, ?, 'like')",
  );
  for (const row of rows) insert.run(row.id, newMemberId);
}

// ---------- auth helpers ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt:')) return false;
  const [, salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(memberId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token_hash, member_id) VALUES (?, ?)').run(hashToken(token), memberId);
  return token;
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function currentMember(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT m.* FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token_hash = ?`,
    )
    .get(hashToken(token));
  return row || null;
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE}${secure}`,
  );
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// ---------- http helpers ----------
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 12 * 1024 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function requireAuth(req, res) {
  const me = currentMember(req);
  if (!me) {
    sendJson(res, 401, { error: 'not_signed_in' });
    return null;
  }
  return me;
}

function isBlockedBetween(a, b) {
  const row = db
    .prepare(
      'SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)',
    )
    .get(a, b, b, a);
  return !!row;
}

function areMatched(a, b) {
  const row = db
    .prepare(
      `SELECT
        (SELECT COUNT(*) FROM swipes WHERE swiper_id = ? AND target_id = ? AND action = 'like') AS ab,
        (SELECT COUNT(*) FROM swipes WHERE swiper_id = ? AND target_id = ? AND action = 'like') AS ba`,
    )
    .get(a, b, b, a);
  return row.ab === 1 && row.ba === 1;
}

function seekingMatches(seeking, gender) {
  if (seeking === 'everyone') return true;
  if (seeking === 'women') return gender === 'woman';
  if (seeking === 'men') return gender === 'man';
  return false;
}

const PROFILE_FIELDS = [
  'name', 'age', 'gender', 'seeking', 'city', 'relationshipWithChrist', 'identityInChrist',
  'devotions', 'church', 'faithJourney', 'about', 'lookingFor', 'favoriteVerse', 'languages',
];

function validateProfile(body, { partial = false } = {}) {
  const errors = [];
  const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = clean(body.name, 60);
    if (!out.name) errors.push('name_required');
  }
  if (!partial || body.age !== undefined) {
    out.age = Number(body.age);
    if (!Number.isInteger(out.age) || out.age < 18 || out.age > 120) errors.push('age_18_plus');
  }
  if (!partial || body.gender !== undefined) {
    out.gender = body.gender;
    if (!['woman', 'man'].includes(out.gender)) errors.push('gender_invalid');
  }
  if (!partial || body.seeking !== undefined) {
    out.seeking = body.seeking;
    if (!['women', 'men', 'everyone'].includes(out.seeking)) errors.push('seeking_invalid');
  }
  const textFields = {
    city: 80, relationshipWithChrist: 600, identityInChrist: 600, devotions: 600,
    church: 120, faithJourney: 1200, about: 1200, lookingFor: 200, favoriteVerse: 200,
    languages: 200,
  };
  for (const [field, max] of Object.entries(textFields)) {
    if (!partial || body[field] !== undefined) out[field] = clean(body[field], max);
  }
  if (!partial || body.values !== undefined) {
    out.values = Array.isArray(body.values)
      ? body.values.filter((v) => typeof v === 'string').map((v) => v.slice(0, 40)).slice(0, 12)
      : [];
  }
  return { out, errors };
}

function profileToColumns(p) {
  return {
    name: p.name, age: p.age, gender: p.gender, seeking: p.seeking, city: p.city,
    relationship_with_christ: p.relationshipWithChrist, identity_in_christ: p.identityInChrist,
    devotions: p.devotions, church: p.church, faith_journey: p.faithJourney, about: p.about,
    values_json: JSON.stringify(p.values || []), looking_for: p.lookingFor,
    favorite_verse: p.favoriteVerse, languages: p.languages,
  };
}

// ---------- API ----------
async function handleApi(req, res, url) {
  const route = url.pathname;

  if (route === '/api/state' && req.method === 'GET') {
    const me = currentMember(req);
    const { count } = db.prepare('SELECT COUNT(*) AS count FROM members').get();
    return sendJson(res, 200, {
      myProfile: me ? memberToProfile(me, me.id) : null,
      memberCount: count,
    });
  }

  if (route === '/api/register' && req.method === 'POST') {
    const body = await readBody(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { error: 'email_invalid' });
    if (password.length < 8) return sendJson(res, 400, { error: 'password_too_short' });
    const existing = db.prepare('SELECT id FROM members WHERE email = ?').get(email);
    if (existing) return sendJson(res, 409, { error: 'email_taken' });
    const { out, errors } = validateProfile(body);
    if (errors.length) return sendJson(res, 400, { error: errors[0], errors });
    const cols = profileToColumns(out);
    const info = db
      .prepare(
        `INSERT INTO members (email, password_hash, name, age, gender, seeking, city,
          relationship_with_christ, identity_in_christ, devotions, church, faith_journey,
          about, values_json, looking_for, favorite_verse, languages)
         VALUES (@email, @password_hash, @name, @age, @gender, @seeking, @city,
          @relationship_with_christ, @identity_in_christ, @devotions, @church, @faith_journey,
          @about, @values_json, @looking_for, @favorite_verse, @languages)`,
      )
      .run({ email, password_hash: hashPassword(password), ...cols });
    const memberId = Number(info.lastInsertRowid);
    if (body.photo && typeof body.photo.dataBase64 === 'string' && body.photo.dataBase64.length < 9_000_000) {
      db.prepare('UPDATE members SET photo_data = ?, photo_mime = ? WHERE id = ?')
        .run(body.photo.dataBase64, ['image/jpeg', 'image/png', 'image/webp'].includes(body.photo.mimeType) ? body.photo.mimeType : 'image/jpeg', memberId);
    }
    welcomeLikes(memberId);
    const token = createSession(memberId);
    setSessionCookie(res, token);
    const row = db.prepare('SELECT * FROM members WHERE id = ?').get(memberId);
    return sendJson(res, 201, { profile: memberToProfile(row, memberId) });
  }

  if (route === '/api/login' && req.method === 'POST') {
    const body = await readBody(req);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const row = db.prepare('SELECT * FROM members WHERE email = ?').get(email);
    if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) {
      return sendJson(res, 401, { error: 'invalid_credentials' });
    }
    const token = createSession(row.id);
    setSessionCookie(res, token);
    return sendJson(res, 200, { profile: memberToProfile(row, row.id) });
  }

  if (route === '/api/logout' && req.method === 'POST') {
    const token = parseCookies(req)[COOKIE_NAME];
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  const photoMatch = route.match(/^\/api\/photo\/(\d+)$/);
  if (photoMatch && req.method === 'GET') {
    const row = db.prepare('SELECT photo_data, photo_mime FROM members WHERE id = ?').get(Number(photoMatch[1]));
    if (!row || !row.photo_data) return sendJson(res, 404, { error: 'no_photo' });
    res.writeHead(200, { 'Content-Type': row.photo_mime || 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
    return res.end(Buffer.from(row.photo_data, 'base64'));
  }

  // Everything below requires sign-in.
  const me = requireAuth(req, res);
  if (!me) return;

  if (route === '/api/discover' && req.method === 'GET') {
    const rows = db
      .prepare(
        `SELECT m.* FROM members m
         WHERE m.id != ?
           AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.swiper_id = ? AND s.target_id = m.id)
           AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = m.id) OR (b.blocker_id = m.id AND b.blocked_id = ?))
         ORDER BY m.is_starter DESC, m.created_at ASC`,
      )
      .all(me.id, me.id, me.id, me.id);
    const members = rows
      .filter((row) => seekingMatches(me.seeking, row.gender) && seekingMatches(row.seeking, me.gender))
      .map((row) => {
        const profile = memberToProfile(row, me.id);
        const liked = db
          .prepare("SELECT 1 AS x FROM swipes WHERE swiper_id = ? AND target_id = ? AND action = 'like'")
          .get(row.id, me.id);
        profile.likedYou = !!liked;
        return profile;
      });
    return sendJson(res, 200, { members });
  }

  if (route === '/api/swipe' && req.method === 'POST') {
    const body = await readBody(req);
    const targetId = Number(body.targetId);
    const action = body.action;
    if (!['like', 'pass'].includes(action) || !Number.isInteger(targetId) || targetId === me.id) {
      return sendJson(res, 400, { error: 'invalid_swipe' });
    }
    const target = db.prepare('SELECT id FROM members WHERE id = ?').get(targetId);
    if (!target || isBlockedBetween(me.id, targetId)) return sendJson(res, 404, { error: 'member_not_found' });
    db.prepare(
      `INSERT INTO swipes (swiper_id, target_id, action) VALUES (?, ?, ?)
       ON CONFLICT(swiper_id, target_id) DO UPDATE SET action = excluded.action`,
    ).run(me.id, targetId, action);
    return sendJson(res, 200, { matched: action === 'like' && areMatched(me.id, targetId) });
  }

  if (route === '/api/reset-passes' && req.method === 'POST') {
    db.prepare("DELETE FROM swipes WHERE swiper_id = ? AND action = 'pass'").run(me.id);
    return sendJson(res, 200, { ok: true });
  }

  if (route === '/api/matches' && req.method === 'GET') {
    const rows = db
      .prepare(
        `SELECT m.* FROM members m
         JOIN swipes s1 ON s1.swiper_id = ? AND s1.target_id = m.id AND s1.action = 'like'
         JOIN swipes s2 ON s2.swiper_id = m.id AND s2.target_id = ? AND s2.action = 'like'
         WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = m.id) OR (b.blocker_id = m.id AND b.blocked_id = ?))
         ORDER BY m.name ASC`,
      )
      .all(me.id, me.id, me.id, me.id);
    const matches = rows.map((row) => {
      const profile = memberToProfile(row, me.id);
      const last = db
        .prepare(
          `SELECT * FROM messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
           ORDER BY id DESC LIMIT 1`,
        )
        .get(me.id, row.id, row.id, me.id);
      const { count } = db
        .prepare(
          'SELECT COUNT(*) AS count FROM messages WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL',
        )
        .get(row.id, me.id);
      profile.lastMessage = last
        ? { body: last.body, createdAt: last.created_at, mine: last.sender_id === me.id }
        : null;
      profile.unreadCount = count;
      return profile;
    });
    return sendJson(res, 200, { matches });
  }

  const convoMatch = route.match(/^\/api\/conversation\/(\d+)$/);
  if (convoMatch && req.method === 'GET') {
    const otherId = Number(convoMatch[1]);
    if (!areMatched(me.id, otherId) || isBlockedBetween(me.id, otherId)) {
      return sendJson(res, 403, { error: 'not_matched' });
    }
    const rows = db
      .prepare(
        `SELECT * FROM messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
         ORDER BY id ASC`,
      )
      .all(me.id, otherId, otherId, me.id);
    db.prepare(
      "UPDATE messages SET read_at = datetime('now') WHERE sender_id = ? AND recipient_id = ? AND read_at IS NULL",
    ).run(otherId, me.id);
    return sendJson(res, 200, {
      messages: rows.map((m) => ({
        id: m.id, body: m.body, mine: m.sender_id === me.id, createdAt: m.created_at,
      })),
    });
  }

  if (route === '/api/message' && req.method === 'POST') {
    const body = await readBody(req);
    const otherId = Number(body.memberId);
    const text = typeof body.body === 'string' ? body.body.trim().slice(0, 2000) : '';
    if (!text) return sendJson(res, 400, { error: 'message_empty' });
    if (!areMatched(me.id, otherId) || isBlockedBetween(me.id, otherId)) {
      return sendJson(res, 403, { error: 'not_matched' });
    }
    const info = db
      .prepare('INSERT INTO messages (sender_id, recipient_id, body) VALUES (?, ?, ?)')
      .run(me.id, otherId, text);
    return sendJson(res, 201, { id: Number(info.lastInsertRowid) });
  }

  if (route === '/api/block' && req.method === 'POST') {
    const body = await readBody(req);
    const otherId = Number(body.memberId);
    if (!Number.isInteger(otherId) || otherId === me.id) return sendJson(res, 400, { error: 'invalid_member' });
    db.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id) VALUES (?, ?)').run(me.id, otherId);
    // Blocking removes the match and the conversation, as in the original app.
    db.prepare('DELETE FROM swipes WHERE (swiper_id = ? AND target_id = ?) OR (swiper_id = ? AND target_id = ?)')
      .run(me.id, otherId, otherId, me.id);
    db.prepare('DELETE FROM messages WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)')
      .run(me.id, otherId, otherId, me.id);
    return sendJson(res, 200, { ok: true });
  }

  if (route === '/api/profile' && req.method === 'PUT') {
    const body = await readBody(req);
    const { out, errors } = validateProfile(body, { partial: true });
    if (errors.length) return sendJson(res, 400, { error: errors[0], errors });
    const cols = profileToColumns({ ...memberToProfile(me, me.id), ...out });
    db.prepare(
      `UPDATE members SET name=@name, age=@age, gender=@gender, seeking=@seeking, city=@city,
        relationship_with_christ=@relationship_with_christ, identity_in_christ=@identity_in_christ,
        devotions=@devotions, church=@church, faith_journey=@faith_journey, about=@about,
        values_json=@values_json, looking_for=@looking_for, favorite_verse=@favorite_verse,
        languages=@languages WHERE id=@id`,
    ).run({ ...cols, id: me.id });
    if (body.photo === null) {
      db.prepare('UPDATE members SET photo_data = NULL, photo_mime = NULL WHERE id = ?').run(me.id);
    } else if (body.photo && typeof body.photo.dataBase64 === 'string' && body.photo.dataBase64.length < 9_000_000) {
      db.prepare('UPDATE members SET photo_data = ?, photo_mime = ? WHERE id = ?')
        .run(body.photo.dataBase64, ['image/jpeg', 'image/png', 'image/webp'].includes(body.photo.mimeType) ? body.photo.mimeType : 'image/jpeg', me.id);
    }
    const row = db.prepare('SELECT * FROM members WHERE id = ?').get(me.id);
    return sendJson(res, 200, { profile: memberToProfile(row, me.id) });
  }

  if (route === '/api/profile' && req.method === 'DELETE') {
    db.prepare('DELETE FROM members WHERE id = ?').run(me.id);
    clearSessionCookie(res);
    return sendJson(res, 200, { ok: true });
  }

  return sendJson(res, 404, { error: 'not_found' });
}

// ---------- static files ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function serveStatic(req, res, url) {
  let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, 'index.html'); // SPA fallback
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      serveStatic(req, res, url);
    }
  } catch (err) {
    console.error(err);
    if (!res.headersSent) sendJson(res, 500, { error: 'server_error' });
  }
});

server.listen(PORT, () => {
  console.log(`His Plan — Faith & Found listening on port ${PORT}`);
});

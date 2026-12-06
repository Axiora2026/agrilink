import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { categories, samples } from './samples.mjs';
import { roles, updatePool } from './pools.mjs';

const password = process.env.AGRILINK_ACCESS_CODE;
const host = process.env.AGRILINK_HOST ?? '127.0.0.1';
if ((host !== '127.0.0.1' || process.env.NODE_ENV === 'production') && (password?.length ?? 0) < 16) {
  throw new Error('Set AGRILINK_ACCESS_CODE to at least 16 characters for a shared pilot.');
}
const db = new DatabaseSync(process.env.AGRILINK_DB ?? 'agrilink.sqlite');
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS marketplace (id INTEGER PRIMARY KEY CHECK(id = 1), payload TEXT NOT NULL)');
db.prepare('INSERT OR IGNORE INTO marketplace VALUES (1, ?)').run(JSON.stringify({ listings: samples, enquiries: [] }));
db.exec(`
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    role TEXT NOT NULL, salt TEXT NOT NULL, digest TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );
`);
const derive = promisify(scrypt);
const authAttempts = new Map();
const read = db.prepare('SELECT payload FROM marketplace WHERE id = 1');
const write = db.prepare('UPDATE marketplace SET payload = ? WHERE id = 1');
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ...['harvest', ...samples.map((sample) => sample.id)].map((name) => ['/' + name + '.webp', [name + '.webp', 'image/webp']]),
  ...['app', 'listing', 'market', 'samples', 'pools'].map((name) => ['/' + name + '.mjs', [name + '.mjs', 'text/javascript; charset=utf-8']]),
].map(([path, [file, type]]) => [path, [readFileSync(new URL(file, import.meta.url)), type]]));

function check(condition, message = 'Check the information and try again.', status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status });
}

function string(value, max, min = 1) {
  check(typeof value === 'string');
  const clean = value.trim();
  check(clean.length >= min && clean.length <= max);
  return clean;
}

function number(value, max) {
  check(Number.isFinite(value) && value > 0 && value <= max && Math.abs(Math.round(value * 100) - value * 100) < 0.00001);
  return value;
}

function id(value) {
  check(typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value));
  return value;
}

function visibleMarket(state, account) {
  const enquiries = state.enquiries.flatMap((order) => {
    const listing = state.listings.find((item) => item.id === order.listingId);
    if (account.id === order.buyerId || account.id === listing?.owner) return [order];
    if (account.role !== 'transporter' || !order.destination || (order.accepted && order.transporterId !== account.id)) return [];
    const { buyer, buyerId, message, replies, ...transportOrder } = order;
    return [transportOrder];
  });
  return { listings: state.listings, enquiries, pools: state.pools ?? [] };
}

function changeMarket(change, account) {
  const { type, data, id: orderId } = change ?? {};
  check(data && typeof data === 'object');
  db.exec('BEGIN IMMEDIATE');
  try {
    const state = JSON.parse(read.get().payload);
    if (type?.startsWith('pool-')) {
      updatePool(state, change, account);
    } else if (type === 'listing') {
      check(account.role === 'farmer', 'Only farmers can publish produce.', 403);
      const listingId = id(data.id);
      check(categories.includes(data.category));
      if (!state.listings.some((listing) => listing.id === listingId)) {
        state.listings.unshift({
          id: listingId, owner: account.id, produce: string(data.produce, 70), location: string(data.location, 80),
          seller: string(data.seller ?? '', 70, 0), description: string(data.description ?? '', 400, 0),
          category: data.category, price: number(data.price, 1e6), quantity: number(data.quantity, 1e6),
        });
      }
    } else if (type === 'edit-listing') {
      const listing = state.listings.find((item) => item.id === orderId);
      check(account.role === 'farmer' && listing?.owner === account.id, 'Only the listing owner can edit it.', 403);
      listing.quantity = data.quantity === 0 ? 0 : number(data.quantity, 1e6);
      listing.price = number(data.price, 1e6);
    } else if (type === 'enquiry') {
      check(account.role === 'buyer', 'Only buyers can submit enquiries.', 403);
      const listing = state.listings.find((item) => item.id === data.listingId);
      check(listing, 'This listing is no longer available.', 404);
      const enquiryId = id(data.id);
      if (!state.enquiries.some((entry) => entry.id === enquiryId)) {
        state.enquiries.unshift({
          id: enquiryId, listingId: listing.id, buyer: account.name, buyerId: account.id,
          quantity: number(data.quantity, listing.quantity), message: string(data.message, 300, 0),
        });
      }
    } else if (type === 'update') {
      const order = state.enquiries.find((entry) => entry.id === orderId);
      check(order, 'This enquiry is no longer available.', 404);
      const listing = state.listings.find((item) => item.id === order.listingId);
      const party = account.id === order.buyerId || account.id === listing?.owner;
      const assigned = account.role === 'transporter' && account.id === order.transporterId;
      if (data.reply !== undefined) {
        check(party, 'Only the buyer and listing owner can message about this enquiry.', 403);
        const reply = { id: id(data.reply.id), author: account.name, text: string(data.reply.text, 500) };
        order.replies ??= [];
        if (!order.replies.some((item) => item.id === reply.id)) order.replies.push(reply);
      } else if (data.destination !== undefined) {
        check(party, 'Only the buyer and listing owner can request pickup.', 403);
        check(!order.destination, 'A pickup already exists for this order.', 409);
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare' }).format(new Date());
        check(typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) && data.date >= today);
        Object.assign(order, { date: data.date, destination: string(data.destination, 100) });
      } else if (data.accepted !== undefined) {
        check(order.destination && !order.accepted, 'This pickup is no longer open.', 409);
        check(account.role === 'transporter', 'Only transporters can accept pickups.', 403);
        order.accepted = account.name;
        order.transporterId = account.id;
      } else if (data.collected === true) {
        check(assigned, 'Only the assigned transporter can update this pickup.', 403);
        check(order.accepted && !order.delivered, 'The pickup is not ready for collection.', 409);
        order.collected = true;
      } else if (data.delivered === true) {
        check(assigned, 'Only the assigned transporter can update this pickup.', 403);
        check(order.collected, 'Mark the produce collected first.', 409);
        order.delivered = true;
      } else {
        check(false);
      }
    } else {
      check(false);
    }
    write.run(JSON.stringify(state));
    db.exec('COMMIT');
    return visibleMarket(state, account);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function json(response, status, data) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

function authorized(header) {
  if (!password) return true;
  if (!header?.startsWith('Basic ')) return false;
  const actual = Buffer.from(header.slice(6), 'base64');
  const expected = Buffer.from('agrilink:' + password);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const cookieName = 'agrilink_session';
const sessionAge = 60 * 60 * 24 * 7;

function tokenHash(request) {
  const match = request.headers.cookie?.match(/(?:^|;\s*)agrilink_session=([a-f0-9]{64})(?:;|$)/);
  return match ? createHash('sha256').update(match[1]).digest('hex') : null;
}

function viewer(request) {
  const hash = tokenHash(request);
  return hash ? db.prepare('SELECT a.id, a.name, a.role FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.hash=? AND s.expires>?').get(hash, Date.now()) ?? null : null;
}

function sessionCookie(response, token, age) {
  const secure = process.env.NODE_ENV === 'production' || host !== '127.0.0.1';
  response.setHeader('Set-Cookie', cookieName + '=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' + age + (secure ? '; Secure' : ''));
}

async function authenticate(path, data, request, response) {
  const now = Date.now();
  for (const [ip, attempt] of authAttempts) {
    if (attempt.until <= now) authAttempts.delete(ip);
  }
  const ip = request.socket.remoteAddress;
  const attempt = authAttempts.get(ip) ?? { count: 0, until: now + 15 * 60_000 };
  check(attempt.count++ < 30, 'Too many attempts. Try again in 15 minutes.', 429);
  authAttempts.set(ip, attempt);
  const email = string(data.email, 180).toLowerCase();
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address.');
  check(typeof data.password === 'string' && data.password.length <= 128, 'Enter a valid password.');
  let record = db.prepare('SELECT * FROM accounts WHERE email=?').get(email);
  if (path === '/api/register') {
    check(data.password.length >= 12, 'Use at least 12 characters for your password.');
    check(roles.includes(data.role), 'Choose an account role.');
    check(!record, 'An account with this email already exists.', 409);
    const name = string(data.name, 70);
    const salt = randomBytes(16).toString('hex');
    const digest = await derive(data.password, salt, 64);
    record = { id: randomUUID(), name, email, role: data.role };
    const insert = db.prepare('INSERT OR IGNORE INTO accounts VALUES (?, ?, ?, ?, ?, ?)').run(record.id, email, name, record.role, salt, digest.toString('hex'));
    check(insert.changes === 1, 'An account with this email already exists.', 409);
  } else {
    const digest = await derive(data.password, record?.salt ?? 'agrilink-unknown-account', 64);
    check(record && timingSafeEqual(digest, Buffer.from(record.digest, 'hex')), 'Email or password is incorrect.', 401);
  }
  const previous = tokenHash(request);
  if (previous) db.prepare('DELETE FROM sessions WHERE hash=?').run(previous);
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(createHash('sha256').update(token).digest('hex'), record.id, now + sessionAge * 1000);
  sessionCookie(response, token, sessionAge);
  return { account: { id: record.id, name: record.name, role: record.role } };
}

async function body(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    check(size <= 8192, 'Request is too large.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    check(false, 'Request data must be valid JSON.');
  }
}

createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
  if (!authorized(request.headers.authorization)) {
    response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="AgriLink pilot", charset="UTF-8"' });
    response.end('AgriLink pilot access required.');
    return;
  }
  const path = new URL(request.url, 'http://localhost').pathname;
  const method = request.method;
  try {
    if (path.startsWith('/api/')) {
      const account = viewer(request);
      if (method === 'GET' && path === '/api/session') return json(response, 200, { account });
      if (method === 'GET' && path === '/api/market') {
        check(account, 'Sign in to use the marketplace.', 401);
        return json(response, 200, visibleMarket(JSON.parse(read.get().payload), account));
      }
      if (method === 'POST') {
        check(request.headers['content-type'] === 'application/json', 'Use JSON for marketplace updates.', 415);
        check(!request.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(request.headers['sec-fetch-site']), 'Marketplace updates must come from this site.', 403);
        if (path === '/api/register' || path === '/api/login') {
          return json(response, 200, await authenticate(path, await body(request), request, response));
        }
        if (path === '/api/logout') {
          const hash = tokenHash(request);
          if (hash) db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);
          sessionCookie(response, '', 0);
          return json(response, 200, { account: null });
        }
        if (path === '/api/market') {
          check(account, 'Sign in to use the marketplace.', 401);
          return json(response, 200, changeMarket(await body(request), account));
        }
      }
    }
    if ((method === 'GET' || method === 'HEAD') && files.has(path)) {
      const [content, type] = files.get(path);
      response.writeHead(200, { 'Content-Type': type });
      response.end(method === 'HEAD' ? undefined : content);
      return;
    }
    json(response, 404, { error: 'Page not found.' });
  } catch (error) {
    if (!error.status) console.error(error);
    json(response, error.status ?? 500, { error: error.status ? error.message : 'Could not save the change.' });
  }
}).listen(Number(process.env.PORT ?? 8000), host, () => console.log('AgriLink listening on ' + host));

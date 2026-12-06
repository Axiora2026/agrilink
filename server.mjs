import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { categories, samples } from './samples.mjs';

const password = process.env.AGRILINK_ACCESS_CODE;
const host = process.env.AGRILINK_HOST ?? '127.0.0.1';
if ((host !== '127.0.0.1' || process.env.NODE_ENV === 'production') && (password?.length ?? 0) < 16) {
  throw new Error('Set AGRILINK_ACCESS_CODE to at least 16 characters for a shared pilot.');
}
const db = new DatabaseSync(process.env.AGRILINK_DB ?? 'agrilink.sqlite');
db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS marketplace (id INTEGER PRIMARY KEY CHECK(id = 1), payload TEXT NOT NULL)');
db.prepare('INSERT OR IGNORE INTO marketplace VALUES (1, ?)').run(JSON.stringify({ listings: samples, enquiries: [] }));
const read = db.prepare('SELECT payload FROM marketplace WHERE id = 1');
const write = db.prepare('UPDATE marketplace SET payload = ? WHERE id = 1');
const files = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ...['harvest', ...samples.map((sample) => sample.id)].map((name) => ['/' + name + '.webp', [name + '.webp', 'image/webp']]),
  ...['app', 'listing', 'market', 'samples'].map((name) => ['/' + name + '.mjs', [name + '.mjs', 'text/javascript; charset=utf-8']]),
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

function changeMarket(change) {
  const { type, data, id: orderId } = change ?? {};
  check(data && typeof data === 'object');
  db.exec('BEGIN IMMEDIATE');
  try {
    const state = JSON.parse(read.get().payload);
    if (type === 'listing') {
      const listingId = id(data.id);
      check(categories.includes(data.category));
      if (!state.listings.some((listing) => listing.id === listingId)) {
        state.listings.unshift({
          id: listingId, produce: string(data.produce, 70), location: string(data.location, 80),
          seller: string(data.seller ?? '', 70, 0), description: string(data.description ?? '', 400, 0),
          category: data.category, price: number(data.price, 1e6), quantity: number(data.quantity, 1e6),
        });
      }
    } else if (type === 'edit-listing') {
      const listing = state.listings.find((item) => item.id === orderId);
      check(listing && !samples.some((sample) => sample.id === orderId), 'This listing cannot be edited.', 404);
      listing.quantity = data.quantity === 0 ? 0 : number(data.quantity, 1e6);
      listing.price = number(data.price, 1e6);
    } else if (type === 'enquiry') {
      const listing = state.listings.find((item) => item.id === data.listingId);
      check(listing, 'This listing is no longer available.', 404);
      const enquiryId = id(data.id);
      if (!state.enquiries.some((entry) => entry.id === enquiryId)) {
        state.enquiries.unshift({
          id: enquiryId, listingId: listing.id, buyer: string(data.buyer, 70),
          quantity: number(data.quantity, listing.quantity), message: string(data.message, 300, 0),
        });
      }
    } else if (type === 'update') {
      const order = state.enquiries.find((entry) => entry.id === orderId);
      check(order, 'This enquiry is no longer available.', 404);
      if (data.reply !== undefined) {
        const reply = { id: id(data.reply.id), author: string(data.reply.author, 70), text: string(data.reply.text, 500) };
        order.replies ??= [];
        if (!order.replies.some((item) => item.id === reply.id)) order.replies.push(reply);
      } else if (data.destination !== undefined) {
        check(!order.destination, 'A pickup already exists for this order.', 409);
        const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Harare' }).format(new Date());
        check(typeof data.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.date) && data.date >= today);
        Object.assign(order, { date: data.date, destination: string(data.destination, 100) });
      } else if (data.accepted !== undefined) {
        check(order.destination && !order.accepted, 'This pickup is no longer open.', 409);
        order.accepted = string(data.accepted, 70);
      } else if (data.collected === true) {
        check(order.accepted && !order.delivered, 'The pickup is not ready for collection.', 409);
        order.collected = true;
      } else if (data.delivered === true) {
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
    return state;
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
    if (path === '/api/market' && method === 'GET') return json(response, 200, JSON.parse(read.get().payload));
    if (path === '/api/market' && method === 'POST') {
      check(request.headers['content-type'] === 'application/json', 'Use JSON for marketplace updates.', 415);
      check(!request.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(request.headers['sec-fetch-site']), 'Marketplace updates must come from this site.', 403);
      return json(response, 200, changeMarket(await body(request)));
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

// Shares notes between phones. Keeps one saved record per person in Netlify Blobs.
// A phone sends its own record and gets back the merged one, plus the other person's notes for the quiz.
import { getStore } from '@netlify/blobs';

const PEOPLE = ['nathanael', 'bruna'];
const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const size = n => JSON.stringify([n?.facts, n?.text, n?.fake, n?.ask, n?.answer]).length;
const progress = r => Object.values(r.notes || {}).filter(n => n?.facts?.length || n?.text || n?.fake).length + Object.values(r.visited || {}).filter(Boolean).length + Object.values(r.hunt?.ticks || {}).filter(Boolean).length + (r.photos || 0) + (r.guess ? 1 : 0);

export function merge(stored, sent) {
  if (!stored) return { ...sent, synced: true };
  // A phone that has never synced must not wipe what is already shared.
  const sentWins = sent.synced ? (sent.saved || 0) > (stored.saved || 0) : progress(sent) > progress(stored);
  const notes = {};
  for (const id of new Set([...Object.keys(stored.notes || {}), ...Object.keys(sent.notes || {})])) {
    if (!/^[a-z]+$/.test(id)) continue;
    const a = stored.notes?.[id], b = sent.notes?.[id], newer = (b?.at || 0) - (a?.at || 0);
    notes[id] = !a ? b : !b ? a : newer > 0 || (newer === 0 && size(b) > size(a)) ? b : a;   // the newest edit of each stop wins
  }
  return { ...(sentWins ? sent : stored), notes, saved: Math.max(stored.saved || 0, sent.saved || 0), synced: true };
}

export default async req => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const text = await req.text(); if (text.length > 100000) return reply({ error: 'Too big' }, 413);
  let body; try { body = JSON.parse(text) } catch { return reply({ error: 'Bad JSON' }, 400) }
  if (!PEOPLE.includes(body?.who) || !isObject(body.record) || !isObject(body.record.notes)) return reply({ error: 'Bad record' }, 400);
  const store = getStore({ name: 'jerez', consistency: 'strong' });
  const [stored, theirs] = await Promise.all([body.who, PEOPLE.find(p => p !== body.who)].map(p => store.get(p, { type: 'json' })));
  const record = merge(stored, body.record);
  if (JSON.stringify(record) !== JSON.stringify(stored)) await store.setJSON(body.who, record);
  return reply({ record, theirNotes: theirs?.notes || {} });
};
export const config = { path: '/api/notes' };

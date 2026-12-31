// One record per person, saved on the phone and shared through /api/notes (netlify/functions/notes.mjs).
const $ = id => document.getElementById(id);
const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true } catch { return false } };
let me, data, map, pins, theirNotes = {};   // theirNotes: the other person's facts, for my quiz

const other = () => Object.keys(PEOPLE).find(p => p !== me);
const save = () => { data.saved = Date.now(); const ok = write('jerez-' + me, data); shareSoon(); return ok };
const mine = s => s.lead === me;
const known = s => s.lead !== other() || data.visited[s.id];   // may I see this stop?
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e };

// ---- choosing a person ----
for (const [id, name] of Object.entries(PEOPLE)) $('who').append(el('button', { textContent: name, onclick: () => start(id) }));
$('switch').onclick = () => { write('jerez-user', null); $('app').hidden = true; $('pick').hidden = false };

function tidy(d) {   // fill in anything missing, without marking the record as changed
  d = Object.assign({ visited: {}, notes: {}, answers: {}, marks: {} }, d);
  if (!COLOURS.some(c => c[0] === d.colour)) { d.colour = COLOURS[Math.floor(Math.random() * COLOURS.length)][0]; d.photos = 0 }
  d.photos = Math.min(PHOTOS, d.photos || 0); d.changes ||= 0;
  d.hunt = Object.assign({ ticks: {}, year: '' }, d.hunt); d.final ||= {}; d.asked ||= {};
  for (const n of Object.values(d.notes)) if (facts(n).length > FACTS) n.facts = facts(n).slice(0, FACTS);   // the limit used to be 10
  return d;
}
function start(id) {
  me = id; write('jerez-user', id); picked = null; shared = null;
  data = tidy(read('jerez-' + id)); write('jerez-' + id, data); theirNotes = read('jerez-from-' + other()) || {};
  $('pick').hidden = true; $('app').hidden = false; $('hello').textContent = 'Hi, ' + PEOPLE[id];
  tab('stops'); share();
  navigator.storage?.persist?.().catch(() => {});   // ask the phone not to clear the notes
}

// ---- sharing ----
let shared = null, sharing = false, again = false, timer;   // shared: null not tried yet, true up to date, false could not reach the site
const shareText = () => shared ? 'Saved and shared ✓' : shared === false ? "Saved on this phone. Not shared yet: it will keep trying." : 'Sharing...';
const showShared = () => { $('shared').textContent = shareText(); const s = $('fact-status'); if (s && !s.dataset.keep) s.textContent = shareText() };
const shareSoon = () => { shared = null; clearTimeout(timer); timer = setTimeout(share, 1200) };
const typing = () => $('sheet').open || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'checkbox';
async function share() {
  if (!me || $('app').hidden) return;
  if (sharing) { again = true; return }
  sharing = true; clearTimeout(timer); showShared();
  const who = me, sent = data.saved;
  try {
    const r = await fetch('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who, record: data }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw 0;
    const got = await r.json();
    if (who === me) {
      if (data.saved !== sent) again = true;
      else {
        shared = true; let changed = JSON.stringify(got.theirNotes) !== JSON.stringify(theirNotes);
        theirNotes = got.theirNotes; write('jerez-from-' + other(), theirNotes);
        if (!typing()) {   // never swap the notes out from under someone who is writing
          const next = tidy(got.record); if (JSON.stringify(next) !== JSON.stringify(data)) { if (JSON.stringify(next.notes) !== JSON.stringify(data.notes)) write('jerez-backup-' + me, data); data = next; write('jerez-' + me, data); changed = true }
          if (changed) refresh();
        }
      }
    }
  } catch { if (who === me) shared = false }
  sharing = false; showShared();
  if (again) { again = false; share() }
}
addEventListener('online', share); setInterval(() => document.hidden || share(), 20000);
document.addEventListener('visibilitychange', share);
// Home screen apps can stay open on an old version for days. This fetches the newest one. Notes are not touched.
$('update').onclick = async () => {
  const b = $('update'); b.disabled = true; b.textContent = 'Checking...';
  try {
    const r = await fetch('manifest.webmanifest?fresh=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout(10000) }); if (!r.ok) throw 0;
    await Promise.all(['./', 'style.css', 'app.js', 'data.js'].map(f => fetch(f, { cache: 'reload' })));
    try { sessionStorage.setItem('jerez-updated', '1') } catch {}
    location.reload();
  } catch { say('No signal') }
};
function say(text) { const b = $('update'); b.disabled = false; b.textContent = text; setTimeout(() => b.textContent = 'Check for updates', 4000) }
try { if (sessionStorage.getItem('jerez-updated')) { sessionStorage.removeItem('jerez-updated'); say('Up to date ✓') } } catch {}

function tab(name) {
  for (const t of ['map', 'stops', 'quiz', 'colour', 'hunt', 'score']) $('tab-' + t).hidden = t !== name;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'map') drawMap(); if (name === 'stops') drawStops(); if (name === 'quiz') drawQuiz(); if (name === 'colour') drawColour(); if (name === 'hunt') drawHunt(); if (name === 'score') drawScore();
}
document.querySelector('nav').onclick = e => e.target.dataset.tab && tab(e.target.dataset.tab);

// ---- map ----
const route = ROUTE.map(([x, y]) => [y, x]);
const legs = []; {   // legs[i] is the walk to stop i; the last one goes home
  let from = 0;
  for (const s of STOPS.slice(1)) { const to = route.findIndex((p, n) => n > from && p[0] === s.at[0] && p[1] === s.at[1]); legs.push(route.slice(from, to + 1)); from = to }
  legs.unshift([]); legs.push(route.slice(from));
}
function makeMap() {
  const at = (x, y) => L.CRS.EPSG3857.unproject(L.point(x, y));
  const wide = L.latLngBounds(at(-685920.26, 4393237.985), at(-680237.06, 4396954.005)), near = L.latLngBounds(at(-684499.46, 4394166.99), at(-681657.86, 4396025));
  map = L.map('map', { zoomSnap: .25, minZoom: 14, maxZoom: 18.5, maxBounds: wide, zoomControl: false });
  map.attributionControl.setPrefix(false).addAttribution('© IGN España, OpenStreetMap');
  L.imageOverlay('img/map-wide.jpg', wide, { zIndex: 1 }).addTo(map);
  const plain = L.imageOverlay('img/map.jpg', near, { zIndex: 2 }), detail = L.imageOverlay('img/map-detail.jpg', near, { zIndex: 2 });
  const swap = () => { const close = map.getZoom() >= 16.75; (close ? detail : plain).addTo(map); (close ? plain : detail).remove() };
  map.on('zoomend', swap); map.fitBounds(L.latLngBounds(route), { padding: [30, 50] }); swap();
  pins = L.layerGroup().addTo(map);
  let dot;
  map.on('locationfound', e => { if (!dot) dot = L.circleMarker(e.latlng, { radius: 9, color: '#fff', weight: 3, fillColor: '#f2b632', fillOpacity: 1 }).addTo(map); dot.setLatLng(e.latlng); $('locate').textContent = wide.contains(e.latlng) ? 'Where am I?' : 'You are outside this map' });
  map.on('locationerror', () => $('locate').textContent = 'Location is off');
  $('locate').onclick = () => map.locate({ watch: true, enableHighAccuracy: true });
}
function drawMap() {
  if (!map) makeMap(); map.invalidateSize(); pins.clearLayers();
  legs.forEach((leg, i) => {
    const s = STOPS[i], show = !s || s.legLead !== other() || data.visited[s.id];
    if (!show || !leg.length) return;
    L.polyline(leg, { color: '#fff', weight: 10, interactive: false }).addTo(pins); L.polyline(leg, { color: '#123c8c', weight: 6, interactive: false }).addTo(pins);
  });
  STOPS.forEach((s, i) => {
    if (!known(s)) return;
    const label = { station: 'S', lunch: 'L' }[s.id] || i;
    L.marker(s.at, { alt: s.name, icon: L.divIcon({ className: 'pin', iconSize: [44, 54], iconAnchor: [22, 53], html: `<svg viewBox="0 0 44 54"><path d="M22 53C16 42 3 34 3 21a19 19 0 0 1 38 0c0 13-13 21-19 32z" fill="${mine(s) ? '#123c8c' : '#a9c8f7'}" stroke="#fff" stroke-width="2.5"/><text x="22" y="28" text-anchor="middle" font-size="19" font-weight="700" fill="${mine(s) ? '#fff' : '#14284f'}">${label}</text></svg>` }) })
      .addTo(pins).on('click', () => open(s));
  });
}

// ---- list of stops ----
function drawStops() {
  $('list').replaceChildren(...STOPS.map(s => {
    const count = mine(s) && facts(data.notes[s.id]).length, who = s.lead === 'both' ? 'Together' : mine(s) ? `You lead, ${count} of ${FACTS} facts${data.notes[s.id]?.fake ? ' and a fake' : ', no fake yet'}` : PEOPLE[s.lead] + ' leads';
    const pic = known(s) ? el('img', { src: `img/${s.id}1.jpg`, alt: '' }) : el('span', { className: 'q', textContent: '?' });
    return el('li', {}, el('button', { onclick: () => open(s) }, el('time', { textContent: s.time }), el('span', {}, el('strong', { textContent: (known(s) ? s.name : 'Mystery stop') + (data.visited[s.id] ? ' ✓' : '') }), el('small', { textContent: who + '. ' + s.walk })), pic));
  }));
}

// ---- one stop ----
const facts = n => n?.facts || (n?.text || '').split('\n').map(t => t.trim()).filter(Boolean);   // older notes were one block of text
const told = (s, n) => order([...facts(n), ...(n?.fake ? [n.fake] : [])], s.id);   // the facts with the fake mixed in
const factFormat = s => `Find ${FACTS} true facts and 1 made-up fact about ${s.name} in Jerez de la Frontera, Spain. I am a tour guide there for the day, and my partner will be quizzed on them.

Rules:
- Each one is a single sentence of 20 words or fewer.
- The ${FACTS} facts must be true. Check them, and leave out anything you are not sure of.
- Include a year, number or name where you can, because these become quiz questions.
- The fake must sound just as believable as the real ones, in the same style and length.

Reply with only these ${FACTS + 1} lines, with no introduction, links or sources:
${'FACT: ...\n'.repeat(FACTS)}FAKE: ...`;
function readFacts(text) {   // copes with bullets, numbers and bold around the FACT and FAKE labels
  const found = { facts: [], fake: '' };
  for (const line of text.replace(/\*/g, '').split('\n')) {
    const m = line.match(/^[\s>\-•–\d.)#]*(FACT|FAKE)(?: FACT)?\s*\d*\s*[:.)–-]\s*(\S.*)$/i); if (!m) continue;
    if (m[1].toUpperCase() === 'FAKE') found.fake ||= m[2].trim(); else if (found.facts.length < FACTS) found.facts.push(m[2].trim());
  }
  return found;
}
function claudeFacts(s, n) {
  const note = el('p', { className: 'lock', role: 'status' }), prompt = factFormat(s);
  const copy = el('button', { className: 'opt', id: 'copy-format', textContent: 'Copy format', onclick: async () => {
    try { await navigator.clipboard.writeText(prompt); copy.textContent = 'Copied ✓'; setTimeout(() => copy.textContent = 'Copy format', 3000) }
    catch { const t = el('textarea', { value: prompt, rows: 6, readOnly: true, ariaLabel: 'Format to copy' }); copy.replaceWith(t); t.select(); note.textContent = 'Copy the selected text yourself.' }
  } });
  const fill = el('button', { className: 'main', id: 'fill-facts', disabled: true, textContent: facts(n).length || n.fake ? 'Replace my facts with these' : 'Fill in my facts', onclick: () => {
    const got = readFacts(paste.value); n.facts = got.facts; if (got.fake) n.fake = got.fake; n.at = Date.now(); save(); open(s, true); document.querySelector('.facts').scrollIntoView();
  } });
  const paste = el('textarea', { id: 'paste-facts', rows: 4, oninput: () => {
    const got = readFacts(paste.value); fill.disabled = !got.facts.length;
    note.textContent = !paste.value.trim() ? '' : got.facts.length ? `Found ${got.facts.length} of ${FACTS} facts and ${got.fake ? 'a fake' : 'no fake'}.` : 'No facts found. Each line should start with FACT: or FAKE:';
  } });
  return el('details', { className: 'peek' }, el('summary', { textContent: 'Get facts from Claude' }), el('p', { textContent: 'Copy the format and paste it into Claude. Then copy the whole reply and paste it below.' }), copy, el('label', { textContent: "Paste Claude's reply" }, paste), note, fill);
}
function factList(s, n) {
  const list = el('ol', { className: 'facts' }), status = el('p', { className: 'lock', id: 'fact-status', role: 'status', textContent: shareText() });
  const stored = () => { n.at = Date.now(); const ok = save(); if (ok) delete status.dataset.keep; else status.dataset.keep = 1; status.textContent = ok ? shareText() : "This phone is blocking storage. Keep this page open until your notes are shared." };
  const store = () => { n.facts = [...list.querySelectorAll('textarea')].flatMap(t => t.value.split('\n')).map(t => t.trim()).filter(Boolean); stored() };
  let extra = false;
  const row = text => { const t = el('textarea', { value: text, rows: 2, ariaLabel: 'Fact', oninput: () => {
    if (t.value.includes('\n')) {   // return moves to the next box, and a pasted list fills the empty ones
      const [first, ...rest] = t.value.split('\n'); t.value = first; let at = t.parentNode; extra = false;
      for (const line of rest.filter(x => x.trim())) { do at = at.nextSibling; while (at && at.firstChild.value.trim()); if (!at) { at = list.lastChild; extra = true; break } at.firstChild.value = line }
      const next = [...list.children].slice([...list.children].indexOf(at) + (rest.at(-1).trim() ? 0 : 1)).find(li => li === at || !li.firstChild.value.trim()); (next || at).firstChild.focus();
    }
    store(); if (extra) { status.textContent += ` Only ${FACTS} facts fit, so the rest of that list was left out.`; extra = false }
  } }); return el('li', {}, t) };
  const have = facts(n); list.append(...have.concat(Array(Math.max(0, FACTS - have.length)).fill('')).map(row));
  return el('div', {}, el('h3', { textContent: 'My facts' }), el('p', { className: 'lock', textContent: `${FACTS} facts, one in each box.` }), claudeFacts(s, n), list,
    el('label', { textContent: 'One fake fact' }, el('small', { textContent: `Make it sound real. ${PEOPLE[other()]} has to spot it later.` }), el('textarea', { id: 'fake', rows: 2, value: n.fake || '', oninput: e => { n.fake = e.target.value.replace(/\s+/g, ' ').trim(); stored() } })), status,
    el('button', { className: 'main', id: 'save-notes', textContent: 'Save my notes', onclick: () => {
      if (!told(s, n).length) status.textContent = 'Write a fact first.'; else if (save()) { share(); open(s) } else stored();
    } }));
}
function open(s, edit) {
  const box = el('div', { className: 'in' }), secret = s.lead === other(), parts = [];
  if (known(s)) parts.push(el('div', { className: 'pics' }, ...[1, 2].map(n => el('img', { src: `img/${s.id}${n}.jpg`, alt: s.name }))));
  box.append(el('p', { className: 'meta', textContent: `${s.time}, ${s.walk}` }), el('h2', { textContent: known(s) ? s.name : 'Mystery stop' }));
  if (secret) box.append(el('p', { textContent: known(s) ? `Listen to ${PEOPLE[s.lead]}. There are questions about this in the quiz.` : `${PEOPLE[s.lead]} knows the way. Follow, and tap the button when you arrive.` }));
  else {
    const own = mine(s) ? told(s, data.notes[s.id]) : [];
    if (own.length && !edit) box.append(el('h3', { textContent: 'Your notes' }), el('ul', { className: 'notes' }, ...own.map(t => el('li', { textContent: t }))), el('button', { className: 'opt', id: 'edit', textContent: 'Edit my notes', onclick: () => open(s, true) }));
    if (mine(s)) box.append(el('h3', { textContent: 'Ready-made facts' }));
    box.append(el('ul', {}, ...s.tell.map(t => el('li', { textContent: t }))));
  }
  if (mine(s) && (edit || !told(s, data.notes[s.id]).length)) {
    const n = data.notes[s.id] ||= {};
    const field = (key, label, tag) => el('label', { textContent: label }, el(tag, { id: 'f-' + key, value: n[key] || '', rows: 4, oninput: e => { n[key] = e.target.value; n.at = Date.now(); save() } }));
    box.append(factList(s, n), el('details', { className: 'peek' }, el('summary', { textContent: 'Extra question, no points' }), field('ask', `My own quiz question for ${PEOPLE[other()]}`, 'input'), field('answer', 'The answer', 'input')));
  }
  box.append(el('button', { className: 'main' + (data.visited[s.id] ? ' done' : ''), textContent: data.visited[s.id] ? 'Undo: not here yet' : "We're here!", onclick: () => { data.visited[s.id] = !data.visited[s.id]; save(); refresh(); open(s) } }));
  $('body').replaceChildren(...parts, box); if (!$('sheet').open) $('sheet').showModal(); $('sheet').scrollTop = 0;
}
$('close').onclick = () => $('sheet').close();
$('sheet').onclick = e => { if (e.target === $('sheet')) $('sheet').close() };
$('sheet').onclose = () => refresh();
function refresh() { const on = document.querySelector('nav .on'); if (on) tab(on.dataset.tab) }

// ---- quiz ----
const order = (list, seed) => [...list].sort((a, b) => hash(a + seed) - hash(b + seed));   // same shuffle every time
const hash = t => { let h = 7; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 9973 };
// My quiz comes from the other person's facts. For each stop they lead: spot the fake, then up to three facts with a gap.
const quizFor = (stops, notes) => stops.flatMap(s => (notes[s.id]?.fake && facts(notes[s.id]).length ? [{ s, fake: true, key: s.id + '#fake' }] : []).concat(order([...new Set(facts(notes[s.id]))].filter(blank), s.id).slice(0, POINTS.perStop).map(fact => ({ s, fact, key: s.id + '|' + fact }))));
const questions = () => quizFor(STOPS.filter(s => s.lead === other()), theirNotes);
const wordsIn = text => [...text.matchAll(/[\p{L}\p{N}](?:[\p{L}\p{N}'’.,-]*[\p{L}\p{N}])?/gu)];
function blank(fact) {   // hide a number if there is one, otherwise the longest word
  const words = wordsIn(fact); if (words.length < 3) return;
  const [w] = words.filter(w => /\d/.test(w[0]) || w[0].length > 3).sort((a, b) => /\d/.test(b[0]) - /\d/.test(a[0]) || b[0].length - a[0].length);
  return w && { text: fact.slice(0, w.index) + '_____' + fact.slice(w.index + w[0].length), answer: w[0] };
}
const ending = n => n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
function choices(s, fact, answer) {   // the right answer and two wrong ones, the same every time
  const digits = answer.match(/\d+/)?.[0]; let wrong;
  if (digits) {
    const n = +digits, steps = n >= 1000 ? [-112, -60, -35, -10, 12, 25, 48, 90] : n >= 100 ? [-40, -25, 30, 50] : n > 20 ? [-10, -5, 5, 10] : [-2, -1, 1, 2, 3];
    wrong = steps.map(x => n + x).filter(x => x > 0 && !(digits.length === 4 && n <= LAST && x > LAST)).map(x => answer.replace(digits, x).replace(/(\d)(st|nd|rd|th)$/, (_, d) => d + ending(x)));
  } else {
    const has = wordsIn(fact).map(w => w[0].toLowerCase()), big = w => w[0] !== w[0].toLowerCase();
    const pool = STOPS.filter(x => x === s || (x.lead === other() && known(x))).flatMap(x => [...facts(theirNotes[x.id]), ...x.tell]).flatMap(f => wordsIn(f).filter(w => w.index).map(w => w[0]));
    wrong = [...new Set(pool)].filter(w => w.length > 3 && !/\d/.test(w) && !has.includes(w.toLowerCase()))
      .sort((a, b) => (big(b) === big(answer)) - (big(a) === big(answer)) || Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length)).slice(0, 5);
  }
  return order([answer, ...order([...new Set(wrong)], fact).slice(0, 2)], fact + s.id);
}
function spotFake(s, key) {
  const n = theirNotes[s.id], name = PEOPLE[other()], done = data.asked[key];
  const pick = t => { data.asked[key] = t === n.fake ? 'yes' : 'no'; save(); spotFake(s, key) };
  $('body').replaceChildren(el('div', { className: 'in' }, el('h2', { textContent: done ? done === 'yes' ? 'Well spotted!' : `${name} fooled you!` : 'Which one is fake?' }), el('p', { className: 'meta', textContent: s.name }),
    ...(done ? [el('p', { textContent: `The fake was: ${n.fake}` })] : told(s, n).map(t => el('button', { className: 'opt', textContent: t, onclick: () => pick(t) })))));
  if (!$('sheet').open) $('sheet').showModal(); $('sheet').scrollTop = 0;
}
function drawQuiz() {
  const name = PEOPLE[other()], list = questions(), locked = !!data.final.ready, wasOpen = $('extra')?.open, top = $('tab-quiz').scrollTop;
  const out = [el('h2', { textContent: `${name}'s quiz for you` }), el('p', { textContent: `Made from the facts ${name} wrote. Do it on the train home: spot the fake at each stop, then fill in the gaps. Getting them all right earns ${POINTS.quiz} points.` })];
  if (list.length) out.push(el('p', { className: 'score', textContent: `${list.filter(q => data.asked[q.key] === 'yes').length} right, ${list.filter(q => !data.asked[q.key]).length} to go` }));
  for (const s of STOPS.filter(s => s.lead === other())) {
    const fake = list.find(q => q.s === s && q.fake), qs = list.filter(q => q.s === s && !q.fake);
    if (!known(s)) { out.push(el('p', { className: 'lock', textContent: `${s.time} mystery stop: ${fake || qs.length ? `unlocks when you arrive and tap "We're here!" under Stops.` : `no facts from ${name} yet.`}` })); continue }
    out.push(el('h3', { textContent: s.name }));
    if (!fake && !qs.length) { out.push(el('p', { className: 'lock', textContent: `No facts from ${name} yet. They appear here once ${name} saves them.` })); continue }
    if (fake) {
      const a = data.asked[fake.key];
      out.push(el('button', { className: a ? 'opt ' + a : 'main', disabled: !!a || locked, textContent: a ? a === 'yes' ? 'You spotted the fake' : 'The fake fooled you' : 'Spot the fake', onclick: () => spotFake(s, fake.key) }));
      if (!a) { if (qs.length) out.push(el('p', { className: 'lock', textContent: `${qs.length} ${qs.length === 1 ? 'question appears' : 'questions appear'} after that, so they don't give the fake away.` })); continue }
    }
    for (const { fact, key } of qs) {
      const b = blank(fact), a = data.asked[key], given = data.answers[key];
      out.push(el('div', { className: 'ask fact' }, el('b', { textContent: a ? fact : b.text }), ...choices(s, fact, b.answer).map(o => el('button', { className: 'opt' + (a ? o === b.answer ? ' yes' : o === given ? ' no' : '' : ''), textContent: o, disabled: !!a || locked,
        onclick: () => { data.answers[key] = o; data.asked[key] = o === b.answer ? 'yes' : 'no'; save(); drawQuiz() } }))));
    }
  }
  const own = STOPS.filter(mine), made = quizFor(own, data.notes);
  out.push(el('h3', { textContent: `Your quiz for ${name}` }), el('p', { className: 'lock', textContent: `Made from your notes. It appears on ${name}'s phone by itself.` }),
    el('ul', {}, ...own.map(s => { const qs = made.filter(q => q.s === s), gaps = qs.filter(q => !q.fake).length; return el('li', { textContent: `${s.name}: ${gaps} of ${POINTS.perStop} questions${qs.length > gaps ? ' and a fake' : ', no fake yet'}` }) })));
  out.push(el('details', { id: 'extra', className: 'peek', open: !!wasOpen }, el('summary', { textContent: 'Extra questions, no points' }), ...extras()));
  $('tab-quiz').replaceChildren(...out); $('tab-quiz').scrollTop = top;
}
function extras() {   // the ready-made questions, plus any I wrote myself
  const name = PEOPLE[other()], out = [el('h3', { textContent: `Were you listening to ${name}?` })];
  const theirs = STOPS.filter(s => s.lead === other()), total = theirs.flatMap(s => s.quiz).length;
  const right = theirs.flatMap(s => s.quiz.filter((q, i) => data.answers[s.id + i] === q[1])).length;
  out.push(el('p', { className: 'score', textContent: `${right} out of ${total}` }));
  for (const s of theirs) {
    if (!known(s)) { out.push(el('p', { className: 'lock', textContent: `${s.time} mystery stop: two questions unlock when you arrive.` })); continue }
    out.push(el('h3', { textContent: s.name }));
    s.quiz.forEach(([question, answer, ...wrong], i) => {
      const id = s.id + i, given = data.answers[id];
      out.push(el('div', { className: 'ask' }, el('b', { textContent: question }), ...order([answer, ...wrong], id).map(o => el('button', { className: 'opt' + (given ? o === answer ? ' yes' : o === given ? ' no' : '' : ''), textContent: o, disabled: !!given, onclick: () => { data.answers[id] = o; save(); drawQuiz() } }))));
    });
  }
  out.push(el('h3', { textContent: `Your questions for ${name}` }));
  const own = STOPS.filter(s => mine(s) && data.notes[s.id]?.ask);
  if (!own.length) out.push(el('p', { className: 'lock', textContent: 'Write a question at any stop you lead. Then read it out from here.' }));
  for (const s of own) {
    const n = data.notes[s.id], mark = (v, text) => el('button', { className: 'opt' + (data.marks[s.id] === v ? v === 'yes' ? ' yes' : ' no' : ''), textContent: text, onclick: () => { data.marks[s.id] = v; save(); drawQuiz() } });
    out.push(el('div', { className: 'ask' }, el('b', { textContent: n.ask }), el('details', {}, el('summary', { textContent: 'Show the answer' }), n.answer || 'No answer written'), mark('yes', `${name} got it`), mark('no', `${name} missed it`)));
  }
  return out;
}

// ---- colour hunt ----
const PHOTOS = 9, CHANGES = 3;
let picked;   // tapped in the guess list but not confirmed yet
// The phones never talk to each other. The code carries one person's colour, guess and photo count to the other phone.
// Codes go up in steps of 11, so a mistyped digit is always caught.
const colourAt = name => COLOURS.findIndex(c => c[0] === name);
const codeFor = (who, { colour, guess, first, photos }) => String(10000 + 11 * ((((Object.keys(PEOPLE).indexOf(who) * COLOURS.length + colourAt(colour)) * COLOURS.length + colourAt(guess)) * 2 + first) * (PHOTOS + 1) + photos));
const myHunt = () => ({ colour: data.colour, guess: data.guess, first: data.changes ? 0 : 1, photos: data.photos });
const guessPoints = (from, colour) => from.guess === colour ? POINTS.guess + (from.first ? POINTS.first : 0) : 0;
function readCode(who, code) {
  for (const [colour] of COLOURS) for (const [guess] of COLOURS) for (const first of [0, 1]) for (let photos = 0; photos <= PHOTOS; photos++) {
    const found = { colour, guess, first, photos }; if (codeFor(who, found) === code) return found;
  }
}
function swapCodes(code, readTheirs, found, back) {
  const them = PEOPLE[other()], wrong = el('p', { className: 'lock', role: 'status' });
  const input = el('input', { className: 'entry', inputMode: 'numeric', maxLength: code.length, autocomplete: 'off', oninput: () => {
    wrong.textContent = ''; if (input.value.length < code.length) return;
    const theirs = readTheirs(input.value);
    if (theirs) { input.blur(); found(theirs) } else wrong.textContent = input.value === code ? `That's your own code. Type ${them}'s.` : `That isn't ${them}'s code. Check the numbers.`;
  } });
  return [el('p', { className: 'code' }, el('span', { textContent: 'Your code' }), el('strong', { textContent: code })),
    el('label', { textContent: `Type ${them}'s code` }, input), wrong, el('button', { className: 'main done', textContent: 'Not yet, go back', onclick: back })];
}
function swatch(colour, className, ...kids) {
  const [, back, ink] = COLOURS.find(c => c[0] === colour), s = el('div', { className: 'swatch ' + className }, ...kids);
  s.style.background = back; s.style.color = ink; return s;
}
function drawColour() {
  const n = data.photos, them = PEOPLE[other()], left = CHANGES - data.changes;
  const set = changes => { Object.assign(data, changes); save(); drawColour() };
  const show = (...parts) => $('tab-colour').replaceChildren(...parts);
  const result = (who, colour, photos, ...more) => swatch(colour, 'result', el('span', { textContent: `${who}'s secret colour was` }), el('strong', { textContent: colour }), el('span', { textContent: `${photos} out of ${PHOTOS} photos` }), ...more);

  if (data.theirs) return show(   // both have revealed
    el('h2', { textContent: data.guess === data.theirs.colour ? `You guessed it! ${guessPoints(myHunt(), data.theirs.colour)} points.` : `Not quite. You guessed ${data.guess}.` }),
    result(them, data.theirs.colour, data.theirs.photos), result(PEOPLE[me], data.colour, n, el('span', { textContent: data.theirs.guess === data.colour ? `${them} guessed it! ${guessPoints(data.theirs, data.colour)} points.` : `${them} guessed ${data.theirs.guess}.` })));

  if (data.ready) {   // I have revealed, waiting for the other code
    return show(el('h2', { textContent: 'Ready to reveal' }), el('p', { textContent: `Your guess is ${data.guess}. Swap codes with ${them} to see both colours.` }),
      ...swapCodes(codeFor(me, myHunt()), code => readCode(other(), code), theirs => set({ theirs }), () => set({ ready: false })));
  }

  const guess = el('details', { className: 'peek', open: !!picked }, el('summary', { textContent: data.guess ? `My guess for ${them}: ${data.guess}` : `Guess ${them}'s colour` }));
  if (data.guess && !left) guess.append(el('p', { className: 'lock', textContent: 'No changes left. This is your final guess.' }));
  else {
    if (data.guess) guess.append(el('p', { className: 'lock', textContent: `You can change your mind ${left} more ${left === 1 ? 'time' : 'times'}.${data.changes ? '' : ` Never changing it earns ${POINTS.first} extra points if you're right.`}` }));
    guess.append(el('div', { className: 'choices' }, ...COLOURS.map(([c]) => { const b = el('button', { className: 'opt', textContent: c, onclick: () => { picked = c === data.guess ? null : c; drawColour(); $('tab-colour').querySelectorAll('.peek')[1].open = true } }); b.prepend(swatch(c, 'dot')); b.setAttribute('aria-pressed', c === (picked || data.guess)); return b })));
    if (picked) guess.append(el('button', { className: 'main', id: 'confirm', textContent: data.guess ? `Change my guess to ${picked}` : `Guess ${picked}`, onclick: () => { const c = picked; picked = null; set({ guess: c, changes: data.changes + (data.guess ? 1 : 0) }) } }));
  }
  show(el('h2', { textContent: 'Secret colour hunt' }),
    el('p', { textContent: `Photograph ${PHOTOS} things in your secret colour. Don't let ${them} see it.` }),
    el('details', { className: 'peek' }, el('summary', { textContent: 'Peek at my colour' }), swatch(data.colour, '', el('strong', { textContent: data.colour }))),
    guess,
    el('button', { className: 'tally', style: `--n:${n}`, disabled: n >= PHOTOS, onclick: () => set({ photos: n + 1 }) }, el('strong', { textContent: `${n} / ${PHOTOS}` }), el('span', { textContent: n >= PHOTOS ? `All ${PHOTOS} found!` : 'Tap after each photo' })),
    el('button', { className: 'opt', textContent: 'Undo one', disabled: !n, onclick: () => set({ photos: n - 1 }) }),
    el('button', { className: 'main', id: 'reveal', disabled: !data.guess, textContent: data.guess ? 'Reveal colours' : `Guess ${them}'s colour before you reveal`, onclick: () => { picked = null; set({ ready: true }) } }));
}

// ---- scavenger hunt ----
const FIRST = 1000, LAST = 2026;   // years the date box accepts
const yearOf = text => /^\d{4}$/.test(text) && +text >= FIRST && +text <= LAST ? +text : 0;   // 0 means no date
const ticked = () => HUNT.flatMap(([, points, items]) => Object.keys(items).map(id => id !== 'date' && data.hunt.ticks[id] ? points : 0)).reduce((a, b) => a + b, 0);
const huntMax = HUNT.reduce((sum, [, points, items]) => sum + points * Object.keys(items).length, 0);
const datePoints = HUNT.find(([, , items]) => items.date)[1];
function drawHunt() {
  const h = data.hunt, show = (...parts) => $('tab-hunt').replaceChildren(...parts);
  const set = changes => { Object.assign(h, changes); save(); drawHunt(); $('tab-hunt').scrollTop = 0 };
  if (h.done) return show(el('h2', { textContent: 'Hunt finished' }), el('p', { textContent: 'Your points are saved and hidden. The Score tab shows what to do on the train home.' }),
    el('button', { className: 'main', textContent: 'Go to Score', onclick: () => tab('score') }),
    el('button', { className: 'main done', textContent: 'Not finished, go back', disabled: !!data.final.ready, onclick: () => set({ done: false }) }));

  const box = (id, text) => el('label', { className: 'tick' }, el('input', { type: 'checkbox', checked: !!h.ticks[id], onchange: e => { h.ticks[id] = e.target.checked; save() } }), el('span', { textContent: text }));
  const date = text => {
    const note = el('small', { role: 'status' }), check = () => note.textContent = h.year && !yearOf(h.year) ? `Enter a year from ${FIRST} to ${LAST}.` : '';
    const field = el('label', { className: 'date' }, `${text}. Oldest one wins.`, el('input', { inputMode: 'numeric', maxLength: 4, placeholder: 'Year', autocomplete: 'off', value: h.year, oninput: e => { h.year = e.target.value.trim(); save(); note.textContent = '' }, onchange: check }), note);
    check(); return field;
  };
  show(el('h2', { textContent: 'Scavenger hunt' }),
    el('details', { className: 'peek' }, el('summary', { textContent: 'Rules' }), el('ul', {}, ...RULES.map(r => el('li', { textContent: r })))),
    ...HUNT.flatMap(([title, points, items]) => [el('h3', { textContent: `${title}, ${points} ${points === 1 ? 'point' : 'points'} each` }), ...Object.entries(items).map(([id, text]) => id === 'date' ? date(text) : box(id, text))]),
    el('button', { className: 'main', id: 'finish', textContent: "We're at San Miguel: finish", onclick: () => set({ done: true }) }));
}

// ---- final score ----
// This code carries who, hunt points without the date, the year, and that person's own quiz points.
const YEARS = LAST - FIRST + 2;
const finalCode = (who, hunt, year, quiz) => String(10000000 + 11 * (((Object.keys(PEOPLE).indexOf(who) * 30 + hunt) * YEARS + (year && year - FIRST + 1)) * 20 + quiz));
function readFinal(who, code) {
  let n = (code - 10000000) / 11; if (!Number.isInteger(n) || n < 0) return;
  const quiz = n % 20; n = (n - quiz) / 20; if (quiz > POINTS.quiz) return;
  const hunt = Math.floor(n / YEARS) - Object.keys(PEOPLE).indexOf(who) * 30, year = n % YEARS && n % YEARS + FIRST - 1;
  if (hunt >= 0 && hunt < 30) return { hunt, year, quiz };
}
function drawScore() {
  const f = data.final, them = PEOPLE[other()], year = yearOf(data.hunt.year), show = (...parts) => $('tab-score').replaceChildren(...parts);
  const set = changes => { Object.assign(f, changes); save(); drawScore(); $('tab-score').scrollTop = 0 };
  const asked = questions(), right = asked.length ? Math.round(asked.filter(q => data.asked[q.key] === 'yes').length / asked.length * POINTS.quiz) : 0, todo = asked.filter(q => !data.asked[q.key]).length;

  if (f.theirs) {
    const t = f.theirs, oldest = (a, b) => a && (!b || a <= b) ? datePoints : 0;   // the same year scores for both
    const rows = [['Scavenger hunt and extras', ticked(), t.hunt], [`Oldest date (${year || 'none'}, ${t.year || 'none'})`, oldest(year, t.year), oldest(t.year, year)],
      ['Colour photos', data.photos * POINTS.photo, data.theirs.photos * POINTS.photo], ['Colour guess', guessPoints(myHunt(), data.theirs.colour), guessPoints(data.theirs, data.colour)], ['Quiz', right, t.quiz]];
    const my = rows.reduce((n, r) => n + r[1], 0), their = rows.reduce((n, r) => n + r[2], 0), line = (tag, cells) => el('tr', {}, ...cells.map(c => el(tag, { textContent: c })));
    return show(el('h2', { textContent: my === their ? "It's a draw!" : `${my > their ? PEOPLE[me] : them} wins!` }),
      el('table', {}, el('thead', {}, line('th', ['', PEOPLE[me], them])), el('tbody', {}, ...rows.map(r => line('td', r))), el('tfoot', {}, line('th', ['Total', my, their]))),
      el('p', { className: 'score', textContent: my === their ? 'Make the midnight drinks together.' : `${my > their ? them : PEOPLE[me]} makes the drinks at midnight.` }));
  }
  if (f.ready) return show(el('h2', { textContent: 'The big reveal' }), el('p', { textContent: `Swap codes with ${them} to see who won.` }),
    ...swapCodes(finalCode(me, ticked(), year, right), code => readFinal(other(), code), theirs => set({ theirs }), () => set({ ready: false })));

  const steps = [['hunt', 'Finish the scavenger hunt', data.hunt.done], ['colour', 'Guess and reveal the colours', !!data.theirs], ['quiz', asked.length ? `Answer ${them}'s quiz${todo ? ` (${todo} left)` : ''}` : `Answer ${them}'s quiz: no facts from ${them} yet`, asked.length && !todo]];
  const ready = steps.every(s => s[2]);
  show(el('h2', { textContent: 'Final score' }), el('p', { textContent: 'Do these three things, then see who won the day.' }),
    ...steps.map(([to, text, done]) => el('button', { className: 'opt' + (done ? ' yes' : ''), textContent: (done ? '✓ ' : '') + text, onclick: () => tab(to) })),
    el('button', { className: 'main', id: 'final', disabled: !ready, textContent: ready ? 'Ready for the big reveal' : 'Finish all three first', onclick: () => set({ ready: true }) }),
    el('h3', { textContent: 'How points work' }), el('ul', {}, ...[`Scavenger hunt: 1, 2 or 3 points an item, up to ${huntMax}.`, `Colour hunt: ${POINTS.photo} point a photo, ${POINTS.guess} for guessing ${them}'s colour, and ${POINTS.first} more if you never changed your guess. Up to ${PHOTOS * POINTS.photo + POINTS.guess + POINTS.first}.`, `Quiz: up to ${POINTS.quiz}, by the share you get right, so it doesn't matter who wrote more facts.`].map(x => el('li', { textContent: x }))));
}

$('credits').append(...CREDITS.flatMap(([, by, file]) => [el('a', { href: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_')), textContent: file }), ` (${by}); `]));
const last = read('jerez-user'); if (PEOPLE[last]) start(last);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

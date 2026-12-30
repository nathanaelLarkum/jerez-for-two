// Saved on this phone only, one record per person.
const $ = id => document.getElementById(id);
const read = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} };
let me, data, map, pins;

const other = () => Object.keys(PEOPLE).find(p => p !== me);
const save = () => write('jerez-' + me, data);
const mine = s => s.lead === me;
const known = s => s.lead !== other() || data.visited[s.id];   // may I see this stop?
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e };

// ---- choosing a person ----
for (const [id, name] of Object.entries(PEOPLE)) $('who').append(el('button', { textContent: name, onclick: () => start(id) }));
$('switch').onclick = () => { write('jerez-user', null); $('app').hidden = true; $('pick').hidden = false };

function start(id) {
  me = id; write('jerez-user', id);
  data = Object.assign({ visited: {}, notes: {}, answers: {}, marks: {} }, read('jerez-' + id));
  $('pick').hidden = true; $('app').hidden = false; $('hello').textContent = 'Hi, ' + PEOPLE[id];
  tab('map');
}
function tab(name) {
  for (const t of ['map', 'stops', 'quiz']) $('tab-' + t).hidden = t !== name;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  if (name === 'map') drawMap(); if (name === 'stops') drawStops(); if (name === 'quiz') drawQuiz();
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
  map.on('locationfound', e => { if (!dot) dot = L.circleMarker(e.latlng, { radius: 9, color: '#fff', weight: 3, fillColor: '#1a7cff', fillOpacity: 1 }).addTo(map); dot.setLatLng(e.latlng); $('locate').textContent = wide.contains(e.latlng) ? 'Where am I?' : 'You are outside this map' });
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
    L.marker(s.at, { alt: s.name, icon: L.divIcon({ className: 'pin', iconSize: [44, 54], iconAnchor: [22, 53], html: `<svg viewBox="0 0 44 54"><path d="M22 53C16 42 3 34 3 21a19 19 0 0 1 38 0c0 13-13 21-19 32z" fill="${mine(s) ? '#c2273a' : '#123c8c'}" stroke="#fff" stroke-width="2.5"/><text x="22" y="28" text-anchor="middle" font-size="19" font-weight="700" fill="#fff">${label}</text></svg>` }) })
      .addTo(pins).on('click', () => open(s));
  });
}

// ---- list of stops ----
function drawStops() {
  $('list').replaceChildren(...STOPS.map(s => {
    const who = s.lead === 'both' ? 'Together' : mine(s) ? 'You lead' : PEOPLE[s.lead] + ' leads';
    const pic = known(s) ? el('img', { src: `img/${s.id}1.jpg`, alt: '' }) : el('span', { className: 'q', textContent: '?' });
    return el('li', {}, el('button', { onclick: () => open(s) }, el('time', { textContent: s.time }), el('span', {}, el('strong', { textContent: (known(s) ? s.name : 'Mystery stop') + (data.visited[s.id] ? ' ✓' : '') }), el('small', { textContent: who + '. ' + s.walk })), pic));
  }));
}

// ---- one stop ----
function open(s) {
  const box = el('div', { className: 'in' }), secret = s.lead === other(), parts = [];
  if (known(s)) parts.push(el('div', { className: 'pics' }, ...[1, 2].map(n => el('img', { src: `img/${s.id}${n}.jpg`, alt: s.name }))));
  box.append(el('p', { className: 'meta', textContent: `${s.time}, ${s.walk}` }), el('h2', { textContent: known(s) ? s.name : 'Mystery stop' }));
  if (secret) box.append(el('p', { textContent: known(s) ? `Listen to ${PEOPLE[s.lead]}. There are questions about this in the quiz.` : `${PEOPLE[s.lead]} knows the way. Follow, and tap the button when you arrive.` }));
  else {
    if (mine(s)) box.append(el('p', { innerHTML: '<b>Tell your story here:</b>' }));
    box.append(el('ul', {}, ...s.tell.map(t => el('li', { textContent: t }))));
  }
  if (mine(s)) {
    const n = data.notes[s.id] ||= {};
    const field = (key, label, tag) => el('label', { textContent: label }, el(tag, { id: 'f-' + key, value: n[key] || '', rows: 4, oninput: e => { n[key] = e.target.value; save() } }));
    box.append(field('text', 'My notes', 'textarea'), field('ask', `My own quiz question for ${PEOPLE[other()]}`, 'input'), field('answer', 'The answer', 'input'));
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
function drawQuiz() {
  const name = PEOPLE[other()], out = [el('h2', { textContent: `Were you listening to ${name}?` })];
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
  $('tab-quiz').replaceChildren(...out);
}

$('credits').append(...CREDITS.flatMap(([, by, file]) => [el('a', { href: 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_')), textContent: file }), ` (${by}); `]));
const last = read('jerez-user'); if (PEOPLE[last]) start(last);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

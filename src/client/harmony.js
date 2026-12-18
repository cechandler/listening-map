/* ---------- beats, chords, and melody (decision 105) ----------
   The measure grid is either steady (a tempo and where m. 1 begins) or tapped: S.grid.beats holds the time of every
   beat from m. 1 beat 1, so measures follow a performance that speeds up and slows down. Chords and melody are typed
   one measure at a time and stored as typed, by measure (S.harmony.chords[1] is m. 1; [0] is the pickup), so they move
   with the beats. The harmony engine (Theory) reads and checks them; nothing here knows any theory. */
const tappedBeats = () => S.grid.beats && S.grid.beats.length > 1 ? S.grid.beats : null;
// Beats from m. 1 beat 1 to a time, and back. Outside the tapped beats, the tempo at that end goes on.
function beatAt(t){
  const b = tappedBeats(); if (!b) return (t - S.grid.offset) / beatLen();
  const n = b.length - 1;
  if (t <= b[0]) return (t - b[0]) / (b[1] - b[0]);
  if (t >= b[n]) return n + (t - b[n]) / endBeat(b);
  let lo = 0, hi = n; while (hi - lo > 1){ const m = (lo + hi) >> 1; if (b[m] <= t) lo = m; else hi = m; }
  return lo + (t - b[lo]) / (b[hi] - b[lo]);
}
function timeAt(x){
  const b = tappedBeats(); if (!b) return S.grid.offset + x * beatLen();
  const n = b.length - 1;
  if (x <= 0) return b[0] + x * (b[1] - b[0]);
  if (x >= n) return b[n] + (x - n) * endBeat(b);
  const i = Math.floor(x); return b[i] + (x - i) * (b[i + 1] - b[i]);
}
// One late last tap shouldn't set the tempo for the rest of the piece, so the end uses the last four beats.
const endBeat = b => { const n = b.length - 1, k = Math.min(4, n); return (b[n] - b[n - k]) / k; };
// Taps as beats: double taps are dropped, and a gap of about two or more beats is a missed tap, filled in evenly.
function tapsToBeats(taps){
  const t = []; for (const x of taps) if (!t.length || x - t[t.length - 1] > 0.15) t.push(x);
  if (t.length < 3) return t;
  const out = [t[0]], gaps = t.slice(1).map((x, i) => x - t[i]);
  gaps.forEach((g, i) => {
    const near = gaps.slice(Math.max(0, i - 4), i + 5).sort((a, b) => a - b), med = near[(near.length - 1) >> 1], n = Math.max(1, Math.round(g / med));
    for (let j = 1; j <= n; j++) out.push(+(t[i] + g * j / n).toFixed(3));
  });
  return out;
}

/* Tapping: the beats kept from before the playhead, then each new tap. */
let tapping = null;
function startTapping(){
  if (locked || tapping) return;
  if (!P.kind) return toast('Load the recording first, then tap along with it.');
  const t = P.t(), old = tappedBeats();
  tapping = {keep: old && t > old[0] ? old.filter(x => x < t - 0.05) : [], taps: [], prev: snapshot()};
  $('#tapBar').hidden = false; tapSays(); $('#tapHit').focus();
  if (!P.playing()) P.play();
}
function tapSays(){
  const n = tapping.keep.length + tapping.taps.length, bpb = S.grid.bpb || 4;
  $('#tapPos').textContent = n ? `m. ${Math.floor((n - 1) / bpb) + 1} b. ${(n - 1) % bpb + 1}` : 'Waiting for beat 1 of m. 1';
}
function tapNow(){
  if (!tapping) return;
  const t = P.t(); if (!P.playing()) return toast('Press play, then tap with the music.');
  // After a jump back, the taps made from there on replace the ones already made.
  tapping.keep = tapping.keep.filter(x => x < t - 0.15); tapping.taps = tapping.taps.filter(x => x < t - 0.15); tapping.taps.push(t);
  tapSays();
}
function stopTapping(save){
  if (!tapping) return;
  const {keep, taps, prev} = tapping; tapping = null; $('#tapBar').hidden = true;
  if (!save || !taps.length) return;
  const beats = tapsToBeats([...keep, ...taps]);
  if (beats.length < 4) return toast('Tap at least four beats to set the measures.');
  S.grid.beats = beats; S.grid.on = true; S.grid.offset = beats[0];
  S.grid.bpm = +(60 * (beats.length - 1) / (beats[beats.length - 1] - beats[0])).toFixed(1);
  P.pause(); commit(prev); renderAll(); renderInfo();
  toast(`Measures set from ${beats.length} beats. To fix a stretch, move to it and tap again from there.`);
}

/* What has been typed */
const TONICS = [0, 1].flatMap(m => Theory.KEYS[m ? 'minor' : 'major'].map(k => ({L: k[0], a: k[1], mode: m ? 'minor' : 'major'})));
const keyWords = k => Theory.pn(k) + ' ' + k.mode;
const harmonyOf = () => S.harmony || {key: TONICS[0], chords: [], melody: []};
const typedAnything = () => { const h = harmonyOf(); return h.chords.length > 0 || h.melody.length > 0; };
let readCache = {key: '', v: null};
function readHarmony(){
  const h = harmonyOf(), key = JSON.stringify([h, S.grid.bpb]);
  if (readCache.key !== key) readCache = {key, v: Theory.harmonyLine({key: h.key, bpb: S.grid.bpb || 4, chords: h.chords, melody: h.melody})};
  return readCache.v;
}
function setHarmony(fn){
  const h = JSON.parse(JSON.stringify(harmonyOf())); fn(h);
  for (const k of ['chords', 'melody']){ for (let i = 0; i < h[k].length; i++) h[k][i] = h[k][i] || ''; while (h[k].length && !h[k][h[k].length - 1].trim()) h[k].pop(); }
  S.harmony = h;
}

/* Timeline lanes */
let hSel = null; // {row: 'chords' | 'melody', b}
function harmonyLanes(W){
  if (!S.grid.on || !typedAnything()) return '';
  const r = readHarmony();
  return [['chords', 'Chords'], ['melody', 'Melody']].filter(([k]) => harmonyOf()[k].length).map(([k, name]) =>
    `<div class="row r-harm"><div class="lab"><span class="lname">${name}</span></div><div class="trk" data-k="harmtrk" style="width:${W}px">` + r[k].map(e => {
      const a = clamp(timeAt(e.b), 0, dur()), b = clamp(timeAt(e.b + e.len), 0, dur()); if (b - a < 0.01) return '';
      const on = hSel && hSel.row === k && Math.abs(hSel.b - e.b) < 1e-6;
      return `<button type="button" class="hev ${k}${e.ok ? '' : ' bad'}${e.spell ? ' ask' : ''}${on ? ' sel' : ''}" data-k="hev" data-row="${k}" data-b="${e.b}" data-m="${e.m}" style="left:${a * pps}px;width:${Math.max(2, (b - a) * pps - 1)}px" title="${esc(e.say || e.msg)}">${e.keyMark && k === 'chords' ? `<em>${esc(e.keyMark)}</em> ` : ''}${esc(e.ok ? e.label : e.text)}</button>`;
    }).join('') + '</div></div>').join('');
}
function pickHarmony(row, b, m){
  hSel = {row, b}; P.seek(Math.max(0, timeAt(b))); $('#harm').open = true; renderTimeline(); sayHarmony(row, m, b);
}

/* The panel: a box for chords and a box for melody in each measure */
const measureCount = () => clamp(Math.ceil(beatAt(dur()) / (S.grid.bpb || 4) - 0.05), 1, 400);
const hasPickup = () => timeAt(-1) > -0.05 && (S.grid.beats ? S.grid.beats[0] : S.grid.offset) > 0.05;
const barWords = m => m ? 'm. ' + m : 'Pickup';
let panelKey = '', barNow = -1;
function renderHarmony(){
  const el = $('#harm'), body = $('#harmBody'), h = harmonyOf(), any = typedAnything();
  el.hidden = locked && (!any || presenting);
  if (el.hidden) return;
  $('#harmSum').textContent = any ? `${keyWords(h.key)} · ${h.chords.filter(Boolean).length} measures of chords, ${h.melody.filter(Boolean).length} of melody` : 'Type Roman numerals or chord symbols, and melody notes';
  const n = S.grid.on ? Math.max(measureCount(), h.chords.length - 1, h.melody.length - 1) : 0, from = S.grid.on && (hasPickup() || h.chords[0] || h.melody[0]) ? 0 : 1;
  const key = [S.grid.on, n, from, locked, S.source.name].join();
  if (key !== panelKey){
    panelKey = key; barNow = -1;
    const ro = locked ? ' disabled' : '';
    body.innerHTML = !S.grid.on ? `<p class="note">Chords and melody are typed measure by measure, so set the measures first.</p>
      <div class="actions"><button class="btn pri" type="button" data-h="tap">Tap beats</button><button class="btn" type="button" data-h="steady">Use a steady tempo</button></div>`
    : `<div class="harmtop"><label class="field"><span>Key</span><select id="hKey"${ro}>${TONICS.map((k, i) => `<option value="${i}">${keyWords(k)}</option>`).join('')}</select></label>
        <div class="note harmhelp edit-only">Type <b>I ii6 V7</b> or <b>C Dm/F G7</b>, and notes such as <b>E F# G</b>. Entries share the measure evenly: two entries in 4/4 get two beats each. A period holds the last one (<b>I . . V</b>), <b>r</b> is a rest in the melody, and <b>G:</b> changes the key (<b>g:</b> for minor). <kbd>Enter</kbd> moves to the next measure, and <kbd class="modk">Ctrl</kbd> <kbd>Enter</kbd> plays from this one.</div></div>
      <p class="harminfo" id="harmInfo" role="status"></p>
      <div class="bars">${Array.from({length: n - from + 1}, (_, i) => i + from).map(m => `<div class="bar" data-m="${m}"><button type="button" class="barno" data-h="play" title="Play from here">${barWords(m)}</button>
        <input type="text" data-row="chords" aria-label="Chords, ${m ? 'measure ' + m : 'pickup'}" placeholder="chords" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" maxlength="120"${ro}>
        <input type="text" data-row="melody" aria-label="Melody, ${m ? 'measure ' + m : 'pickup'}" placeholder="melody" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off" maxlength="160"${ro}></div>`).join('')}</div>`;
    modKeys(body);
  }
  if (!S.grid.on) return;
  $('#hKey').value = String(Math.max(0, TONICS.findIndex(k => k.L === h.key.L && k.a === h.key.a && k.mode === h.key.mode)));
  body.querySelectorAll('.bar input').forEach(i => { const v = h[i.dataset.row][+i.parentNode.dataset.m] || ''; if (i.value !== v && (i !== document.activeElement || i.value.trim() !== v.trim())) i.value = v; });
  markBars();
}
function markBars(){
  const r = readHarmony(), bad = {};
  for (const k of ['chords', 'melody']) for (const e of r[k]) if (!e.ok) bad[k + e.m] = 'bad'; else if (e.spell) bad[k + e.m] ||= 'ask';
  document.querySelectorAll('#harmBody .bar input').forEach(i => { const s = bad[i.dataset.row + i.parentNode.dataset.m]; i.classList.toggle('bad', s === 'bad'); i.classList.toggle('ask', s === 'ask'); i.setAttribute('aria-invalid', String(s === 'bad')); });
}
// What the engine makes of one box (or of one entry picked on the timeline).
function sayHarmony(row, m, b){
  const el = $('#harmInfo'); if (!el) return;
  const list = readHarmony()[row].filter(e => e.m === +m && (b === undefined || Math.abs(e.b - b) < 1e-6));
  el.innerHTML = list.length ? `<b>${barWords(+m)}, ${row}.</b> ` + list.map(e => `<span class="${e.ok ? e.spell ? 'ask' : '' : 'bad'}">${esc(e.ok ? e.say : e.msg)}</span>`).join(' ') : '';
}
function wireHarmony(){
  const el = $('#harm'); let prev = null;
  const at = i => [i.dataset.row, +i.closest('.bar').dataset.m];
  el.addEventListener('focusin', e => { const i = e.target.closest('.bar input'); if (!i) return; prev = snapshot(); sayHarmony(...at(i)); scrollTo(clamp(timeAt((at(i)[1] - 1) * S.grid.bpb), 0, dur())); });
  el.addEventListener('input', e => {
    const i = e.target.closest('.bar input'); if (!i || locked) return;
    const [row, m] = at(i); hSel = null; setHarmony(h => { h[row][m] = i.value; });
    renderTimeline(); markBars(); sayHarmony(row, m);
  });
  el.addEventListener('change', e => {
    if (locked) return;
    if (e.target.id === 'hKey'){ edit(() => setHarmony(h => { h.key = TONICS[+e.target.value]; })); return; }
    if (e.target.closest('.bar input') && prev && prev !== snapshot()){ commit(prev); prev = snapshot(); renderAll(); }
  });
  el.addEventListener('keydown', e => {
    const i = e.target.closest('.bar input'); if (!i || e.key !== 'Enter') return;
    e.preventDefault();
    const [row, m] = at(i);
    if (e.ctrlKey || e.metaKey) return playBar(m);
    const next = el.querySelector(`.bar[data-m="${m + (e.shiftKey ? -1 : 1)}"] input[data-row="${row}"]`); if (next){ next.focus(); next.select(); }
  });
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-h]'); if (!b) return;
    if (b.dataset.h === 'tap') startTapping();
    if (b.dataset.h === 'steady'){ edit(() => { S.grid.on = true; }); renderInfo(); $('#piece').open = true; $('#gBpm').focus(); }
    if (b.dataset.h === 'play') playBar(+b.closest('.bar').dataset.m);
  });
  $('#tapHit').onclick = tapNow; $('#tapDone').onclick = () => stopTapping(true); $('#tapCancel').onclick = () => stopTapping(false);
}
function playBar(m){ if (P.playing()) return P.pause(); P.seek(Math.max(0, timeAt((m - 1) * (S.grid.bpb || 4)))); P.play(); }
// The measure being played, marked in the panel.
function followBars(t){
  const m = S.grid.on ? Math.floor(beatAt(t) / (S.grid.bpb || 4) + 1e-6) + 1 : -1; if (m === barNow) return; barNow = m;
  document.querySelectorAll('#harmBody .bar.now').forEach(x => x.classList.remove('now'));
  const el = document.querySelector(`#harmBody .bar[data-m="${m}"]`); if (el) el.classList.add('now');
}

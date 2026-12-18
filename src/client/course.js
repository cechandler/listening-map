/* ===== Listening Map connection =====
   Maps save to the signed-in account as they change (LM_API, src/app/listening.ts). The address says what is open:
   #/ the start screen, #/m/<map> one of my maps, #/a/<assignment> my map for an assignment, #/v/<map> a map shared
   with the class, #/class/<assignment> the list of classmates' maps, #/g/<map> a student's work to grade, and
   #/ex/<example>. Only functions and constants live at the top level here: app.js runs last and calls initCourse. */
const C = {home: null, view: null, doc: null, pins: [], pinSel: null, n: 0};
const api = (fn, ...args) => window.LM_API(fn, args);
const day = t => t ? new Date(t).toLocaleString([], {month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'}) : '';
const route = () => decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/');
function goRoute(r){ if (location.hash === '#/' + r) openRoute(); else location.hash = '#/' + r; }
const says = e => esc((e && e.message) || 'Something went wrong. Try again.');

function initCourse(){
  const base = location.pathname.replace(/\/console$/, '');
  $('#consoleLink').hidden = CFG.ROLE !== 'teacher';
  $('#consoleLink').href = base + '/console';
  $('#backLink').href = base + '#/';
  $('#backLink').textContent = 'Start';
  if (location.pathname.endsWith('/console')) return initConsole(base);
  addEventListener('hashchange', openRoute);
  setInterval(tick, 1200); setInterval(markNow, 300);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  addEventListener('beforeunload', e => { if (dirty()) { saveNow(); e.preventDefault(); } });
  $('#bHand').onclick = handIn;
  $('#bPublish').onclick = () => publish(true);
  $('#start').addEventListener('click', startClick);
  $('#start').addEventListener('submit', e => { e.preventDefault(); const f = e.target.querySelector('input[type=text]'); if (startFromLink(f.value)) toast('Loading the recording…'); });
  $('#asgCard').addEventListener('click', asgClick);
  $('#pins').addEventListener('click', pinsClick);
  const fb = on => { $('#fbPop').hidden = !on; if (on) $('#fbText').focus(); };
  $('#bFeedback').onclick = () => fb(true); $('#fbCancel').onclick = () => fb(false);
  $('#fbPop').onsubmit = async e => {
    e.preventDefault(); const t = $('#fbText').value.trim(); if (!t) return toast('Write a message first.');
    $('#fbGo').disabled = true;
    try { await api('sendFeedback', '', 0, {kind: 'other', text: $('#fbKind').value + ': ' + t, page: 'Listening Map' + (S ? ': ' + S.meta.title : '')}); $('#fbText').value = ''; fb(false); toast('Sent to your instructor. Thank you.'); }
    catch(err){ toast(err.message); }
    $('#fbGo').disabled = false;
  };
  openRoute();
}

/* ---------- what is open ---------- */
async function openRoute(){
  const n = ++C.n, [k, id] = route();
  if (S) P.pause();
  try { await saveNow(); } catch(e){}
  if (n !== C.n) return;
  P.none(); hideBanner(); pendingAudio = null; C.view = null; C.doc = null; C.pins = []; C.pinSel = null; setReadonly(false);
  $('#asgCard').hidden = true; $('#pins').hidden = true; saveState('');
  if (k === 'setup') { location.replace(location.pathname + '/console#/setup/' + encodeURIComponent(id)); return; }
  if (k === 'pending') { showEditor(false); $('#start').textContent = "Your instructor hasn't set up this activity yet."; return; }
  if (k === 'ex' && EXAMPLES[id]){ showEditor(true); openExample(id); headButtons(); return; }
  try {
    if (k === 'm' || k === 'a' || k === 'v' || k === 'g'){
      const v = await api('listenOpen', {[{m: 'map', a: 'asg', v: 'view', g: 'grade'}[k]]: id});
      if (n === C.n) openView(v, true);
    } else if (k === 'class'){
      const v = await api('listenClass', id);
      if (n === C.n) classList(v);
    } else {
      C.home = await api('listenHome');
      if (n === C.n) startScreen();
    }
  } catch(e){ if (n === C.n){ showEditor(false); $('#start').innerHTML = `<p class="lede problem">${says(e)}</p><p class="lede"><a href="#/">Back to Maps</a></p>`; headButtons(); } }
}
function setReadonly(on){ readonly = on; setLocked(); }
function showEditor(on){ document.body.classList.toggle('home', !on); $('#start').hidden = on; if (on && S){ fit(); renderTimeline(); } }
// v is what listenOpen sent. fresh: the map itself is (re)opened; otherwise only the cards and comments change.
function openView(v, fresh){
  C.view = v; C.pins = v.comments || [];
  if (fresh){
    const data = v.map && v.map.data;
    setReadonly(v.mode !== 'edit' || !!(v.asg && v.linked === undefined && v.asg.window === 'closed'));
    if (data){ showEditor(true); if (!openAnalysis(data, '')) return; showEditor(true); }
    if (v.mode === 'edit') C.doc = {id: v.map ? v.map.id : '', rev: v.map ? v.map.rev : 0, asg: v.asg ? v.asg.id : '', saved: data ? snapshot() : null, own: !!data};
    if (!data){
      S = null; showEditor(false);
      if (readonly) { $('#start').textContent = 'This assignment is closed.'; asgCard(); headButtons(); return; }
      $('#start').innerHTML = sourceCard('Choose the recording');
      if (v.asg && v.asg.link){ C.auto = true; $('#start').innerHTML = '<p class="lede">Loading the recording…</p>' + sourceCard('Or choose a recording yourself'); if (!startFromLink(v.asg.link)) C.auto = false; }
    } else if (v.mode === 'edit') saveState('Saved');
  }
  asgCard(); renderPins(); headButtons(); if (S) renderTimeline();
}
function headButtons(){
  const v = C.view, a = v && v.asg, staff = a && v.linked !== undefined, edit = v && v.mode === 'edit' && S;
  $('#bHand').hidden = !(edit && a && !staff && a.window === 'open');
  $('#bHand').textContent = edit && v.map && v.map.handed ? 'Hand in again' : 'Hand in';
  $('#bPublish').hidden = !(edit && staff && a.classMap === 'published');
  $('#bPublish').textContent = edit && v.map && v.map.published ? 'Publish changes' : 'Publish to the class';
  const back = $('#backLink'), base = location.pathname.replace(/\/listen\/?$/, '');
  back.href = v && v.mode === 'grade' ? base + '/console#/grading' : '#/';
  back.textContent = v && v.mode === 'grade' ? 'Grading' : 'Start';
}

/* ---------- the start screen ---------- */
const sourceCard = title => `<section class="card"><h2>${title}</h2><p class="note">A map is timed to one recording. Audio files stay on your computer: you choose the file again when you come back.</p>
  <div class="srcrow"><label class="btn pri" for="fAudio">Open an audio file</label></div>
  <form class="srcrow"><input type="text" aria-label="Web link to the recording" placeholder="Or paste a YouTube, Spotify, SoundCloud, or audio file link"><button class="btn" type="submit">Use this link</button></form>
  <p class="note">If Spotify plays only a short preview, sign in to Spotify in this browser first.</p></section>`;
const asgState = a => a.graded ? (a.grading === 'complete' ? (a.score ? 'Complete' : 'Incomplete') : a.score + ' of ' + a.max) : a.handed ? 'Handed in' : a.window === 'closed' ? 'Closed' : a.started ? 'Started' : a.closesAt ? 'Due ' + day(a.closesAt) : 'Not started';
function startScreen(){
  const h = C.home; S = null; showEditor(false);
  C.doc = {id: '', rev: 0, asg: '', saved: null, own: false};
  const staff = h.role === 'teacher';
  $('#start').innerHTML = `<p class="lede">${esc(CFG.WELCOME || 'Map what you hear. Mark sections, phrases, cadences and instruments on the timeline.')}</p>
    <div class="stack">${sourceCard('Start a map')}
      <section class="card"><h2>Examples</h2><ul class="mlist">${exItems.map(([id, e]) => `<li><a href="#/ex/${id}">${esc(e.name)}</a></li>`).join('')}</ul></section></div>
    <div class="stack">${h.assignments.length ? `<section class="card"><h2>Assignments</h2><ul class="mlist">${h.assignments.map(a => `<li><a href="#/a/${esc(a.id)}">${esc(a.title)}</a><span class="note">${staff ? 'In this course' : esc(asgState(a))}</span></li>`).join('')}</ul></section>` : ''}
      <section class="card"><h2>My maps</h2>${h.maps.length ? `<ul class="mlist">${h.maps.map(m => `<li><a href="#/m/${esc(m.id)}">${esc(m.title)}</a><span class="note">${esc(day(m.updated))}</span><button class="btn sm" type="button" data-del="${esc(m.id)}" data-t="${esc(m.title)}">Delete</button></li>`).join('')}</ul>` : '<p class="note">Maps you start on your own are kept here. They save as you work.</p>'}
        <div class="srcrow"><label class="btn sm" for="fOpen">Import a map file</label></div></section></div>`;
  headButtons();
}
function startClick(e){
  const b = e.target.closest('[data-del]'); if (!b) return;
  if (!confirm('Delete "' + b.dataset.t + '"? This can\'t be undone.')) return;
  api('listenDelete', b.dataset.del).then(h => { C.home = h; startScreen(); }).catch(e => toast(e.message));
}
function classList(v){
  S = null; showEditor(false); headButtons();
  $('#start').innerHTML = `<p class="lede"><b>${esc(v.asg.title)}</b>: your classmates' maps. Open one, listen, and pin comments to moments in the recording. Others' comments on a map appear after you post your own.</p>
    <section class="card">${v.namesProblem ? `<p class="note">${esc(v.namesProblem)}</p>` : ''}${v.maps.length ? `<ul class="mlist">${v.maps.map(m => `<li><a href="#/v/${esc(m.id)}">${esc(m.mine ? 'My map' : m.name)}</a><span class="note">${esc(m.title)} · ${m.comments} comment${m.comments === 1 ? '' : 's'}${m.commented && !m.mine ? ', including yours' : ''}</span></li>`).join('')}</ul>` : '<p class="note">No one has handed in a map yet.</p>'}</section>`;
}

/* ---------- saving ---------- */
// A map is replaced only in an assignment, where there is one per student; anywhere else a new recording starts a new map.
function courseReplace(){
  const d = C.doc;
  if (readonly) return false;
  if (d && (d.busy || dirty() || d.stale)) {
    saveNow();
    toast('Wait for your changes to save or export this map before starting another.');
    return false;
  }
  if (!d || !d.asg || !S || !d.id || isExample()) return true;
  return confirm('Start over for this assignment? The map you have now will be replaced.');
}
// The page opened something that isn't saved yet: a new or imported map (own), or an example (never saved).
function courseOpened(x, own){
  if (!own){ C.doc = null; saveState(''); return; }
  const d = C.doc, keep = d && d.asg;

  C.doc = {id: keep ? d.id : '', rev: keep ? d.rev : 0, asg: keep ? d.asg : '', saved: C.auto ? snapshot() : '', own: true};
  C.auto = false; showEditor(true); asgCard(); headButtons(); renderPins(); tl.scrollLeft = 0;
}
function saveState(t, bad){ const el = $('#saveState'); el.textContent = t; el.classList.toggle('bad', !!bad); }
const dirty = () => !!(C.doc && C.doc.own && !C.doc.stale && S && !isExample() && snapshot() !== C.doc.saved);
let lastSeen = '';
// Saves once the map has stood still for a moment.
function tick(){
  if (!dirty()) return;
  const now = snapshot();
  if (now === lastSeen) saveNow(); else lastSeen = now;
}
function saveNow(){ return dirty() ? saveDoc(C.doc) : C.doc && C.doc.busy || Promise.resolve(); }
function saveDoc(d){
  if (!d.own || d.stale || !S || isExample() || readonly) return Promise.resolve();
  if (d.busy) return d.busy.then(() => d === C.doc && dirty() ? saveDoc(d) : null);
  const now = snapshot(); if (now === d.saved) return Promise.resolve();
  saveState('Saving…');
  d.busy = api('listenSave', {id: d.id, asg: d.asg, rev: d.rev, data: now}).then(r => {
    d.busy = null;
    if (r.stale){
      d.stale = true;
      if (d === C.doc){ saveState('Not saved', true); showBanner('This map was changed in another tab or on another device, so changes here aren\'t being saved. Export this copy if you need it, then <button class="btn sm" type="button" id="stReload">open the saved one</button>'); $('#stReload').onclick = openRoute; }
      return;
    }
    const born = !d.id;
    d.id = r.id; d.rev = r.rev; d.saved = now; d.fails = 0;
    if (d !== C.doc) return;
    saveState('Saved');
    if (born && !d.asg) history.replaceState(null, '', '#/m/' + d.id);
    if (C.view && C.view.mode === 'edit' && C.view.asg){ C.view.map = {...(C.view.map || {}), id: d.id, changed: !!(C.view.map && C.view.map.handed)}; asgCard(); }
  }).catch(e => { d.busy = null; d.fails = (d.fails || 0) + 1; if (d === C.doc) saveState('Not saved: ' + e.message, true); });
  return d.busy;
}
async function handIn(){
  const b = $('#bHand'); b.disabled = true;
  try {
    await saveNow(); if (dirty()) await saveNow();
    if (!C.doc.id) C.doc.saved = '', await saveNow();
    if (dirty() || C.doc.stale || !C.doc.id) throw new Error('Your map isn\'t saved yet, so it wasn\'t handed in. Try again.');
    openView(await api('listenHandIn', C.doc.id), false); toast('Handed in.');
  } catch(e){ toast(e.message); }
  b.disabled = false;
}
async function publish(on){
  try {
    if (!C.doc.id) C.doc.saved = '';
    await saveNow(); if (dirty() || C.doc.stale) throw new Error('This map isn\'t saved yet. Try again.');
    openView(await api('listenPublish', C.doc.id, on), false); toast(on ? 'Published. Students can open it and comment.' : 'Taken down.');
  } catch(e){ toast(e.message); }
}

/* ---------- the assignment card ---------- */
const gradeWords = (g, a) => a.grading === 'complete' ? (g.score ? 'Complete' : 'Incomplete') : g.score + ' of ' + g.max + ' points';
function gradeBox(v){
  const g = v.grade; if (!g) return '';
  return `<div class="gradebox"><b>${esc(gradeWords(g, v.asg))}</b>${g.note ? `<p>${esc(g.note)}</p>` : ''}${C.pins.some(p => p.kind === 'grade') ? '<span class="note">Your instructor pinned comments to moments in the recording. They are on the timeline and listed below it.</span>' : ''}${g.again ? '<span class="note">You handed in a newer copy after this grade.</span>' : ''}</div>`;
}
function asgCard(){
  const v = C.view, el = $('#asgCard'); if (!v || !v.asg){ el.hidden = true; return; }
  const a = v.asg, m = v.map, staff = v.linked !== undefined;
  el.hidden = false;
  if (v.mode === 'grade') return gradeCard(el);
  const due = a.closesAt ? (a.window === 'closed' ? 'Closed ' : 'Due ') + day(a.closesAt) : '';
  const worth = a.grading === 'complete' ? 'Complete or incomplete' : a.points + ' points';
  let h = `<div><div class="eyebrow">Listening assignment${due ? ' · ' + esc(due) : ''} · ${esc(worth)}</div><h2>${esc(a.title)}</h2></div>${a.intro ? `<p>${esc(a.intro)}</p>` : ''}${gradeBox(v)}<div class="asgrow">`;
  if (v.mode === 'class') h += `<span class="note">${m.published ? 'Your instructor\'s map' : m.own ? 'The copy you handed in' : esc(m.name) + '\'s map'}. Pin comments to moments in the recording.</span>${a.classMap === 'each' ? `<a class="btn sm" href="#/class/${esc(a.id)}">All classmates' maps</a>` : ''}`;
  else if (staff){
    h += a.classMap === 'published' ? `<span class="note">${m && m.published ? 'Published to the class.' : 'Make the class map here, then publish it. Students then open it and comment.'}</span>${m && m.published ? `<a class="btn sm" href="#/v/${esc(m.id)}">See the class comments</a> <button class="btn sm" type="button" data-a="down">Take it down</button>` : ''}`
      : `<span class="note">This is your own practice copy of the assignment. Students each make their own map.</span>${a.classMap === 'each' ? `<a class="btn sm" href="#/class/${esc(a.id)}">Students' maps</a>` : ''}`;
  } else {
    h += `<span class="note">${m && m.handed ? 'Handed in ' + esc(day(m.handed)) + (m.changed && a.window === 'open' ? '. You have changed it since: hand it in again to send the new copy.' : '.') : a.window === 'open' ? 'Your map saves as you work. Choose Hand in when it is ready.' : 'This assignment is closed.'}</span>`;
    if (a.classMap === 'each') h += m && m.handed ? `<a class="btn sm" href="#/class/${esc(a.id)}">Classmates' maps</a>` : '<span class="note">After you hand in, you can open and comment on your classmates\' maps.</span>';
  }
  el.innerHTML = h + '</div>';
}
function asgClick(e){
  const b = e.target.closest('[data-a]'); if (!b) return;
  if (b.dataset.a === 'down') publish(false);
  if (b.dataset.a === 'grade') sendGrade();
}

/* ---------- grading ---------- */
function gradeCard(el){
  const v = C.view, a = v.asg, g = v.grade;
  el.innerHTML = `<div><div class="eyebrow">Grading · ${esc(a.title)}</div><h2>${esc(v.map.name)}</h2></div>
    <span class="note">Handed in ${esc(day(v.map.handed))}${v.map.times > 1 && !v.onlyComments ? ' (copy ' + v.map.times + ')' : ''}${v.onlyComments ? '. The work here is this student\'s comments on your published map' : ''}${v.peerComments != null ? '. ' + v.peerComments + ' comment' + (v.peerComments === 1 ? '' : 's') + ' on classmates\' maps' : ''}.${g && g.again ? ' Handed in again since you graded it.' : ''}</span>
    <div class="gform">${a.grading === 'complete' ? `<div class="checks" role="group" aria-label="Grade"><label class="toggle"><input type="radio" name="gv" value="complete"${g && g.score ? ' checked' : ''}> Complete</label><label class="toggle"><input type="radio" name="gv" value="incomplete"${g && !g.score ? ' checked' : ''}> Incomplete</label></div>`
      : `<label class="pts">Points <input type="number" id="gPts" min="0" max="${a.points}" step="any" value="${g ? g.score : ''}"> of ${a.points}</label>`}
      <label class="field"><span>Overall comment (the student sees this with the grade)</span><textarea id="gNote">${esc(g ? g.note : '')}</textarea></label>
      <div class="asgrow"><button class="btn pri" type="button" data-a="grade">${g ? 'Save and send again' : 'Save and send'}</button>${v.next ? `<a class="btn" href="#/g/${esc(v.next.id)}">Next: ${esc(v.next.name)}</a>` : ''}<span class="note" id="gMsg" role="status">${v.linked ? '' : 'This assignment isn\'t linked to a Nexus activity yet, so the grade stays in Listening Map until it is.'}</span></div></div>`;
}
async function sendGrade(){
  const a = C.view.asg, r = document.querySelector('[name=gv]:checked'), given = a.grading === 'complete' ? (r ? r.value : '') : $('#gPts').value, msg = $('#gMsg');
  msg.textContent = 'Sending…';
  try {
    const v = await api('listenGrade', C.view.map.id, given, $('#gNote').value);
    openView(v, false);
    $('#gMsg').textContent = v.sent === 'sent' ? 'Saved, and sent to Nexus.' : v.sent === 'waiting' ? 'Saved. Nexus didn\'t answer, so Listening Map will keep trying to send it.' : 'Saved. ' + (v.linked ? 'Not sent to Nexus: ' + v.sent : 'It stays in Listening Map until the assignment is linked to a Nexus activity.');
  } catch(e){ msg.innerHTML = `<span class="problem">${says(e)}</span>`; }
}

/* ---------- comments pinned to moments ---------- */
const canPin = () => { const v = C.view; return !!v && (v.mode === 'grade' || v.mode === 'class' && v.canComment); };
const hasPins = () => !!C.view && (C.view.mode !== 'edit' || C.pins.length > 0);
function pinsLane(W){
  if (!hasPins()) return '';
  return `<div class="row r-pin"><div class="lab"><span class="lname">Comments</span></div><div class="trk" data-k="pintrk" style="width:${W}px">` +
    C.pins.map(p => `<button type="button" class="pin ${p.kind}${C.pinSel === p.id ? ' sel' : ''}" data-k="pin" data-id="${esc(p.id)}" style="left:${p.t * pps}px" aria-label="${esc(p.name + ' at ' + fmt(p.t))}" title="${esc(p.name + ' at ' + fmt(p.t) + ': ' + p.body.slice(0, 120))}"></button>`).join('') + '</div></div>';
}
function pickPin(id){
  const p = C.pins.find(x => x.id === id); if (!p) return;
  C.pinSel = id; P.seek(p.t); renderTimeline(); scrollTo(p.t);
  document.querySelectorAll('.pinlist li').forEach(li => li.classList.toggle('sel', li.dataset.id === id));
  const li = document.querySelector('.pinlist li.sel'); if (li) li.scrollIntoView({block: 'nearest'});
}
function renderPins(){
  const v = C.view, el = $('#pins'); if (!hasPins()){ el.hidden = true; return; }
  const was = $('#pinText') ? $('#pinText').value : '';
  el.hidden = false;
  const mine = p => v.mode === 'grade' ? p.kind === 'grade' : p.mine;
  const staff = CFG.ROLE === 'teacher';
  el.innerHTML = `<div><h2>${v.mode === 'grade' ? 'Comments for this student' : 'Comments'}</h2></div>` +
    (canPin() && !presenting ? `<form class="pinform" id="pinForm"><label class="field"><span>Comment at <b id="pinAt">${fmt(P.t())}</b>${v.mode === 'grade' ? ' (sent with the grade)' : ''}</span><textarea id="pinText" maxlength="2000" placeholder="What happens at this moment?">${esc(was)}</textarea></label><div class="actions"><button class="btn pri" type="submit">Pin comment</button><button class="btn" type="button" data-p="here">Move to the playhead</button></div></form>` : '') +
    (v.hidden ? `<p class="note">${v.hidden} comment${v.hidden === 1 ? '' : 's'} from others. Post one of your own to see ${v.hidden === 1 ? 'it' : 'them'}.</p>` : '') +
    (C.pins.length ? `<ol class="pinlist">${C.pins.map(p => `<li data-id="${esc(p.id)}" data-t="${p.t}"${C.pinSel === p.id ? ' class="sel"' : ''}><div class="pinhead"><button class="pintime" type="button" data-p="go">${fmt(p.t)}</button><b>${esc(p.name)}</b>${p.kind === 'grade' ? '<span class="tagf">Instructor feedback</span>' : ''}${canPin() && mine(p) || staff && p.kind === 'class' ? '<button class="linkbtn" type="button" data-p="del">Delete</button>' : ''}</div><div class="pinbody">${esc(p.body)}</div></li>`).join('')}</ol>` : v.hidden ? '' : '<p class="note">No comments yet.</p>');
  const f = $('#pinForm'); if (!f) return;
  C.pinT = was ? C.pinT : null;
  // The comment keeps the moment at which typing began, so the recording can go on.
  $('#pinText').addEventListener('input', e => { if (C.pinT == null && e.target.value) C.pinT = P.t(); if (!e.target.value) C.pinT = null; });
  f.onsubmit = async e => {
    e.preventDefault();
    const body = $('#pinText').value.trim(); if (!body){ toast('Write the comment first.'); return; }
    const b = f.querySelector('[type=submit]'); b.disabled = true;
    try {
      const keep = v.mode === 'grade' && gradeDraft();
      const r = await api(v.mode === 'grade' ? 'listenGradeComment' : 'listenComment', v.map.id, C.pinT == null ? P.t() : C.pinT, body);
      $('#pinText').value = ''; C.pinT = null; openView(r, false); if (keep) gradeDraft(keep);
    } catch(e){ b.disabled = false; toast(e.message); }
  };
}
// The points and note typed so far, kept while the card is drawn again.
function gradeDraft(d){
  const p = $('#gPts'), n = $('#gNote'), r = document.querySelector('[name=gv]:checked');
  if (!d) return {p: p && p.value, n: n && n.value, r: r && r.value};
  if (p && d.p != null) p.value = d.p; if (n && d.n != null) n.value = d.n;
  if (d.r){ const x = document.querySelector(`[name=gv][value=${d.r}]`); if (x) x.checked = true; }
}
async function pinsClick(e){
  const b = e.target.closest('[data-p]'); if (!b) return;
  if (b.dataset.p === 'here'){ C.pinT = $('#pinText').value ? P.t() : null; return markNow(); }
  const id = b.closest('li').dataset.id;
  if (b.dataset.p === 'go') return pickPin(id);
  if (!confirm('Delete this comment?')) return;
  try {
    const keep = C.view.mode === 'grade' && gradeDraft(), r = await api('listenUncomment', id), k = C.view.mode === 'grade' ? 'grade' : C.view.mode === 'class' ? 'view' : '';
    if (r === true || k !== 'view') openView(await api('listenOpen', k ? {[k]: C.view.map.id} : {asg: C.view.asg.id}), false); else openView(r, false);
    if (keep) gradeDraft(keep);
  } catch(err){ toast(err.message); }
}
// The comment form shows the moment it will pin to, and the list marks comments the playhead is passing.
function markNow(){
  if (!S || $('#pins').hidden) return;
  const at = $('#pinAt'), t = P.t(); if (at) at.textContent = fmt(C.pinT == null ? t : C.pinT);
  document.querySelectorAll('.pinlist li').forEach(li => li.classList.toggle('now', t >= +li.dataset.t && t < +li.dataset.t + 5));
}

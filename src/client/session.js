// Keep the launch credential out of URLs, links and referrers after the redirect.
(async () => {
  const course = location.pathname.split('/')[2], key = 'listeningmap.session.' + course;
  const params = new URLSearchParams(location.hash.slice(1));
  let sid = params.get('lm');
  if (sid) {
    history.replaceState(null, '', location.pathname + '#/' + (params.get('r') || '').replace(/^\//,''));
    try { sessionStorage.setItem(key,sid); } catch {}
  } else {
    try { sid = sessionStorage.getItem(key); } catch {}
  }
  window.LM_API = async (fn,args) => {
    const r = await fetch('/api/'+fn,{method:'POST',headers:{'Content-Type':'application/json',
      'X-LM-Session':sid || '', 'X-LM-Course':course},body:JSON.stringify(args)});
    const result = await r.json();
    if (!result.ok) throw new Error(result.error);
    return result.v;
  };
  const start = document.getElementById('start');
  start.hidden = false;
  start.textContent = 'Opening Listening Map…';
  try {
    const {role,settings:s,title} = await LM_API('bootstrap',[]);
    window.CONFIG = {ROLE:role, COURSE:title, THEME:s.theme, THEMES:s.themes, VOCAB:s.vocab,
      MARKER_CHIPS:s.markerChips, LEVEL_NAMES:s.levelNames, EXAMPLE:s.example, WELCOME:s.welcome};
    const script = document.createElement('script');
    script.src = '/static/@@HASH@@/app.js';
    document.body.append(script);
  } catch(e) { start.textContent = e.message; }
})();

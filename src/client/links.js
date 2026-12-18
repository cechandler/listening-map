/* ===== Recordings from the web =====
   A map keeps only the link. YouTube plays through its iframe API (app.js, useYouTube); Spotify and SoundCloud through
   theirs, behind one small interface P.remote: t, playing, play, pause, seek, vol, destroy. A direct link to an audio
   file plays in the page's own player. Only functions and constants live at the top level here: app.js runs last. */
const LINK_TYPES = ['youtube', 'spotify', 'soundcloud', 'link'];
// What a pasted link is, or null if nothing here can play it.
function readLink(u){
  u = String(u || '').trim();
  const yt = /^https?:/i.test(u) && !/youtu\.?be/i.test(u) ? null : ytId(u);
  if (yt) return {type: 'youtube', youtubeId: yt};
  let url; try { url = new URL(u); } catch(e){ return null; }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'open.spotify.com'){
    const m = url.pathname.match(/^\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|episode)\/([A-Za-z0-9]{10,30})/);
    return m ? {type: 'spotify', uri: 'spotify:' + m[1] + ':' + m[2]} : null;
  }
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com') return /^\/[^/]+\/[^/]+/.test(url.pathname) ? {type: 'soundcloud', url: 'https:\/\/soundcloud.com' + url.pathname} : null;
  return /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|mp4)$/i.test(url.pathname) ? {type: 'link', url: url.href} : null;
}
const LINK_HELP = 'Use a link to one YouTube video, Spotify track or episode, SoundCloud track, or audio file (https, ending in .mp3 or similar).';
const LINK_NAMES = {youtube: 'YouTube', spotify: 'Spotify', soundcloud: 'SoundCloud', link: 'Audio link'};
function sourceWords(s){
  if (s.type === 'youtube') return 'YouTube ' + s.youtubeId;
  return (LINK_NAMES[s.type] ? LINK_NAMES[s.type] + ': ' : '') + (s.name || '');
}
// Starts a new map on a link. Returns false, with a message, if the link can't be used.
function startFromLink(u){
  const src = readLink(u);
  if (!src){ toast(LINK_HELP); return false; }
  pendingAudio = null; hideBanner();
  loadLink(src, (d, title) => startNew({...src, name: title || (src.youtubeId ? 'YouTube ' + src.youtubeId : decodeURIComponent(src.url.split('/').pop())), duration: d || 1}));
  return true;
}
// Loads the recording of the map that is open.
function reloadSource(){
  const s = S.source;
  if (LINK_TYPES.includes(s.type)) return loadLink(s);
  if (s.type === 'demo') return loadDemoAudio();
  pendingAudio = s.name; P.none(); peaks = null; waveMsg = 'Audio not loaded'; renderTimeline();
  showBanner(`<span>This map was made with <b>${esc(s.name)}</b>. Load that file to hear it.</span> <label class="btn sm" for="fAudio">Choose audio file</label>`);
}
function loadLink(src, onReady){
  if (src.type === 'youtube') return useYouTube(src.youtubeId, onReady);
  P.none(); peaks = null;
  if (src.type === 'link') return useAudioLink(src, onReady);
  waveMsg = 'No waveform for ' + LINK_NAMES[src.type] + ' sources'; if (S) renderTimeline();
  (src.type === 'spotify' ? useSpotify : useSoundCloud)(src, onReady).catch(() => showBanner(LINK_NAMES[src.type] + ' could not load here. Check your connection, or use an audio file or another link.'));
}
function useAudioLink(src, onReady){
  P.useAudio(src.url); waveMsg = 'Loading the recording…'; if (S) renderTimeline();
  const a = P.audio;
  a.onloadedmetadata = () => { a.onloadedmetadata = null; waveMsg = 'No waveform for this link'; if (onReady) onReady(a.duration, ''); else if (S) renderTimeline(); };
  a.onerror = () => { if (a.getAttribute('src') === src.url) showBanner('That recording could not be played. The link may have moved, or its site may not allow it. Try another link or an audio file.'); };
  // A waveform needs the file's data, which most sites don't share with other pages. Without it, everything else works.
  fetch(src.url).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(decodePeaks).then(d => {
    if (d && a.getAttribute('src') === src.url){ peaks = d.peaks; waveMsg = ''; if (S) renderTimeline(); }
  }).catch(() => {});
}
function loadScript(src, ready){
  return new Promise((res, rej) => {
    const timer = setTimeout(() => rej(new Error('timeout')), 12000), ok = v => { clearTimeout(timer); res(v); };
    const s = document.createElement('script'); s.src = src;
    s.onerror = () => { clearTimeout(timer); rej(new Error('blocked')); };
    ready(s, ok); document.head.appendChild(s);
  });
}
let spotifyApi = null, scApi = null;
// The embed says where it is a few times a second, so the time between its reports is counted here.
function remoteClock(){
  const c = {at: 0, on: false, when: 0};
  return {
    set(t, on){ c.at = t; c.on = on; c.when = performance.now(); },
    t: () => c.on ? c.at + (performance.now() - c.when) / 1000 : c.at,
    on: () => c.on
  };
}
async function useSpotify(src, onReady){
  const box = $('#ytBox'); box.hidden = false; box.className = 'spot'; box.innerHTML = '<div id="rp"></div>';
  const api = await (spotifyApi ||= loadScript('https:\/\/open.spotify.com/embed/iframe-api/v1', (s, ok) => { window.onSpotifyIframeApiReady = ok; }).catch(e => { spotifyApi = null; throw e; }));
  api.createController($('#rp'), {uri: src.uri, width: '100%', height: 152}, ctl => {
    const clock = remoteClock(); let known = false;
    P.kind = 'remote';
    P.remote = {t: clock.t, playing: clock.on, play: () => ctl.resume ? ctl.resume() : ctl.togglePlay(), pause: () => ctl.pause(), seek: t => { ctl.seek(Math.round(t)); clock.set(t, clock.on()); }, vol(){}, destroy: () => ctl.destroy()};
    if (onReady) showBanner('Press play once in the Spotify player so its length can be read. If it plays only a short preview, sign in to Spotify in this browser.');
    ctl.addListener('playback_update', e => {
      const d = e.data || {};
      clock.set((d.position || 0) / 1000, !d.isPaused && !d.isBuffering);
      if (known || !(d.duration > 0)) return;
      known = true;
      const sec = d.duration / 1000;
      if (onReady) spotifyTitle(src.uri).then(t => { onReady(sec, t); if (sec < 31) previewNote(); });
      else if (S) fitLength(sec);
    });
  });
}
const previewNote = () => showBanner('<span>Spotify is playing only a short preview here. Sign in to Spotify in this browser and open this map again to get the whole track. The timeline then grows to fit.</span>');
function spotifyTitle(uri){
  const [, kind, id] = uri.split(':');
  return fetch('https:\/\/open.spotify.com/oembed?url=' + encodeURIComponent('https:\/\/open.spotify.com/' + kind + '/' + id)).then(r => r.json()).then(o => String(o.title || '')).catch(() => '').then(t => t || 'Spotify ' + kind);
}
// A map begun on a preview grows when the whole track is there: the last block of each section lane reaches the new end.
// A map of the whole track on a computer that gets only the preview stays as it is.
function fitLength(sec){
  const was = S.source.duration;
  if (sec < was - 2) return previewNote();
  if (sec <= was + 2 || was > 31) return;
  S.source.duration = sec;
  S.tiers.forEach(t => { if (t.length) t[t.length - 1].end = sec; });
  fit(); renderAll(); renderInfo();
}
async function useSoundCloud(src, onReady){
  const SC = await (scApi ||= loadScript('https:\/\/w.soundcloud.com/player/api.js', (s, ok) => { s.onload = () => ok(window.SC); }).catch(e => { scApi = null; throw e; }));
  const box = $('#ytBox'); box.hidden = false; box.className = 'sc';
  box.innerHTML = `<iframe id="rp" title="SoundCloud player" allow="autoplay" src="https:\/\/w.soundcloud.com/player/?url=${encodeURIComponent(src.url)}&visual=false&show_comments=false&hide_related=true"></iframe>`;
  const w = SC.Widget($('#rp')), E = SC.Widget.Events, clock = remoteClock();
  w.bind(E.READY, () => {
    P.kind = 'remote';
    P.remote = {t: clock.t, playing: clock.on, play: () => w.play(), pause: () => { w.pause(); clock.set(clock.t(), false); }, seek: t => { w.seekTo(t * 1000); clock.set(t, clock.on()); }, vol: v => w.setVolume(Math.round(v * 100)), destroy(){}};
    // A progress report can arrive after a pause, so only PLAY and PAUSE say whether it is playing.
    w.bind(E.PLAY, e => clock.set(e.currentPosition / 1000, true));
    w.bind(E.PLAY_PROGRESS, e => { if (clock.on()) clock.set(e.currentPosition / 1000, true); });
    w.bind(E.PAUSE, e => clock.set(e.currentPosition / 1000, false));
    w.bind(E.FINISH, () => clock.set(clock.t(), false));
    if (onReady) w.getDuration(ms => w.getCurrentSound(x => onReady(ms / 1000, x && x.title)));
  });
  w.bind(E.ERROR, () => showBanner('That SoundCloud track could not be played here. It may be private, or its owner may not allow players on other sites.'));
}

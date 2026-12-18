// Pitch spelling, chord and melody parsing for the beat grid.
export const Theory = (() => {
  const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
  const NAT = [0, 2, 4, 5, 7, 9, 11];
  const ACC_SYM = { "-2": "𝄫", "-1": "♭", "0": "", "1": "♯", "2": "𝄪" };
  const mod = (n, m) => ((n % m) + m) % m;
  const L = n => mod(n.s, 7);
  const natMidi = s => (Math.floor(s / 7) + 1) * 12 + NAT[mod(s, 7)];
  const midi = n => natMidi(n.s) + n.a;
  const pc = n => mod(midi(n), 12);
  const at = (s, m) => ({ s, a: m - natMidi(s) });
  const pn = p => (p && p.L !== null && p.L !== undefined) ? LETTERS[p.L] + ACC_SYM[p.a] : "?";
  const spellP = ps => ps.map(pn).join(" ");
  const ppc = p => mod(NAT[p.L] + p.a, 12);
  const CHORDS = {
    triads: {
      M: { label: "major", btn: "Major", iv: [[2, 4], [4, 7]] },
      m: { label: "minor", btn: "Minor", iv: [[2, 3], [4, 7]] },
      d: { label: "diminished", btn: "Diminished", iv: [[2, 3], [4, 6]] },
      A: { label: "augmented", btn: "Augmented", iv: [[2, 4], [4, 8]] }
    },
    sevenths: {
      MM7: { label: "major seventh (MM7)", btn: "MM7", iv: [[2, 4], [4, 7], [6, 11]] },
      Mm7: { label: "dominant seventh (Mm7)", btn: "Mm7", iv: [[2, 4], [4, 7], [6, 10]] },
      mm7: { label: "minor seventh (mm7)", btn: "mm7", iv: [[2, 3], [4, 7], [6, 10]] },
      hd7: { label: "half-diminished seventh (ø7)", btn: "ø7", iv: [[2, 3], [4, 6], [6, 10]] },
      fd7: { label: "fully diminished seventh (o7)", btn: "o7", iv: [[2, 3], [4, 6], [6, 9]] },
      mM7: { label: "minor-major seventh (mM7)", btn: "mM7", iv: [[2, 3], [4, 7], [6, 11]] },
      AM7: { label: "augmented major seventh (AM7)", btn: "AM7", iv: [[2, 4], [4, 8], [6, 11]] }
    }
  };
  const MEMBERS = ["root", "third", "fifth", "seventh"];
  const buildChord = (root, iv) => [root, ...iv.map(([st, se]) => at(root.s + st, midi(root) + se))];
  function chordQualityOfPicks(topic, picks) {
    const r = picks[0];
    for (let i = 1; i < picks.length; i++) if (mod(picks[i].L - r.L, 7) !== 2 * i) return null;
    const semis = picks.slice(1).map(p => mod(ppc(p) - ppc(r), 12));
    return Object.keys(CHORDS[topic]).find(k => CHORDS[topic][k].iv.every(([, se], i) => mod(se, 12) === semis[i])) || null;
  }
  const SYM = { M: "", m: "mi", d: "°", A: "+", MM7: "ma7", Mm7: "7", mm7: "mi7", hd7: "ø7", fd7: "°7", mM7: "mi(ma7)", AM7: "+ma7" };
  const INV_NAME = ["root position", "first inversion", "second inversion", "third inversion"];
  const chordTopic = q => CHORDS.triads[q] ? "triads" : "sevenths";
  const chordDef = q => CHORDS[chordTopic(q)][q];
  const chordSymbol = (root, q, bass) => pn(root) + SYM[q] + (bass && !(bass.L === root.L && bass.a === root.a) ? "/" + pn(bass) : "");
  const SCALES = {
    major: { label: "major", steps: [0, 2, 4, 5, 7, 9, 11], blurb: "whole and half steps W W H W W W H" },
    natural: { label: "natural minor", steps: [0, 2, 3, 5, 7, 8, 10], blurb: "the same notes as its relative major, starting on 6" },
    harmonic: { label: "harmonic minor", steps: [0, 2, 3, 5, 7, 8, 11], blurb: "natural minor with a raised 7th, which makes an augmented 2nd between 6 and 7" },
    melodic: { label: "melodic minor (ascending)", steps: [0, 2, 3, 5, 7, 9, 11], blurb: "natural minor with raised 6th and 7th going up; descending, it returns to natural minor" },
    dorian: { label: "Dorian", steps: [0, 2, 3, 5, 7, 9, 10], blurb: "natural minor with a raised 6th" },
    phrygian: { label: "Phrygian", steps: [0, 1, 3, 5, 7, 8, 10], blurb: "natural minor with a lowered 2nd" },
    lydian: { label: "Lydian", steps: [0, 2, 4, 6, 7, 9, 11], blurb: "major with a raised 4th" },
    mixolydian: { label: "Mixolydian", steps: [0, 2, 4, 5, 7, 9, 10], blurb: "major with a lowered 7th" },
    locrian: { label: "Locrian", steps: [0, 1, 3, 5, 6, 8, 10], blurb: "natural minor with lowered 2nd and 5th" }
  };
  function buildScale(t, type) {
    const st = SCALES[type].steps, out = [];
    for (let i = 0; i <= 7; i++) out.push(at(t.s + i, midi(t) + st[i % 7] + 12 * Math.floor(i / 7)));
    return out;
  }
  const KEYS = {
    major: [[0, 0, 0], [4, 0, 1], [1, 0, 2], [5, 0, 3], [2, 0, 4], [6, 0, 5], [3, 1, 6], [0, 1, 7], [3, 0, -1], [6, -1, -2], [2, -1, -3], [5, -1, -4], [1, -1, -5], [4, -1, -6], [0, -1, -7]],
    minor: [[5, 0, 0], [2, 0, 1], [6, 0, 2], [3, 1, 3], [0, 1, 4], [4, 1, 5], [1, 1, 6], [5, 1, 7], [1, 0, -1], [4, 0, -2], [0, 0, -3], [3, 0, -4], [6, -1, -5], [2, -1, -6], [5, -1, -7]]
  };
  const keyLabel = (mode, Lt, a) => { const t = pn({ L: Lt, a }); return mode === "minor" ? t.toLowerCase() : t; };
  const ACC_TOKENS = [["𝄫", -2], ["♭♭", -2], ["bb", -2], ["𝄪", 2], ["♯♯", 2], ["##", 2], ["x", 2], ["♯", 1], ["#", 1], ["♭", -1], ["b", -1], ["♮", 0], ["n", 0]];
  function parseNote(str) {
    const m = /^\s*([a-gA-G])/.exec(str); if (!m) return null;
    let rest = str.slice(m[0].length), a = 0;
    for (const [tok, val] of ACC_TOKENS) { if (rest.toLowerCase().startsWith(tok)) { a = val; rest = rest.slice(tok.length); break; } }
    return { p: { L: LETTERS.indexOf(m[1].toUpperCase()), a }, rest };
  }
  const QSYN = {
    triads: { exact: { "": "M", "M": "M", "m": "m", "-": "m", "o": "d", "°": "d", "d": "d", "+": "A", "A": "A" },
      lower: { "maj": "M", "major": "M", "mi": "m", "min": "m", "minor": "m", "dim": "d", "diminished": "d", "aug": "A", "augmented": "A" } },
    sevenths: { exact: { "MM7": "MM7", "M7": "MM7", "Δ7": "MM7", "Δ": "MM7", "∆7": "MM7", "∅7": "hd7", "∅": "hd7", "+ma7": "AM7", "Mm7": "Mm7", "7": "Mm7", "mm7": "mm7", "m7": "mm7", "-7": "mm7", "ø7": "hd7", "ø": "hd7", "m7b5": "hd7", "m7♭5": "hd7", "o7": "fd7", "°7": "fd7", "mM7": "mM7", "m(maj7)": "mM7", "AM7": "AM7", "+M7": "AM7", "+maj7": "AM7" },
      lower: { "ma7": "MM7", "mi(ma7)": "mM7", "maj7": "MM7", "major seventh": "MM7", "major 7": "MM7", "dom7": "Mm7", "dom": "Mm7", "dominant": "Mm7", "dominant seventh": "Mm7", "dominant 7": "Mm7", "min7": "mm7", "mi7": "mm7", "minor seventh": "mm7", "minor 7": "mm7", "hd7": "hd7", "half dim": "hd7", "halfdim": "hd7", "half diminished": "hd7", "half-dim": "hd7", "half-diminished": "hd7", "dim7": "fd7", "fd7": "fd7", "full dim": "fd7", "fully diminished": "fd7", "diminished seventh": "fd7", "diminished 7": "fd7", "mmaj7": "mM7", "minmaj7": "mM7", "minor major": "mM7", "augmaj7": "AM7" } }
  };
  function parseQuality(topic, s) {
    s = String(s).trim().replace(/\s+/g, " ").replace(/\.$/, "");
    const t = QSYN[topic];
    if (s in t.exact) return t.exact[s];
    return t.lower[s.toLowerCase()] || null;
  }
  function parseSymbol(str) {
    const parts = String(str).trim().split("/");
    if (parts.length > 2) return null;
    const n = parseNote(parts[0]); if (!n) return null;
    const rest = n.rest.trim(), q = parseQuality("triads", rest) || parseQuality("sevenths", rest);
    if (!q) return null;
    let bass = null;
    if (parts.length === 2) { const b = parseNote(parts[1]); if (!b || b.rest.trim()) return null; bass = b.p; }
    return { root: n.p, q, bass };
  }
  const RN = ["I", "II", "III", "IV", "V", "VI", "VII"];
  const keyName = (Lt, a, kmode) => `${pn({ L: Lt, a })} ${kmode}`;
  const hkeyName = k => keyName(k.L, k.a, k.mode);
  const hscale = k => buildScale({ s: 28 + k.L, a: k.a }, k.mode === "major" ? "major" : "natural").slice(0, 7);
  function degPick(k, d, raised) {
    const n = hscale(k)[mod(d, 7)];
    return { L: L(n), a: n.a + (raised && k.mode === "minor" && mod(d, 7) === 6 ? 1 : 0) };
  }
  const sameP = (p, q) => p && q && p.L === q.L && p.a === q.a;
  const pickOfNote = n => ({ L: L(n), a: n.a });
  const RN_RE = /^(VII|vii|VI|vi|IV|iv|V|v|III|iii|II|ii|I|i)(°|o|ø|%|\/o|\+)?(7|6\/5|65|4\/3|43|4\/2|42|2|6\/4|64|6)?$/;
  function parseRN(str) {
    const m = RN_RE.exec(String(str == null ? "" : str).trim().replace(/\s+/g, ""));
    if (!m) return null;
    const up = m[1] === m[1].toUpperCase(), deg = RN.indexOf(m[1].toUpperCase());
    const sym = m[2] === "o" ? "°" : (m[2] === "%" || m[2] === "/o") ? "ø" : (m[2] || "");
    const fig = (m[3] || "").replace("/", ""), sev = ["7", "65", "43", "42", "2"].includes(fig);
    const inv = sev ? { 7: 0, 65: 1, 43: 2, 42: 3, 2: 3 }[fig] : { "": 0, 6: 1, 64: 2 }[fig];
    if ((sym === "ø" && !sev) || (up && (sym === "°" || sym === "ø")) || (!up && sym === "+")) return null;
    return { deg, up, sym, sev, inv };
  }
  const MINOR_Q = ["m", "d", "mm7", "hd7", "fd7"];
  const TRIAD_FIG = ["", "6", "6/4"], SEV_FIG = ["7", "6/5", "4/3", "4/2"];
  function rnText(deg, q, inv) {
    const sev = !CHORDS.triads[q], base = MINOR_Q.includes(q) ? RN[deg].toLowerCase() : RN[deg];
    const sym = { d: "°", A: "+", hd7: "ø", fd7: "°", MM7: "M" }[q] || "";
    return base + sym + (sev ? SEV_FIG[inv] : TRIAD_FIG[inv]);
  }
  function chordOfRN(rn, k) {
    const p = typeof rn === "string" ? parseRN(rn) : rn;
    if (!p) return null;
    const raised = k.mode === "minor" && ((p.deg === 4 && p.up) || (p.deg === 6 && !p.up));
    const n = p.sev ? 4 : 3, pcs = [];
    for (let j = 0; j < n; j++) pcs.push(degPick(k, p.deg + 2 * j, raised));
    const q = chordQualityOfPicks(p.sev ? "sevenths" : "triads", pcs);
    if (!q) return null;
    const want = p.sev ? (p.sym === "ø" ? ["hd7"] : p.sym === "°" ? ["fd7"] : p.up ? ["Mm7", "MM7"] : ["mm7"])
      : [p.sym === "+" ? "A" : p.sym === "°" ? "d" : p.up ? "M" : "m"];
    if (!want.includes(q)) return null;
    return { rn: rnText(p.deg, q, p.inv), deg: p.deg, q, inv: p.inv, sev: p.sev, pcs, root: pcs[0], bass: pcs[p.inv], raised, key: k };
  }
  const H_TRIADS = { major: ["I", "ii", "iii", "IV", "V", "vi", "vii°"], minor: ["i", "ii°", "III", "iv", "V", "VI", "VII", "vii°"] };
  function functionOf(rn, k) {
    const c = typeof rn === "string" ? chordOfRN(rn, k) : rn;
    if (!c) return null;
    const d = c.deg, dim = c.q === "d" || c.q === "hd7" || c.q === "fd7";
    if (d === 0) return { fn: "T", strength: null };
    if (d === 1 || d === 3) return { fn: "PD", strength: "strong" };
    if (d === 4) return (c.q === "M" || c.q === "Mm7") ? { fn: "D", strength: null } : { fn: null, strength: null, why: "minor v" };
    if (d === 6 && dim) return { fn: "D", strength: null };
    return { fn: "PD", strength: "weak" };
  }
  const FN_NAME = { T: "tonic", PD: "predominant", D: "dominant" };
  const fnPhrase = f => !f || !f.fn ? "no function in the phrase model" : f.fn === "PD" ? `${f.strength} predominant` : FN_NAME[f.fn];
  const parallelOf = k => ({ L: k.L, a: k.a, mode: k.mode === "minor" ? "major" : "minor" });
  const NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII"].flatMap((r, deg) => [true, false].flatMap(up => (up ? ["", "+"] : ["", "°"]).map(sym => ({ deg, up, sym, sev: false, inv: 0 }))
    .concat((up ? [""] : ["", "ø", "°"]).map(sym => ({ deg, up, sym, sev: true, inv: 0 })))));
  function borrowedRN(p, acc, k) {
    const c = chordOfRN(p, parallelOf(k)); if (!c) return null;
    const here = degPick(k, c.deg), shift = c.root.a - here.a;
    if (shift !== acc && !(acc === 0 && k.mode === "minor" && c.deg === 6 && shift === 1)) return null;
    return { ...c, kind: "borrowed", rn: (shift < 0 ? "♭" : shift > 0 && acc ? "♯" : "") + c.rn };
  }
  function neapolitan(p, k) {
    if (p.deg !== 1 || !p.up || p.sym || p.sev) return null;
    const two = degPick(k, 1), root = { s: 28 + two.L, a: two.a - (k.mode === "minor" || mod(midi({ s: 28 + two.L, a: two.a }) - midi({ s: 28 + k.L, a: k.a }), 12) === 2 ? 1 : 0) };
    const pcs = buildChord(root, CHORDS.triads.M.iv).map(pickOfNote);
    return { rn: "♭" + rnText(1, "M", p.inv), deg: 1, q: "M", inv: p.inv, sev: false, pcs, root: pcs[0], bass: pcs[p.inv], key: k, kind: "neapolitan" };
  }
  function numeralEntry(str, k) {
    const s = String(str).trim().replace(/\s+/g, "").replace(/♯/g, "#").replace(/♭/g, "b").replace(/^N(6?)$/, "bII6");
    const bad = msg => ({ ok: false, text: String(str).trim(), msg });
    const ap = /^(.*)\/((?:[iv]+°?|[iv]+o|[IV]+))$/.exec(s), where = hkeyName(k);
    if (ap) {
      const head = parseRN(ap[1]), t = parseRN(ap[2]), tc = t && chordOfRN(t, k);
      if (!head) return bad(`"${ap[1]}" isn't a Roman numeral Listening Map can read.`);
      if (!tc || (tc.q !== "M" && tc.q !== "m")) return bad(`An applied chord points to a major or minor triad in ${where}, and ${ap[2]} isn't one.`);
      if (tc.deg === 0) return bad(`A chord applied to the tonic is an ordinary chord in ${where}: write ${ap[1]}.`);
      if (head.deg !== 4 && head.deg !== 6) return bad("An applied chord is a V or vii° (or their seventh chords) of the chord after the slash.");
      const tk = { L: tc.root.L, a: tc.root.a, mode: tc.q === "M" ? "major" : "minor" };
      let c = chordOfRN(head, tk) || chordOfRN(head, parallelOf(tk));
      if (!c || !(c.q === "M" || c.q === "Mm7" || c.q === "d" || c.q === "hd7" || c.q === "fd7")) return bad(`${ap[1]} isn't the dominant or leading-tone chord of ${pn(tc.root)}. Applied chords are V, V7, vii°, viiø7, or vii°7 of it.`);
      return { ok: true, ...c, rn: c.rn + "/" + tc.rn, kind: "applied", of: tc.rn, key: k };
    }
    const m = /^([b#]?)(.*)$/.exec(s), acc = m[1] === "b" ? -1 : m[1] === "#" ? 1 : 0, p = parseRN(m[2]);
    if (!p) return bad(`"${String(str).trim()}" isn't a Roman numeral or chord symbol Listening Map can read.`);
    const c = (acc === 0 && chordOfRN(p, k)) || borrowedRN(p, acc, k) || (acc === -1 && neapolitan(p, k));
    if (c) return { ok: true, kind: "diatonic", ...c, key: k };
    if (acc === -1 && k.mode === "minor" && chordOfRN(p, k)) return bad(`In ${where} that chord is ${chordOfRN(p, k).rn}, with no flat: the key already has that note.`);
    const here = NUMERALS.filter(x => x.deg === p.deg && x.sev === p.sev).map(x => chordOfRN({ ...x, inv: p.inv }, k)).filter(Boolean).map(x => x.rn);
    return bad(`${m[2]} isn't a chord in ${where}.` + (here.length && !acc ? ` On that scale degree, ${where} has ${here.join(" or ")}.` : ""));
  }
  const MORE_SYM = /^(?:5|6|m6|6\/9|9|m9|maj9|add9|madd9|11|m11|13|m13|sus|sus2|sus4|7sus4|7b5|7#5|7b9|7#9)$/i;
  function symbolEntry(str, k) {
    const s = String(str).trim(), bad = msg => ({ ok: false, text: s, msg });
    const c = parseSymbol(s);
    if (!c) {
      const n = parseNote(s), rest = n ? n.rest.trim().replace(/♭/g, "b").replace(/♯/g, "#") : "";
      if (n && MORE_SYM.test(rest)) return { ok: true, kind: "other", symbol: pn(n.p) + n.rest.trim(), root: n.p, pcs: null };
      return bad(`"${s}" isn't a Roman numeral or chord symbol Listening Map can read.`);
    }
    const pcs = buildChord({ s: 28 + c.root.L, a: c.root.a }, chordDef(c.q).iv).map(pickOfNote), sev = pcs.length === 4;
    const inv = c.bass ? pcs.findIndex(p => sameP(p, c.bass)) : 0;
    const out = { ok: true, kind: "symbol", root: c.root, q: c.q, inv: Math.max(0, inv), sev, pcs, bass: c.bass || pcs[0], key: k, symbol: chordSymbol(c.root, c.q, c.bass) };
    if (inv < 0) {
      const near = pcs.find(p => mod(midi({ s: 28 + p.L, a: p.a }) - midi({ s: 28 + c.bass.L, a: c.bass.a }), 12) === 0);
      return near ? bad(`The bass of ${out.symbol} sounds like the chord's ${pn(near)}. Spell it ${chordSymbol(c.root, c.q, near)}.`) : { ...out, kind: "other", outside: true };
    }
    const same = x => x && x.q === c.q && sameP(x.root, c.root);
    for (const x of NUMERALS) if (x.sev === sev) { const y = chordOfRN({ ...x, inv }, k); if (same(y)) return { ...out, kind: "diatonic", deg: y.deg, rn: y.rn }; }
    const nea = !sev && neapolitan({ deg: 1, up: true, sym: "", sev: false, inv }, k);
    if (same(nea)) return { ...out, kind: "neapolitan", deg: 1, rn: nea.rn };
    const fig = sev ? SEV_FIG[inv] : TRIAD_FIG[inv];
    for (const t of H_TRIADS[k.mode].slice(1)) for (const head of sev ? ["V", "viiø", "vii°"] : ["V", "vii°"]) {
      const y = numeralEntry(head + fig + "/" + t, k); if (y.ok && same(y)) return { ...out, kind: "applied", of: y.of, rn: y.rn };
    }
    for (const x of NUMERALS) if (x.sev === sev) for (const acc of [0, -1, 1]) { const y = borrowedRN({ ...x, inv }, acc, k); if (same(y)) return { ...out, kind: "borrowed", deg: y.deg, rn: y.rn }; }
    return out;
  }
  function chordEntry(str, k) {
    const s = String(str == null ? "" : str).trim();
    if (/^n\.?c\.?$/i.test(s)) return { ok: true, text: s, kind: "none", pcs: null, label: "N.C.", say: "No chord." };
    const roman = /^([b#♭♯]?[ivIV]|N6?$)/.test(s);
    if (!roman && /^[a-g]/.test(s) && symbolEntry(s[0].toUpperCase() + s.slice(1), k).ok) return { ok: false, text: s, msg: `Write a chord symbol's root as a capital letter: ${s[0].toUpperCase() + s.slice(1)}.` };
    const e = roman ? numeralEntry(s, k) : symbolEntry(s, k);
    if (!e.ok) return e;
    e.text = s; e.symbol = e.symbol || chordSymbol(e.root, e.q, e.inv ? e.bass : null);
    e.label = roman ? e.rn : e.symbol;
    const where = hkeyName(k), kindWord = e.q ? CHORDS[chordTopic(e.q)][e.q].label.replace(/ \(.*\)$/, "") + (e.sev ? " chord" : " triad") : "";
    const lead = e.q ? `${roman ? e.rn + " in " + where + " is " + e.symbol : e.symbol + (e.rn ? " is " + e.rn + " in " + where : "")}: ${spellP(e.pcs)}, a ${kindWord}${e.outside ? " over " + pn(e.bass) : " in " + INV_NAME[e.inv]}.`.replace(/, a augmented/, ", an augmented") : `${e.symbol}: Listening Map keeps this symbol but doesn't analyze it.`;
    const fn = e.kind === "diatonic" ? functionOf({ ...e, q: e.q }, k) : null;
    const more = e.kind === "applied" ? ` It is applied to ${e.of}, so it leads there.` : e.kind === "borrowed" ? ` It is borrowed from ${hkeyName(parallelOf(k))}.` : e.kind === "neapolitan" ? " It is the Neapolitan chord, usually in first inversion before a dominant."
      : fn && fn.fn ? ` Function: ${fnPhrase(fn)}.` : e.kind === "symbol" ? ` It isn't a chord in ${where}.` : "";
    e.fn = fn && fn.fn || null; e.say = lead + more;
    return e;
  }
  function melodyEntry(str, k) {
    const s = String(str == null ? "" : str).trim(), n = parseNote(s);
    const o = n && /^\s*([0-9])?$/.exec(n.rest);
    if (!o) return { ok: false, text: s, msg: `"${s}" isn't a note. Write a letter, with # or b if it needs one, and an octave if you like: F#, Bb, C5.` };
    const at0 = degPick(k, n.p.L - k.L), up = degPick(k, n.p.L - k.L, true), d = mod(n.p.L - k.L, 7) + 1;
    const alt = n.p.a - at0.a, melodicSix = k.mode === "minor" && d === 6 && alt === 1;
    const inKey = alt === 0 || n.p.a === up.a || melodicSix, mark = alt === 0 ? "" : alt < 0 ? "♭".repeat(-alt) : "♯".repeat(alt);
    const raised = k.mode === "minor" && alt === 1 && (d === 6 || d === 7);
    return { ok: true, text: s, p: n.p, o: o[1] === undefined ? null : +o[1], label: pn(n.p) + (o[1] || ""), deg: d, inKey,
      say: raised ? `${pn(n.p)} is raised scale degree ${d} in ${hkeyName(k)}.` : inKey ? `${pn(n.p)} is scale degree ${d} in ${hkeyName(k)}.` : `${pn(n.p)} is ${mark}${d} in ${hkeyName(k)}, outside the key.` };
  }
  const KEY_MARK = /([A-Ga-g][#b♯♭]?):/g;
  function leadLine(text, bpb) {
    const toks = [], out = []; let mark = null;
    for (const t of String(text == null ? "" : text).replace(/\|/g, " ").replace(KEY_MARK, " $1: ").trim().split(/\s+/).filter(Boolean)) {
      if (/^[A-Ga-g][#b♯♭]?:$/.test(t)) { const p = parseNote(t).p; mark = { L: p.L, a: p.a, mode: /^[a-g]/.test(t) ? "minor" : "major" }; } else { toks.push([t, mark]); mark = null; }
    }
    const n = toks.length;
    if (mark) out.push({ at: n ? bpb : 0, len: 0, key: mark });
    const step = n && (bpb % n === 0 || n > bpb) ? bpb / n : 1;
    toks.forEach(([t, key], i) => {
      if (key) out.push({ at: i * step, len: 0, key });
      const at = i * step, len = i === n - 1 ? bpb - at : step;
      const last = out[out.length - 1];
      if (t === ".") { if (last && !last.key) last.len += len; else out.push({ at, len, hold: true }); }
      else out.push({ at, len, text: t, rest: /^(r|rest)$/i.test(t) });
    });
    return out.sort((x, y) => x.at - y.at || x.len - y.len);
  }
  function harmonyLine(h) {
    const bpb = h.bpb, keys = [{ b: -Infinity, key: h.key }], keyAt = b => keys.filter(x => x.b <= b + 1e-6).pop().key;
    const lay = (rows, read) => {
      const out = [];
      (rows || []).forEach((text, m) => {
        for (const e of leadLine(text, bpb)) {
          const b = (m - 1) * bpb + e.at, last = out[out.length - 1];
          if (e.key) { if (read === chordEntry) keys.push({ b, key: e.key, label: keyLabel(e.key.mode, e.key.L, e.key.a) + ":" }); continue; }
          if (e.hold) { if (last && Math.abs(last.b + last.len - b) < 1e-6) last.len += e.len; continue; }
          out.push(e.rest ? { m, b, len: e.len, rest: true } : { m, b, len: e.len, ...read(e.text, keyAt(b)) });
        }
      });
      return out.filter(e => !e.rest);
    };
    const chords = lay(h.chords, chordEntry);
    for (const x of keys) { const c = x.label && chords.find(c => c.b >= x.b - 1e-6); if (c) c.keyMark = x.label; }
    const melody = lay(h.melody, melodyEntry);
    for (const n of melody) {
      const c = n.ok && chords.find(c => c.ok && c.pcs && n.b >= c.b - 1e-6 && n.b < c.b + c.len - 1e-6); if (!c) continue;
      const i = c.pcs.findIndex(p => sameP(p, n.p)), pc = p => mod(midi({ s: 28 + p.L, a: p.a }), 12);
      const near = i < 0 && c.pcs.find(p => pc(p) === pc(n.p));
      if (i >= 0) { n.rel = MEMBERS[i]; n.say += ` It is the ${MEMBERS[i]} of ${c.label}.`; }
      else if (near) { n.spell = near; n.say += ` It sounds like the ${pn(near)} of ${c.label} but is spelled ${pn(n.p)}. If it belongs to the chord, write ${pn(near)}.`; }
      else { n.rel = ""; n.say += ` It isn't in ${c.label}, so it is a non-chord tone here.`; }
    }
    return { chords, melody, keys: keys.slice(1) };
  }
  return { KEYS, pn, harmonyLine };
})();

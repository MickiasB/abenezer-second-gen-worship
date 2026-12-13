// ---- Lyrics to slides: pure logic (no DOM) ----
const TYPES = {
  verse: 'Verse', chorus: 'Chorus', prechorus: 'Pre-chorus', bridge: 'Bridge',
  tag: 'Tag', other: 'Intro/outro', skip: 'Skip'
};

function norm(s) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
}
function wordSet(s) { return new Set(norm(s).split(' ').filter(Boolean)); }
function sim(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  a.forEach(w => { if (b.has(w)) inter++; });
  return inter / (a.size + b.size - inter);
}

const LABEL_WORDS = 'intro|verse|pre[\\s-]?chorus|chorus|refrain|hook|bridge|tag|outro|ending|interlude|instrumental|turnaround';
const LABEL_RE = new RegExp(
  '^[\\[\\(\\{]?\\s*(' + LABEL_WORDS + ')\\s*(\\d+)?\\s*(?:[-–,:]?\\s*(?:x\\s*\\d+|\\d+\\s*x|repeat(?:\\s*x?\\d+)?|twice))?\\s*[\\]\\)\\}]?\\s*:?$', 'i');

function labelType(word) {
  const w = word.toLowerCase().replace(/[\s-]/g, '');
  if (w === 'verse') return 'verse';
  if (w === 'chorus' || w === 'refrain' || w === 'hook') return 'chorus';
  if (w === 'prechorus') return 'prechorus';
  if (w === 'bridge') return 'bridge';
  if (w === 'tag') return 'tag';
  return 'other';
}


// Lyrics pasted with no blank lines: find repeated runs of lines and cut the text at their edges.
function lineMatcher(lines) {
  const ws = lines.map(wordSet);
  const cache = new Map();
  return (i, j) => {
    if (i === j) return true;
    const k = i < j ? i * 100000 + j : j * 100000 + i;
    if (cache.has(k)) return cache.get(k);
    const a = ws[i], b = ws[j];
    let inter = 0;
    a.forEach(w => { if (b.has(w)) inter++; });
    const r = a.size > 0 && b.size > 0 && inter / Math.min(a.size, b.size) >= 0.8 && inter / Math.max(a.size, b.size) >= 0.6;
    cache.set(k, r);
    return r;
  };
}

function segmentLines(lines) {
  const n = lines.length;
  const match = lineMatcher(lines);
  const claimed = new Array(n).fill(false);
  const found = []; // {L, starts:[...]}
  const free = (i, L) => { for (let k = 0; k < L; k++) if (claimed[i + k]) return false; return true; };
  for (let round = 0; round < 8; round++) {
    let best = null;
    for (let L = Math.min(10, Math.floor(n / 2)); L >= 3; L--) {
      for (let i = 0; i + L <= n; i++) {
        if (!free(i, L)) continue;
        const distinct = new Set(lines.slice(i, i + L).map(norm)).size;
        if (distinct < 2) continue;
        const starts = [i];
        let j = i + L;
        while (j + L <= n) {
          let ok = free(j, L);
          for (let k = 0; ok && k < L; k++) if (!match(i + k, j + k)) ok = false;
          if (ok) { starts.push(j); j += L; } else j++;
        }
        if (starts.length < 2) continue;
        const score = L * starts.length;
        if (!best || score > best.score || (score === best.score && L > best.L)) best = { L, starts, score };
      }
    }
    if (!best || best.score < 6) break;
    best.starts.forEach(st => { for (let k = 0; k < best.L; k++) claimed[st + k] = true; });
    found.push(best);
  }
  // ranges in order
  const marks = [];
  found.forEach((f, gi) => f.starts.forEach(st => marks.push({ start: st, end: st + f.L, seg: gi })));
  marks.sort((a, b) => a.start - b.start);
  const out = []; let pos = 0;
  marks.forEach(m => {
    if (m.start > pos) out.push({ lines: lines.slice(pos, m.start), label: null });
    out.push({ lines: lines.slice(m.start, m.end), label: null, segGroup: m.seg });
    pos = m.end;
  });
  if (pos < n) out.push({ lines: lines.slice(pos), label: null });
  return out;
}

// Split pasted text into blocks (separated by blank lines); honour [Chorus]-style labels.
function parseBlocks(text) {
  const lines = text.replace(/\r/g, '').split('\n').map(l => l.trim());
  const blocks = [];
  let cur = null, pending = null;
  // a label with no lyrics under it (e.g. a bare "[Chorus]") means "repeat that section"
  const repeatPending = () => {
    if (pending === null) return;
    const prev = blocks.slice().reverse().find(x => x.label === pending);
    if (prev) blocks.push({ lines: prev.lines.slice(), label: pending });
    pending = null;
  };
  // when the paste is labelled, a label owns everything under it until the next label,
  // even if there are blank lines in between
  const labelled = lines.filter(l => LABEL_RE.test(l)).length >= 2;
  let active = null;
  for (const line of lines) {
    if (!line) { cur = null; continue; }
    const m = LABEL_RE.exec(line);
    if (m) { repeatPending(); pending = labelType(m[1]); cur = null; active = null; continue; }
    if (!cur) {
      if (labelled && active && pending === null) cur = active;
      else { cur = { lines: [], label: pending }; if (pending !== null) active = cur; pending = null; blocks.push(cur); }
    }
    cur.lines.push(line);
  }
  repeatPending();
  // long unlabelled blocks (no blank lines between sections): find the sections ourselves
  const expanded = [];
  blocks.forEach(b => { if (!b.label && b.lines.length > 10) expanded.push(...segmentLines(b.lines)); else expanded.push(b); });
  blocks.length = 0; blocks.push(...expanded);
  const groups = [];
  blocks.forEach(b => {
    b.key = norm(b.lines.join(' '));
    b.words = wordSet(b.key);
    let g = groups.find(g => (b.segGroup !== undefined && g.segGroup === b.segGroup) || g.key === b.key || sim(g.words, b.words) >= 0.8);
    if (!g) { g = { id: groups.length, key: b.key, words: b.words, idxs: [], segGroup: b.segGroup }; groups.push(g); }
    g.idxs.push(blocks.indexOf(b));
    b.gid = g.id;
  });
  return { blocks, groups };
}

// Guess the type of each block: labels first, then repeats = chorus, late one-off = bridge.
function detectTypes(blocks, groups) {
  const n = blocks.length;
  const types = new Array(n).fill(null);
  // labels, inherited by every repeat of the same text
  groups.forEach(g => {
    const labelled = g.idxs.map(i => blocks[i].label).find(Boolean);
    if (labelled) g.idxs.forEach(i => { types[i] = labelled; });
  });
  const hasChorus = () => types.includes('chorus');
  // unlabelled repeats
  const rep = groups.filter(g => g.idxs.length >= 2 && types[g.idxs[0]] === null);
  if (rep.length) {
    if (!hasChorus()) {
      // the chorus is usually the first section that comes back; but if another repeating
      // section sits right after it every time (a pre-chorus), the later one is the chorus
      rep.sort((a, b) => a.idxs[0] - b.idxs[0]);
      let pick = rep[0];
      let nextIdx = pick.idxs[0] + 1;
      while (nextIdx < blocks.length && blocks[nextIdx].gid === pick.id) nextIdx++;
      const follower = rep.find(g => g !== pick && nextIdx < blocks.length && g.idxs.includes(nextIdx));
      if (follower && follower.idxs.length >= pick.idxs.length) pick = follower;
      pick.idxs.forEach(i => { types[i] = 'chorus'; });
    }
    const others = groups.filter(g => g.idxs.length >= 2 && types[g.idxs[0]] === null);
    others.forEach(g => {
      const next = types[g.idxs[0] + 1];
      if (next === 'chorus') g.idxs.forEach(i => { types[i] = 'prechorus'; });
    });
    // other sections that come back after the chorus (bridges are often sung more than once) are bridges
    const firstChorus = types.indexOf('chorus');
    if (!types.includes('bridge')) {
      others.filter(g => types[g.idxs[0]] === null && g.idxs[0] > firstChorus)
        .forEach(g => g.idxs.forEach(i => { types[i] = 'bridge'; }));
    }
    others.forEach(g => { if (types[g.idxs[0]] === null) g.idxs.forEach(i => { types[i] = 'tag'; }); });
  }
  // one-offs: the last one after two or more choruses is the bridge
  const cand = [];
  let choruses = 0;
  for (let i = 0; i < n; i++) {
    if (types[i] === 'chorus' && (i === 0 || types[i - 1] !== 'chorus')) choruses++;
    if (types[i] === null && choruses >= 2) cand.push(i);
  }
  if (cand.length && !types.includes('bridge')) types[cand[cand.length - 1]] = 'bridge';
  for (let i = 0; i < n; i++) if (types[i] === null) types[i] = 'verse';
  return types;
}

// Number sections of the same type by distinct text: Verse 1, Verse 2 ...
function describe(blocks, types) {
  const seen = {};
  const secs = blocks.map((b, i) => ({ i, lines: b.lines, type: types[i], gid: b.gid, num: 0 }));
  secs.forEach(s => {
    seen[s.type] = seen[s.type] || [];
    if (!seen[s.type].includes(s.gid)) seen[s.type].push(s.gid);
    s.num = seen[s.type].indexOf(s.gid) + 1;
  });
  secs.forEach(s => {
    const total = seen[s.type].length;
    s.name = TYPES[s.type] + (total > 1 && s.type !== 'skip' ? ' ' + s.num : '');
    s.firstOfGroup = blocks.findIndex(b => b.gid === s.gid) === s.i;
  });
  return secs;
}

const WORD_TYPE = {
  verse: 'verse', verses: 'verse', v: 'verse', chorus: 'chorus', choruses: 'chorus', refrain: 'chorus',
  hook: 'chorus', prechorus: 'prechorus', prechoruses: 'prechorus', bridge: 'bridge', bridges: 'bridge',
  tag: 'tag', intro: 'other', outro: 'other', ending: 'other'
};
const ORD = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, last: -1 };

// Turn the "which parts" box into a list of sections (or the default full song order).
function selectSections(secs, partsText, skipRepeats) {
  const warnings = [];
  const usable = secs.filter(s => s.type !== 'skip');
  const dflt = () => {
    if (!skipRepeats) return usable.slice();
    const seen = new Set();
    return usable.filter(s => !seen.has(s.gid) && seen.add(s.gid));
  };
  const text = (partsText || '').trim();
  if (!text || /^(all|everything|full( song)?|whole song|as is)$/i.test(text)) return { chosen: dflt(), warnings };
  const out = [];
  const tokens = text.toLowerCase().split(/[,;\n+&\/]|\bthen\b|\band\b/).map(t => t.trim()).filter(Boolean);
  for (let tok of tokens) {
    let times = 1;
    tok = tok.replace(/(?:x|×)\s*(\d+)|(\d+)\s*(?:x|×|times)|\btwice\b|\btwo times\b/, (m, a, b) => {
      times = m.includes('twice') || m.includes('two times') ? 2 : parseInt(a || b, 10); return ' ';
    });
    tok = tok.replace(/\b(only|just|the|please|section|part|parts|sections)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!tok) continue;
    if (/^(all|everything|full|whole song)$/.test(tok)) { out.push(...dflt()); continue; }
    let ord = null;
    const om = /^(first|second|third|fourth|last|1st|2nd|3rd|4th)\s+(.*)$/.exec(tok);
    if (om) { ord = ORD[om[1]]; tok = om[2]; }
    const m = /^([a-z]+(?:[\s-][a-z]+)?)\s*(\d+)?$/.exec(tok);
    const word = m && m[1].replace(/[\s]+/g, m[1].startsWith('pre') ? '' : ' ').replace('pre-chorus', 'prechorus');
    const type = word && (WORD_TYPE[word] || WORD_TYPE[word.replace(/-/g, '')]);
    if (!type) { warnings.push('Couldn’t understand “' + tok + '”'); continue; }
    let num = m[2] ? parseInt(m[2], 10) : ord;
    let picks = usable.filter(s => s.type === type && s.firstOfGroup);
    if (num === -1) picks = picks.slice(-1);
    else if (num) picks = picks.filter(s => s.num === num);
    if (!picks.length) { warnings.push('No ' + (TYPES[type] || type).toLowerCase() + (num > 0 ? ' ' + num : '') + ' found in these lyrics'); continue; }
    for (let t = 0; t < times; t++) out.push(...picks);
  }
  return { chosen: out, warnings };
}

// Split lines into balanced, pleasant slides (prefers breaking at punctuation).
function splitLines(lines, max) {
  const n = lines.length;
  if (n <= max) return [lines.slice()];
  const k = Math.ceil(n / max);
  const base = Math.floor(n / k), rem = n % k;
  const ideal = []; let acc = 0;
  for (let c = 0; c < k - 1; c++) { acc += base + (c < rem ? 1 : 0); ideal.push(acc); }
  const bounds = []; let prev = 0;
  ideal.forEach((b, c) => {
    const chunksLeft = k - c - 1;
    let best = b, bestScore = -1e9;
    for (let cand = b - 1; cand <= b + 1; cand++) {
      if (cand <= prev || cand - prev > max) continue;
      if (n - cand > chunksLeft * max) continue;
      if (n - cand < chunksLeft) continue;
      const last = lines[cand - 1];
      let score = -Math.abs(cand - b) * 1.5;
      if (/[.!?;:]["”')]?$/.test(last)) score += 2;
      else if (/,["”')]?$/.test(last)) score += 1;
      if (cand - prev === 1 || n - cand === 1) score -= 3; // avoid lonely lines
      if (score > bestScore) { bestScore = score; best = cand; }
    }
    bounds.push(best); prev = best;
  });
  const out = []; let s = 0;
  bounds.concat([n]).forEach(e => { out.push(lines.slice(s, e)); s = e; });
  return out;
}

// One font size per song so slides don't jump around: biggest that fits every slide.
function fitSize(slides) {
  const CHAR = 0.5, W = 11.6 * 72, H = 6.2 * 72;
  let best = 44;
  for (const lines of slides) {
    let size = 44;
    for (; size > 28; size -= 2) {
      const per = Math.floor(W / (CHAR * size));
      const rows = lines.reduce((a, l) => a + Math.max(1, Math.ceil(l.length / per)), 0);
      if (rows * size * 1.25 <= H) break;
    }
    best = Math.min(best, size);
  }
  return best;
}

// Everything the UI and the deck builder need for one song.
function buildSong(song, maxLines) {
  const { blocks, groups } = parseBlocks(song.lyrics || '');
  const auto = detectTypes(blocks, groups);
  const types = auto.map((t, i) => (song.over && song.over[blocks[i].gid]) || t);
  const secs = describe(blocks, types);
  const { chosen, warnings } = selectSections(secs, song.parts, song.skipRepeats);
  const slides = [];
  chosen.forEach(s => {
    let prevKey = null;
    splitLines(s.lines, maxLines).forEach(l => {
      const key = norm(l.join(' '));
      if (key !== prevKey) slides.push(l);   // a section that repeats itself word for word needs one slide
      prevKey = key;
    });
  });
  return { blocks, secs, chosen, warnings, slides, size: fitSize(slides) };
}

function buildDeck(PptxGenJS, songs, opts) {
  const pres = new PptxGenJS();
  pres.layout = 'LAYOUT_WIDE';
  const BG = '0B0F1A';
  songs.forEach(song => {
    const r = buildSong(song, opts.maxLines);
    if (!r.slides.length) return;
    if (opts.titleSlide && song.title && song.title.trim()) {
      const s = pres.addSlide();
      s.background = { color: BG };
      s.addText(song.title.trim(), {
        x: 0.75, y: 0.5, w: 11.83, h: 6.5, align: 'center', valign: 'middle',
        fontFace: 'Calibri', fontSize: 60, bold: true, color: 'C9A84C', isTextBox: true, margin: 0
      });
    }
    r.slides.forEach(lines => {
      const s = pres.addSlide();
      s.background = { color: BG };
      s.addText(lines.map((t, i) => ({ text: t, options: { breakLine: i < lines.length - 1 } })), {
        x: 0.75, y: 0.5, w: 11.83, h: 6.5, align: 'center', valign: 'middle',
        fontFace: 'Calibri', fontSize: r.size, bold: true, color: 'FFFFFF', isTextBox: true, margin: 0
      });
    });
  });
  return pres;
}

if (typeof module !== 'undefined') module.exports = { segmentLines, parseBlocks, detectTypes, describe, selectSections, splitLines, fitSize, buildSong, buildDeck, TYPES };

// Text handling and verse matching. Pure functions, no network, no DOM.

const MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF\u0640\uFEFF]/g;

// Remove diacritics, tatweel and ornaments; unify letter shapes so
// "الرَّحْمَٰنِ" and "الرحمن" compare equal.
export function normalize(text) {
  return String(text || "")
    .replace(MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[ؤ]/g, "و")
    .replace(/[ئ]/g, "ي")
    .replace(/[^\u0621-\u063A\u0641-\u064A\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const words = (text) => { const n = normalize(text); return n ? n.split(" ") : []; };

const BASMALA = words("بسم الله الرحمن الرحيم");

// The API text puts the basmala in front of verse 1 of every surah except
// Al-Fatiha (where it is verse 1) and At-Tawba (which has none). Remove it.
export function stripBasmala(surah, ayah, text) {
  if (ayah !== 1 || surah === 1 || surah === 9) return String(text).replace(/^\uFEFF/, "");
  const raw = String(text).replace(/^\uFEFF/, "").trim().split(/\s+/);
  const head = raw.slice(0, 4);
  if (head.length === 4 && words(head.join(" ")).join(" ") === BASMALA.join(" ")) return raw.slice(4).join(" ");
  return raw.join(" ");
}

// apiQuran: the JSON of /v1/quran/quran-simple. apiSurahs: JSON of /v1/surah.
export function buildIndex(apiQuran, apiSurahs) {
  const surahs = apiSurahs.data.map((s) => ({
    number: s.number, name: s.name.replace(/^سُورَةُ\s*/, ""), english: s.englishName, ayahs: s.numberOfAyahs,
  }));
  const verses = [];
  for (const s of apiQuran.data.surahs) {
    for (const a of s.ayahs) {
      const text = stripBasmala(s.number, a.numberInSurah, a.text);
      verses.push({ surah: s.number, ayah: a.numberInSurah, text, words: words(text) });
    }
  }
  const shingles = new Map();
  verses.forEach((v, i) => {
    for (let p = 0; p + 3 <= v.words.length; p++) {
      const k = v.words.slice(p, p + 3).join(" ");
      if (!shingles.has(k)) shingles.set(k, []);
      shingles.get(k).push([i, p]);
    }
  });
  const byRef = new Map(verses.map((v, i) => [v.surah + ":" + v.ayah, i]));
  const names = new Map();
  for (const s of surahs) { names.set(normalize(s.name), s.number); names.set(normalize(s.name).replace(/^ال/, ""), s.number); }
  return { surahs, verses, shingles, byRef, names };
}

// Extend a match from input position i against verse vi at word position p.
// Follows into the next verse of the same surah. Allows one substituted word
// when the word after it matches again. Returns the run.
function extend(idx, inp, i, vi, p) {
  const run = { start: i, len: 0, first: vi, last: vi, firstPos: p, mism: [], matched: 0 };
  let v = idx.verses[vi], pos = p, k = i;
  while (k < inp.length) {
    if (pos >= v.words.length) {
      const nv = idx.verses[vi + 1];
      if (!nv || nv.surah !== v.surah) break;
      vi++; v = nv; pos = 0; run.last = vi;
      continue;
    }
    if (inp[k] === v.words[pos]) { run.matched++; k++; pos++; continue; }
    const nextOk = k + 1 < inp.length && pos + 1 < v.words.length && inp[k + 1] === v.words[pos + 1];
    if (nextOk && run.mism.length < 2) {
      run.mism.push({ said: inp[k], verse: v.words[pos], verseIndex: vi });
      k++; pos++; continue;
    }
    break;
  }
  run.len = k - i; run.end = pos; run.last = vi;
  return run;
}

// Find the verses quoted in `text`. Returns [{ words, from, to, matches:[...] }].
// A match run needs at least 4 matching words. Repeated phrases return every verse tied for best.
export function findQuotes(idx, text, minWords = 4) {
  const inp = words(text);
  const out = [];
  let i = 0;
  while (i + 3 <= inp.length) {
    const key = inp.slice(i, i + 3).join(" ");
    const cands = idx.shingles.get(key);
    let best = [], bestScore = 0;
    if (cands) {
      for (const [vi, p] of cands) {
        const r = extend(idx, inp, i, vi, p);
        if (r.matched < minWords) continue;
        const score = r.matched - r.mism.length * 0.5;
        if (score > bestScore) { best = [r]; bestScore = score; }
        else if (score === bestScore) best.push(r);
      }
    }
    if (best.length) {
      const len = best[0].len;
      out.push({
        text: inp.slice(i, i + len).join(" "),
        wordsCount: len,
        matches: best.slice(0, 40).map((r) => {
          const a = idx.verses[r.first], b = idx.verses[r.last];
          return {
            surah: a.surah, from: a.ayah, to: b.ayah, surahName: idx.surahs[a.surah - 1].name,
            ref: a.surah + ":" + a.ayah + (b.ayah !== a.ayah ? "-" + b.ayah : ""),
            exact: r.mism.length === 0,
            wrongWords: r.mism.map((m) => ({ said: m.said, correct: m.verse })),
            partial: r.firstPos > 0 || r.end < b.words.length,
            verseText: idx.verses.slice(r.first, r.last + 1).map((v) => v.text).join(" "),
          };
        }),
      });
      i += Math.max(len, 1);
    } else i++;
  }
  return out;
}

// Turn "البقرة 255", "سورة البقرة آية 255", "2:255", "2:255-257" into a ref, or null.
export function parseRef(idx, input) {
  const s = String(input || "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).trim();
  let m = /^(\d{1,3})\s*[:\/،-]\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/.exec(s);
  let surah, from, to;
  if (m) { surah = +m[1]; from = +m[2]; to = m[3] ? +m[3] : from; }
  else {
    m = /^(?:سوره|سورة)?\s*([^\d]+?)\s*(?:اية|آية|ايه|آيه|ايات|آيات)?\s*(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/.exec(s);
    if (!m) return null;
    const key = normalize(m[1]);
    surah = idx.names.get(key) || idx.names.get(key.replace(/^ال/, ""));
    if (!surah) return null;
    from = +m[2]; to = m[3] ? +m[3] : from;
  }
  const info = idx.surahs[surah - 1];
  if (!info || from < 1 || to < from || to > info.ayahs) return null;
  return { surah, from, to };
}

// Compare a quote with a claimed reference. Word-level diff via LCS.
export function checkAgainstRef(idx, quote, ref) {
  const vs = [];
  for (let a = ref.from; a <= ref.to; a++) vs.push(idx.verses[idx.byRef.get(ref.surah + ":" + a)]);
  const truth = vs.flatMap((v) => v.words);
  const said = words(quote);
  const n = said.length, m = truth.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = said[i] === truth[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const extra = [], missing = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (said[i] === truth[j]) { i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) extra.push(said[i++]);
    else missing.push(truth[j++]);
  }
  while (i < n) extra.push(said[i++]);
  while (j < m) missing.push(truth[j++]);
  const common = dp[0][0];
  return {
    ref, same: extra.length === 0 && missing.length === 0,
    isPartOfVerse: extra.length === 0 && missing.length > 0,
    similarity: n + m ? (2 * common) / (n + m) : 0,
    extra, missing, verseText: vs.map((v) => v.text).join(" "),
  };
}

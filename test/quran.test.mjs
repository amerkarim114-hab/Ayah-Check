import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildIndex, checkAgainstRef, findQuotes, normalize, parseRef, stripBasmala } from "../src/quran.mjs";

const load = (f) => JSON.parse(readFileSync(new URL("./fixtures/" + f, import.meta.url), "utf8"));
const idx = buildIndex(load("quran-subset.json"), load("surahs.json"));
const verse = (s, a) => idx.verses[idx.byRef.get(s + ":" + a)];

test("normalize removes diacritics and unifies letters", () => {
  assert.equal(normalize("الرَّحْمَٰنِ الرَّحِيمِ"), "الرحمن الرحيم");
  assert.equal(normalize("إِنَّ ٱللَّهَ"), "ان الله");
  assert.equal(normalize("﴿ قُلْ هُوَ اللَّهُ أَحَدٌ ﴾"), "قل هو الله احد");
  assert.equal(normalize(""), "");
});

test("basmala is removed from verse 1 of surahs other than 1 and 9", () => {
  assert.equal(verse(2, 1).words.join(" "), "الم");
  assert.equal(verse(112, 1).words.join(" "), "قل هو الله احد");
  assert.equal(verse(1, 1).words.join(" "), "بسم الله الرحمن الرحيم");
  assert.equal(stripBasmala(9, 1, "x y"), "x y");
});

test("whole Quran counts: fixture has the expected verse totals", () => {
  const counts = { 1: 7, 2: 286, 9: 129, 36: 83, 55: 78, 103: 3, 112: 4 };
  for (const [s, n] of Object.entries(counts)) assert.equal(idx.verses.filter((v) => v.surah === +s).length, n, "surah " + s);
});

test("finds Ayat al-Kursi from text typed without diacritics", () => {
  const r = findQuotes(idx, "قال تعالى الله لا اله الا هو الحي القيوم لا تاخذه سنة ولا نوم");
  assert.equal(r.length, 1);
  assert.equal(r[0].matches[0].ref, "2:255");
  assert.equal(r[0].matches[0].exact, true);
  assert.equal(r[0].matches[0].partial, true);
});

test("finds a quote spanning several verses", () => {
  const r = findQuotes(idx, "قل هو الله احد الله الصمد لم يلد ولم يولد ولم يكن له كفوا احد");
  assert.equal(r.length, 1);
  assert.equal(r[0].matches[0].ref, "112:1-4");
  assert.equal(r[0].matches[0].partial, false);
});

test("flags one wrong word", () => {
  const r = findQuotes(idx, "ان الانسان لفي خسر الا الذين امنوا وعملوا الصالحات وتواصوا بالخير وتواصوا بالصبر");
  assert.equal(r[0].matches[0].surah, 103);
  const m = r[0].matches[0];
  assert.equal(m.exact, false);
  assert.deepEqual(m.wrongWords, [{ said: "بالخير", correct: "بالحق" }]);
});

test("a repeated phrase returns more than one candidate verse", () => {
  const r = findQuotes(idx, "فباي الاء ربكما تكذبان");
  assert.equal(r.length, 1);
  assert.ok(r[0].matches.length > 1);
  assert.ok(r[0].matches.every((m) => m.surah === 55));
});

test("text that is not a quote finds nothing", () => {
  assert.deepEqual(findQuotes(idx, "السلام عليكم ورحمة الله وبركاته كيف حالك اليوم"), []);
  assert.deepEqual(findQuotes(idx, ""), []);
});

test("parseRef accepts numbers, names and Arabic digits", () => {
  assert.deepEqual(parseRef(idx, "2:255"), { surah: 2, from: 255, to: 255 });
  assert.deepEqual(parseRef(idx, "البقرة 255"), { surah: 2, from: 255, to: 255 });
  assert.deepEqual(parseRef(idx, "سورة البقرة آية ٢٥٥"), { surah: 2, from: 255, to: 255 });
  assert.deepEqual(parseRef(idx, "الاخلاص 1-4"), { surah: 112, from: 1, to: 4 });
  assert.equal(parseRef(idx, "البقرة 999"), null);
  assert.equal(parseRef(idx, "كلام عادي"), null);
});

test("checkAgainstRef: exact, partial, wrong", () => {
  const ref = { surah: 112, from: 1, to: 1 };
  assert.equal(checkAgainstRef(idx, "قل هو الله أحد", ref).same, true);
  const part = checkAgainstRef(idx, "هو الله احد", ref);
  assert.equal(part.same, false); assert.equal(part.isPartOfVerse, true); assert.deepEqual(part.missing, ["قل"]);
  const bad = checkAgainstRef(idx, "قل هو الله واحد", ref);
  assert.deepEqual(bad.extra, ["واحد"]); assert.deepEqual(bad.missing, ["احد"]);
  assert.ok(bad.similarity > 0.5 && bad.similarity < 1);
});

// Full-text check against the whole Quran when a copy is available.
const full = process.env.AYAH_FULL;
test("full Quran: 6236 verses and every verse finds itself", { skip: !full }, () => {
  const big = buildIndex(JSON.parse(readFileSync(full, "utf8")), load("surahs.json"));
  assert.equal(big.verses.length, 6236);
  let miss = 0;
  for (const v of big.verses) {
    if (v.words.length < 4) continue;
    const r = findQuotes(big, v.text);
    if (!r.length || !r[0].matches.some((m) => m.surah === v.surah && m.from <= v.ayah && m.to >= v.ayah)) miss++;
  }
  assert.equal(miss, 0);
});

import { buildIndex, checkAgainstRef, findQuotes, parseRef } from "./src/quran.mjs";

const API = "https://api.alquran.cloud/v1";
const KEY = "ayah-check-v1";
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let idx = null;

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.json();
}

// Keep only what we need so the cached copy stays small.
function slim(q) {
  return { data: { surahs: q.data.surahs.map((s) => ({ number: s.number, ayahs: s.ayahs.map((a) => ({ numberInSurah: a.numberInSurah, text: a.text })) })) } };
}

async function load() {
  let quran, surahs;
  try { ({ quran, surahs } = JSON.parse(localStorage.getItem(KEY) || "null") || {}); } catch { /* ignore */ }
  if (!quran) {
    [quran, surahs] = await Promise.all([getJson(API + "/quran/quran-simple"), getJson(API + "/surah")]);
    quran = slim(quran);
    surahs = { data: surahs.data.map((s) => ({ number: s.number, name: s.name, englishName: s.englishName, numberOfAyahs: s.numberOfAyahs })) };
    try { localStorage.setItem(KEY, JSON.stringify({ quran, surahs })); } catch { /* storage full: fine, fetch next time */ }
  }
  idx = buildIndex(quran, surahs);
  if (idx.verses.length !== 6236) throw new Error("نص القرآن ناقص (" + idx.verses.length + " آية)");
}

function renderQuote(q) {
  const ms = q.matches;
  const head = ms.length > 1
    ? `<span class="tag part">الجملة دي في ${ms.length} مواضع</span>`
    : ms[0].exact ? '<span class="tag ok">مطابقة</span>' : '<span class="tag bad">فيه كلمة غلط</span>';
  const list = ms.slice(0, 8).map((m) => {
    const wrong = m.wrongWords.length
      ? `<div>الكلمة المكتوبة <mark class="w">${esc(m.wrongWords.map((w) => w.said).join("، "))}</mark> والصح <b>${esc(m.wrongWords.map((w) => w.correct).join("، "))}</b></div>` : "";
    return `<div><b>سورة ${esc(m.surahName)}، آية ${esc(m.to !== m.from ? m.from + "-" + m.to : m.from)}</b> <span class="small">(${esc(m.ref)})${m.partial ? " جزء من الآية" : ""}</span>${wrong}<div class="ayah">${esc(m.verseText)}</div></div>`;
  }).join("");
  const more = ms.length > 8 ? `<p class="small">وفيه ${ms.length - 8} مواضع كمان.</p>` : "";
  return `<div class="res"><h3>${head} <span class="small">(بعد التبسيط) ${esc(q.text)}</span></h3>${list}${more}</div>`;
}

function search() {
  const t = $("text").value;
  const out = $("out1");
  if (!t.trim()) { out.innerHTML = '<p class="small">اكتب نص الأول.</p>'; return; }
  const found = findQuotes(idx, t);
  out.innerHTML = found.length
    ? found.map(renderQuote).join("")
    : '<div class="res">مالقتش آيات في النص ده. لازم أربع كلمات ورا بعض على الأقل من الآية.</div>';
}

function verify() {
  const out = $("out2");
  const ref = parseRef(idx, $("ref").value);
  if (!$("quote").value.trim()) { out.innerHTML = '<p class="small">اكتب الآية الأول.</p>'; return; }
  if (!ref) { out.innerHTML = '<div class="res"><span class="tag bad">مكان مش مفهوم</span> اكتبه زي: الإخلاص 1 أو 112:1 أو البقرة 255.</div>'; return; }
  const r = checkAgainstRef(idx, $("quote").value, ref);
  const name = idx.surahs[ref.surah - 1].name;
  const where = `سورة ${esc(name)}، آية ${ref.from === ref.to ? ref.from : ref.from + "-" + ref.to}`;
  let status;
  if (r.same) status = '<span class="tag ok">مطابقة</span> الآية مكتوبة صح ومنسوبة لمكانها.';
  else if (r.isPartOfVerse) status = `<span class="tag part">جزء من الآية</span> الكلمات الناقصة: <b>${esc(r.missing.join(" "))}</b>`;
  else status = `<span class="tag bad">مش مطابقة</span> تشابه ${Math.round(r.similarity * 100)}%.` +
    (r.extra.length ? ` كلمات زيادة: <mark class="w">${esc(r.extra.join(" "))}</mark>` : "") +
    (r.missing.length ? ` ناقص: <b>${esc(r.missing.join(" "))}</b>` : "");
  let hint = "";
  if (!r.same) {
    const f = findQuotes(idx, $("quote").value)[0];
    if (f && !f.matches.some((m) => m.surah === ref.surah && m.from <= ref.to && m.to >= ref.from))
      hint = `<p>الكلام ده موجود فعلاً في: ${f.matches.slice(0, 4).map((m) => esc(m.surahName + " " + m.ref)).join("، ")}</p>`;
  }
  out.innerHTML = `<div class="res"><h3>${where}</h3><p>${status}</p>${hint}<div class="ayah">${esc(r.verseText)}</div></div>`;
}

function tab(n) {
  for (const i of [1, 2]) { $("t" + i).setAttribute("aria-selected", String(i === n)); $("p" + i).hidden = i !== n; }
}

$("t1").addEventListener("click", () => tab(1));
$("t2").addEventListener("click", () => tab(2));
$("go1").addEventListener("click", search);
$("go2").addEventListener("click", verify);
$("ex1").addEventListener("click", () => { $("text").value = "قال تعالى الله لا اله الا هو الحي القيوم لا تاخذه سنة ولا نوم له ما في السماوات وما في الارض"; if (idx) search(); });

load().then(() => {
  $("state").textContent = "جاهز: 6236 آية محمّلة.";
  $("go1").disabled = false; $("go2").disabled = false;
}).catch((e) => {
  $("state").classList.add("err");
  $("state").textContent = "مقدرتش أحمّل نص القرآن (" + e.message + "). جرّب تاني بعد شوية.";
});

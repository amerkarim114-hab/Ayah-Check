<!-- ak-author -->
<p align="center">
  <a href="https://eng-amer-karim.vercel.app"><img src="author.png" width="88" height="88" alt="Eng. Amer Karim"></a><br>
  <a href="https://eng-amer-karim.vercel.app"><b>Eng. Amer Karim</b> — Senior 2027 · One Day or Day One</a>
</p>

---

# Ayah Check (تحقق الآيات)

A small web tool for people who write Quran verses in posts and videos. Paste Arabic text and it finds which verses the text quotes (surah name and verse number), flags a wrong word, and checks a quote against a claimed reference.

Live (GitHub Pages): https://amerkarim114-hab.github.io/Ayah-Check/

## How it works

- The Quran text (all 6,236 verses) is loaded once from the free AlQuran Cloud API (Tanzil text, `quran-simple` edition) and cached in the browser. No account, no key.
- The API puts the basmala in front of verse 1 of each surah. `stripBasmala` removes it so verse 1 is matched as written in the mushaf.
- Matching is on letters and words after removing diacritics and unifying letter shapes (`normalize`). A match needs at least 4 words in a row. It follows a quote across verse boundaries and allows up to 2 substituted words, which it reports as wrong words.
- A phrase that appears in several places (for example the refrain in Ar-Rahman) returns every place.
- Checking a quote against a reference uses a word-level diff.

## Limits

- Diacritics are not checked. Check the mushaf before publishing.
- Needs the internet on the first visit (then cached).
- A deleted or inserted word inside a quote ends the match at that point. The run after it is matched separately if it is 4+ words.

## Develop

```
npm test                                       # 11 tests, fixture data, no network
AYAH_FULL=/path/quran-simple.json npm test     # also checks all 6,236 verses find themselves
```

Serve the folder with any static server. No build step, no dependencies.

Data: Tanzil Quran text via AlQuran Cloud. Keep the attribution if you reuse it. Code: MIT.

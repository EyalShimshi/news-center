# World elections data

How the elections view (`app/elections.js`, in both apps) gets its list of elections, what the
list holds, and what to do when one of its sources changes. The code that reads the sources is
`app/elections-data.js`; the apps and GitHub's daily job run the same code.

## Where everything comes from

| What | Source | How |
|---|---|---|
| Which national elections there are, their dates, places and offices | English Wikipedia's yearly **national electoral calendar** pages (`2026 national electoral calendar`…), from last year's to the one two years ahead | `action=parse&prop=wikitext`; a page that doesn't exist yet is skipped, this year's must load |
| Each election's article, its Wikidata item and its Hebrew article | English Wikipedia's API | `action=query&prop=pageprops\|langlinks&lllang=he&redirects=1`, 50 titles at a time |
| The place (country or territory) | The election article's country (Wikidata `P17`, in the published list only), else the country of the line's "Elections in X" page, else the page the place's name leads to ("Northern Cyprus") | `wbgetentities` |
| The place's Hebrew name, ISO code and flag | `COUNTRIES` in `elections-data.js`: 273 countries and territories by Wikidata id, made once from Wikidata (see the end) | A place that isn't there gets its Wikidata labels and no flag |
| Winners | Wikidata's "successful candidate" (`P991`) | In the published list only; Wikidata has them for few elections, so the result usually comes from the summary |
| An election's summary | Wikipedia's opening paragraphs (TextExtracts): the Hebrew article when there is one, else the English one | When an election is opened |
| Polls | English Wikipedia's "Opinion polling for the …" page, linked when it exists (big elections only) | When an election is opened |
| News | Google News RSS searches: Hebrew, and English where Hebrew coverage is thin | When the news tab or an election is opened; see "News" below |
| Flags | Wikimedia Commons, 120-pixel pictures straight from `upload.wikimedia.org` | Loaded by the page itself; if one fails, Commons' `Special:FilePath` (which follows a renamed file), then the place's letters |

Nothing needs a key or an account, and nothing names a year in the code: the years come from
today's date.

**Wikimedia asks programs to name themselves.** Its sites answer `429 Too Many Requests` to a
program that presents a browser's User-Agent. Every request to `*.wikipedia.org`,
`*.wikidata.org` and `*.wikimedia.org` therefore carries the app's own name:
`NewsCenter (https://github.com/EyalShimshi/news-center; Windows app)` from the Windows app's fetch
bridge (`MainForm.cs`), `NewsCenter/<version> (…; Android app)` from the Android app (`Http.kt`),
and `NewsCenter/1.0 (…; elections data job)` from GitHub's job. Other sites still get the browser's
User-Agent. Flags load through the page itself, as in any browser.

## The calendar pages, as the parser reads them

`parseCalendar(wikitext, year)`:

- Sections are level-2 headings: a month (`==December==`), `==Unknown date==` (year only) and
  `==Indirect elections==`. Anything else (`See also`, `References`) is skipped. References,
  comments and unknown templates are dropped first.
- A line is `* 5 December: [[Elections in the Gambia|Gambia]], [[2026 Gambian presidential election|President]]`:
  the date, then the place (the first link, or words before the first link), then what is elected:
  the rest of the line as plain words (`office`), and its links (`articles`).
- A date line with nothing after the colon gives its date to the sub-bullets below it (`** …`).
- Dates: `5 December`, `3–8 March`, `30 December – 2 January` (into next year),
  `16 March, 18 June, and 16 October` (one election per date), `December 5`. Only a month, or a
  line without a date in a month's section: the month (`precision: "month"`). "By", "before",
  "expected", "early", "or" and the like make a date *approx*.
- A line in italics is a place that isn't a UN member (Northern Cyprus, Transnistria); the view
  says "בלי הכרה מלאה". Struck-out lines (cancelled) are left out.
- `{{ill|English title|lt=words|xx|…}}` (an article that exists only in another language) counts as
  a link to its English title.
- The kind comes from the office and the article titles: `president`, `parliament`, `referendum`,
  `government` (Switzerland's Federal Council), `leader`, `local` or `other`; the round from
  "(2nd round)" or "runoff". `describe()` makes the Hebrew title ("בחירות לנשיאות",
  "בחירת נשיא" when indirect, "משאל עם", …) and translates common offices ("הסנאט ובית הנבחרים");
  other offices stay in English.

The test `elections-web-test.mjs` holds a sample of this format (`SAMPLE`) and checks the parser
against it.

## The list (`elections.json`)

```json
{
  "version": 1,
  "generated": "2026-12-09T02:41:07.000Z",
  "mode": "full",
  "sources": [{ "year": 2026, "url": "https://en.wikipedia.org/wiki/2026_national_electoral_calendar", "ok": true, "note": "" }],
  "entries": [{
    "id": "2026 Serbian presidential election|2026-12-27|",
    "year": 2026, "start": "2026-12-27", "end": "2026-12-27", "precision": "day", "approx": false,
    "dateText": "27 December", "countryText": "Serbia", "countryPage": "Elections in Serbia",
    "office": "President", "kinds": ["president"], "round": 0,
    "indirect": false, "disputed": false, "cancelled": false,
    "articles": [{ "title": "2026 Serbian presidential election", "text": "President", "qid": "Q140133770", "he": "" }],
    "country": { "qid": "Q403", "iso": "RS", "name": "סרביה", "en": "Serbia", "flag": "Flag of Serbia.svg", "flagHash": "ff" },
    "winners": []
  }]
}
```

`start`/`end` are the voting days (local dates); an election without a date yet has `start: null`
and `precision: "year"`. The list keeps the last 200 days, for recent results. `mode` is `full`
(GitHub's job, with winners) or `quick` (built in an app). About 70 KB.

`validate()` is what a list must pass to be published or used: at least 10 elections this year and
5 coming, a place for 90% of them, a Hebrew place name for 85%, valid dates, and no more than 15% of
an unknown kind.

## How the apps get the list

1. A list saved on the device in the last three hours is used as it is.
2. Otherwise **the published list**:
   `https://raw.githubusercontent.com/EyalShimshi/news-center/data/elections.json`, if it passes
   `validate()` and is less than three days old.
3. Otherwise the app **builds the list itself** from Wikipedia (about 13 requests, no winners).
4. If that fails too (no connection), the last list saved on the device, marked "הלוח השמור מ־…".

The refresh button (or `F5`) asks again at once. On Android the page reads through the app
(`/__fetch`), which allows only these sites (`ElectionsFetch.kt`): `en.wikipedia.org`,
`he.wikipedia.org`, `www.wikidata.org`, `news.google.com` and this repository's files on
`raw.githubusercontent.com`.

## GitHub's daily job

`.github/workflows/elections-data.yml` runs `.github/scripts/elections-data.mjs` every day at
02:41 UTC, when it's started from the Actions tab, and whenever `elections-data.js` or the job
changes on `main` (so a fix reaches every installed app the same day, without a new APK or zip). It
builds the full list, checks it with `validate()`, and replaces the `data` branch with one commit
holding `elections.json`. The run's summary lists the next elections.

If the list can't be built or doesn't pass, nothing is published and the run fails, so GitHub
emails the repository's owner. The apps go on using the last published list, and after three days
build their own (with the same code, so a broken parser shows in both).

GitHub turns off scheduled workflows in a public repository after 60 days without activity. If that
happens, the job's page in the Actions tab offers to turn it on again; until then the apps build
their own list.

## When something breaks

- **The daily job fails, or the view can't load the list.** Look at the job's summary. Most likely
  Wikipedia changed how the calendar pages are written: compare a page with the format above, fix
  `parseCalendar`, update `SAMPLE` in the test, and push to `main`; the job publishes at once.
- **Wikimedia answers 429.** A request went out without the app's own name (see above).
- **No news.** Google News changed its RSS search: `newsUrl`, `parseNews`, `combinedNewsSearch`.
  The rest of the view doesn't depend on it.
- **A place has no Hebrew name or flag**, or a country changed its name or flag: its row in
  `COUNTRIES`.

## News

- The news tab follows the elections from three weeks ago to six weeks ahead, the nearest first, one
  per place (up to 16): one Hebrew search (`בחירות (A OR B …) when:21d`) and one English search
  (`(election OR referendum OR vote) (A OR B …) when:14d`). Google News doesn't take a second set of
  brackets in Hebrew.
- A headline counts for a place if it names it: in Hebrew its name (ignoring ׳ against '), in
  English its name or the word in the article's title ("Serbian"), as a whole word; a few places
  have other names (`ALIASES`). Sports headlines are left out. Each election shows up to four
  headlines, Hebrew first, with English added when there are fewer than two in Hebrew.
- One election's page searches its place alone (the last month), and adds English when there are
  fewer than four Hebrew headlines.
- Items from a blocked site are dropped by their link and by the site they name (`<source url>`),
  before anything is shown.

## Making the countries table again

```sparql
SELECT ?c ?iso ?he ?en (GROUP_CONCAT(DISTINCT ?flagFile; separator="|") AS ?flags) WHERE {
  { ?c p:P297 ?isoStmt . ?isoStmt ps:P297 ?iso .
    FILTER NOT EXISTS { ?isoStmt wikibase:rank wikibase:DeprecatedRank } FILTER NOT EXISTS { ?c wdt:P576 ?gone } }
  UNION { VALUES ?c { wd:Q23681 wd:Q907112 wd:Q23334 wd:Q23427 wd:Q34754 wd:Q1246 wd:Q40362 wd:Q55 wd:Q26 wd:Q22 wd:Q21 wd:Q25 } }
  OPTIONAL { ?c rdfs:label ?he FILTER(LANG(?he) = "he") }
  OPTIONAL { ?c rdfs:label ?en FILTER(LANG(?en) = "en") }
  OPTIONAL { ?c wdt:P41 ?flagFile }
} GROUP BY ?c ?iso ?he ?en
```

Run it at `https://query.wikidata.org/`. From several flags, take the one named exactly
"Flag of <name>.svg", else one without brackets. Some Hebrew names were shortened by hand (סין,
צפון קפריסין, הולנד, בריטניה, איחוד האמירויות, קונגו הדמוקרטית, מיקרונזיה). The last field is
the flag's folder on Commons: the first two hex digits of the MD5 of the file name with spaces as
underscores.

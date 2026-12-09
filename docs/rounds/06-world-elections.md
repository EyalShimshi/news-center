# Round 6 – elections around the world, and keeping it all working

## The request

> Is it possible to add to the app a section of elections worldwide and their dates and recent
> news about them and everything? Would this kind of section hold on in the app for a long time –
> meaning, so I won't need to prompt you again to fix stuff after a couple of months?

Answered before building, then built with these choices: its own section (not a tab of the Knesset
view), Hebrew news plus English where Hebrew coverage is thin, and the Android signing key fixed.

## The answer

**Yes**, and it's in both apps: **בחירות בעולם**, `E` on Windows and the Elections tab on Android.

**Will it last?** Very likely for a long time, though nobody can promise forever, because it reads
sites that neither of us controls. It's built so that a change out there costs as little as
possible:

- **Nothing is tied to a year or needs a key.** The years come from today's date. The sources are
  Wikipedia, Wikidata and Google News, which need no account.
- **The dates are the steadiest part.** Wikipedia's yearly "national electoral calendar" pages are
  updated by volunteers as countries announce dates. They've been written the same way since at least
  2012 (checked against the 2012, 2018, 2026 and 2027 pages).
- **One fix reaches everyone.** GitHub builds the list every day and publishes it. The apps read
  that copy, so if Wikipedia changes its pages, fixing one file in the repository repairs every
  installed app the same day, with no new APK or zip.
- **Nothing breaks the rest.** If the published copy is missing or more than three days old, the
  apps build the list themselves. Without a connection they show the last list they saved, with its
  date. If news or a summary doesn't load, the rest of the section still works, and the rest of the
  app is never affected.
- **You'd hear about a problem.** If the daily job can't build a list that passes its checks, it
  publishes nothing and fails, and GitHub emails you. The job's summary says what's wrong, and
  [docs/elections-data.md](../elections-data.md#when-something-breaks) says where to look.
- **The weakest part is the news.** Google doesn't officially support its RSS search. It has
  worked for years, but if it changes, only the headlines are affected.

Two problems surfaced while building this, and both are fixed:

1. **Wikipedia and Wikidata turned the apps away** (`429 Too Many Requests`). The Windows app's
   first test run showed it: these sites now refuse programs that present a browser's User-Agent.
   Both apps now name themselves there, as Wikimedia asks programs to do.
2. **The Android app's updates never kept their key.** Android installs an update only over the
   same signing key. The key CI was meant to keep in its cache never lasted: v1.2.0, v1.3.0, v1.4.0
   and every test build were each signed with a different key. So the weekly job that was supposed
   to keep it alive had nothing to keep, and GitHub disables such jobs after 60 days anyway (the
   popular tool for keeping them alive was taken down by GitHub). Now a permanent key, made on
   GitHub and sealed straight into the repository's secrets, signs every APK. Every build fails if
   its APK is signed with anything else (`.github/signing-key.sha256`). **One last time, uninstall
   the old app before installing 1.5.0**; after that, every version installs over the previous one.

**What's new**

- **הקרובות (Coming).**
  - The next four elections as cards with a countdown ("היום", "בעוד 4 ימים", "בעוד 3 שבועות").
  - Then every coming national election by month: the place with its flag, a Hebrew title (בחירות
    לנשיאות, בחירות לפרלמנט, משאל עם, בחירת נשיא for an indirect one…), the office where it says more
    ("נשיא, הסנאט ובית הנבחרים"), the date, and how far away it is.
  - Second rounds, indirect elections, approximate dates and places without full recognition are
    marked; elections without a date yet come last.
  - Filters (נשיאות, פרלמנט, משאלי עם, אחרות) with counts, and a search by place.
- **לאחרונה (Recent).** The last few months' elections, newest first, with the winners where
  Wikidata knows them.
- **לוח שנה (Calendar).** A month with each day's flags and the Hebrew dates. Choose a day for its
  elections; the arrows and arrow keys move around.
- **חדשות (News).** The latest headlines for each election from three weeks ago to six weeks ahead:
  Hebrew ones, and English ones where there are fewer than two in Hebrew. A headline counts only if
  it names the place; sport and the blocked news site are left out.
- **מדריך (Guide).** What's here, ten terms (בחירות עקיפות, סיבוב שני, מועד משוער, בלי הכרה
  מלאה…), where the data comes from, and links: Wikipedia's calendars, ElectionGuide, voter
  turnout (International IDEA), parliaments (IPU Parline), and Israel's Central Elections Committee.
- **An election's details.**
  - When (with the Hebrew date) and what is elected.
  - The opening of its Wikipedia article: Hebrew when there is one, else English, which is most
    of them.
  - Its news, in Hebrew and English.
  - Links: the article, the polls page when Wikipedia has one, the place's other elections and the
    year's calendar.

Right now (9 December 2026) the list has 113 elections: 55 coming (17 of them without a date yet)
and 58 from the last 200 days. Today has Fiji's constitutional referendum and Switzerland's
Federal Council election; next come Indonesia's vice-president (11th), Transnistria (13th), Dominica
(16th), Guinea's Senate (20th) and Serbia's president (27th).

**To ship.** Merged to `main` and released as `v1.5.0` with `news-center-windows-v1.5.0.zip`,
`news-center-v1.5.0.apk` and `mapping-v1.5.0.zip`. The **Elections data** job publishes the list
on the `data` branch every day.

**To test**

1. Android: uninstall News Center, install `news-center-v1.5.0.apk`, and open the **Elections** tab.
   Windows: unzip the new zip and press `E`.
2. **הקרובות**: today's elections are marked "היום". Choose "נשיאות", then search "סרביה".
3. Tap Serbia: when, what, Wikipedia's summary, the news and the links.
4. **לוח שנה**: tap the 27th; the arrows go to January and back.
5. **חדשות**: each election with its headlines.
6. Turn the internet off and refresh: the list stays, with "הלוח השמור".

**Heads-up**

- The section is only as current as Wikipedia's calendars: a date announced today may take a day
  or two to appear, and dates change (early elections, postponements, second rounds).
- Few elections have a Hebrew Wikipedia article, so most summaries are in English. Wikidata has
  winners for few elections, so recent results are usually in the summary. There are no poll
  numbers, only a link to the polls page when Wikipedia has one.
- GitHub turns off scheduled jobs in a public repository after 60 days without activity. If that
  happens to the daily job, the apps build the list themselves (a few more seconds on opening),
  and the Actions tab offers to turn the job back on.
- The signing key lives only in the repository's secrets. GitHub never shows a secret again, and
  nobody needs it. If it's ever deleted, a new key means one more uninstall (MAINTAINING.md →
  Signing).
- Nothing was built or run on this computer: GitHub's machines built both apps and tested the
  section on a phone, a tablet, the Windows dashboard and the real `NewsCenter.exe`. The data code
  alone was run here while it was written, against Wikipedia, and the working copy was deleted at
  the end.

**Next options**

1. Follow an election: a notice the day before and on the day, and when the result is in.
2. Results in numbers (votes and seats) for the big elections, from Wikipedia's tables.
3. Elections below the national level where they matter (American states, German states).

## How it was made

- **Choosing the sources.** Five were tried before any code was written:
  - **Wikipedia's national electoral calendars:** the most complete list, with exact dates.
  - **Wikidata:** fewer future elections, often with only a year, and Hebrew names for 4 of 110.
  - **Google News RSS in Hebrew:** works, and returns the blocked site among its sources, so that
    site is filtered out.
  - **Wikipedia's polls pages:** only for big elections.
  - **The calendar pages' history:** written the same way in 2012, 2018, 2026 and 2027.
- **One file, three users.** `app/elections-data.js` parses the calendars, finds each election's
  place and articles, writes the Hebrew titles and reads the news. It works in a browser and in
  Node, so the apps and GitHub's daily job (`.github/scripts/elections-data.mjs`) run the same code.
- **Names and flags without megabytes.** A country's Wikidata record is several megabytes, so the
  Hebrew names, ISO codes and flags of 273 countries and territories were taken from Wikidata once
  into a table (some names shortened by hand: סין, צפון קפריסין, הולנד, בריטניה…). Flags are
  pictures from Wikimedia Commons, because Windows doesn't draw flag emoji. Their address is
  worked out in advance (Commons' address by name turned away a script, and 120 pixels is a size
  Commons keeps ready).
- **The view** follows the Knesset view: the same shell, tabs, details panel and styles (`.kn`),
  with `app/elections.css` for its own parts, in the Windows window (`E`, one view at a time with
  the Knesset) and in an Android page (`assets/elections/`). The Android WebView code became one
  class for both pages (`SectionWeb.kt`), each with its own allowed sites.
- **Testing.**
  - **`elections-web-test.mjs`**, in headless Chrome against the live sources, on a phone (dark and
    light), a tablet and the Windows dashboard. It checks:
    - the parser against a sample page;
    - that every coming election is listed, in order;
    - the cards, filters and search;
    - an election's details, the recent list, the calendar's election days, the news and the guide;
    - the back gesture, the layout and script errors;
    - that nothing comes from a blocked site.
  - **Every way the list can arrive.** The test's server plays the published list: missing, current,
    three days old, and no connection at all.
  - **The real Windows program** (`desktop-window-test.mjs`) must show the list through its own fetch
    bridge, which is how the 429s were found.
  - **The emulator test** opens the Elections tab.
  - **The Android build** checks the APK's key.

## Status

Released as `v1.5.0`; see the [releases](https://github.com/EyalShimshi/news-center/releases).

## News Center 1.5.0

A new **elections** section in both apps: the national elections around the world, in Hebrew.

> **Android: uninstall the old version once.** 1.5.0 is the first version signed with the app's
> permanent key. Earlier versions were each signed with a different key, so Android won't install
> 1.5.0 over them: uninstall News Center, then install `news-center-v1.5.0.apk` (its channel
> choices and settings start fresh). From now on every version installs over the previous one.

### Windows and Android (`E` on Windows, the Elections tab on Android)

- **הקרובות (Coming)**: the next elections as cards with a countdown, then every coming national
  election by month – presidents, parliaments and referendums – with the place's flag, what is
  elected, the date and how far away it is; second rounds, indirect elections, approximate dates and
  places without full recognition are marked, and elections without a date yet come last. Filter by
  kind or search a place.
- **לאחרונה (Recent)**: the elections of the last few months, newest first, with the winners where
  they're known.
- **לוח שנה (Calendar)**: a month at a glance with each day's flags and the Hebrew dates; choose a
  day for its elections.
- **חדשות (News)**: the latest headlines about each election from three weeks ago to six weeks
  ahead, in Hebrew, with English ones where Hebrew coverage is thin.
- **מדריך (Guide)**: the kinds of elections and other terms, where the data comes from, and links.
- **An election's details**: when (with the Hebrew date) and what is elected, the opening of its
  Wikipedia article, its latest news, and links to the article, the polls page when there is one,
  and the year's calendar.

### Built to keep working

- The dates come from Wikipedia's election calendars, which volunteers keep up to date. GitHub
  builds the list every day and publishes it; the apps read it, build it themselves when it's
  missing or old, and keep the last list for when there's no connection. If Wikipedia changes its
  pages, one fix in the repository reaches every installed app the same day, without a new version.
- Nothing is tied to a year, and no source needs a key or an account. If the daily job ever fails,
  GitHub emails the repository's owner.
- Both apps name themselves to Wikipedia and Wikidata, as those sites ask programs to do.
- Every APK is now signed with the app's permanent key, and every build checks it, so an update
  that wouldn't install over the app is never published.

### Downloads

- Windows: `news-center-windows-v1.5.0.zip` – unzip and run `NewsCenter.exe` (Windows 10 or 11). See
  [DESKTOP.md](https://github.com/EyalShimshi/news-center/blob/main/DESKTOP.md).
- Android: `news-center-v1.5.0.apk` (Android 12 or newer); uninstall an earlier version first (see
  above).

`mapping-v1.5.0.zip` decodes Android crash reports from this version.

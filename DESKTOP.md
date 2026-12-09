# News Center for Windows

> This is the guide to the Windows app. The Android app, downloads and an overview of both are in
> [README.md](README.md).

A desktop multiview dashboard for live TV. It plays several channels side by side
in its own window, with mixer-style **M** (mute) and **S** (solo) buttons, a
volume slider that goes up to 200%, a live audio meter for every channel, a
News panel with headlines from the news sites you pick, a **Knesset view**
that explains the Knesset's day in plain Hebrew, and an **elections view** with
the national elections around the world. Any channel can also move out
to a window of its own, to put anywhere.

## Start

Download `news-center-windows-….zip` from the [latest release](https://github.com/EyalShimshi/news-center/releases/latest),
unzip it anywhere and double-click `NewsCenter.exe` (or build it yourself with `host\build.cmd`). It needs Windows 10 or 11 with the Microsoft Edge
WebView2 Runtime and .NET Framework 4.8, both of which are part of Windows 11.
Starting it again while it is open brings the existing window forward.

Settings, the window positions and the browser cache are kept in
`%LOCALAPPDATA%\NewsCenter`.

## The window

The title bar is part of the dashboard: drag its empty space to move the window,
double-click it to maximize, and use the buttons on the right to minimize,
maximize or close. Drag any edge or corner to resize. Windows Snap works as usual.

## Channels

| Channel | Source |
| --- | --- |
| Kan 11 | Kan's live stream |
| Channel 12 | Mako's own player, shown inside the tile |
| Channel 13 | Reshet 13's live stream |
| Now 14 | Channel 14's live stream |
| Channel 16 | Channel 16's live stream |
| Channel 10 (TV10, the business channel) | TV10's live stream |
| i24NEWS (Hebrew, channel 15 on most TV providers) | i24NEWS's live stream |
| Knesset Channel | knesset.tv |
| Knesset committees and other Knesset broadcasts | Found automatically on knesset.tv |

These channels are also built in but start switched off. Turn them on in the
channel manager (`C`):

| Channel | Source |
| --- | --- |
| i24NEWS English | i24NEWS's live stream |
| Kan Educational | Kan's live stream |
| Makan 33 (Arabic) | Kan's live stream |
| Channel 9 (Russian) | Channel 9's live stream |

Channels added to News Center in an update appear next to the channel listed before
them above, even if you have rearranged your channels.

News Center reads [knesset.tv/live](https://www.knesset.tv/live/) every time it
starts, every five minutes, and whenever you refresh. New committee streams are
added by themselves. Entries that knesset.tv hides are ignored.

Channels that are off air stay out of the grid and appear as soon as they go
live, so committee streams pop in and out on their own. The channel manager
lists them with their status.

**Refresh** (the ↻ button or `F5`) looks for new Knesset streams, checks every
channel again, reloads what is playing and refreshes the news.

### Channel 12

Mako's streams only play in Mako's own player, so the Channel 12 tile shows
Mako's live page with everything except the player hidden. Mako's ads and
prompts still appear in the player. If Mako shows a pop-up, close it and press
play in the tile. The tile's M, S and volume slider work like on any other
channel; its volume goes up to 100%.

## News

The **News** panel (the **News** button or `N`) lists the latest headlines from
the news sites you choose, newest first. It sits beside the channels, or below
them on a portrait screen; drag its inner edge to resize it, and double-click
the edge for the default size.

- Every headline shows its source and time. Headlines that arrived in the last
  ten minutes are marked **New**. Click a headline to read it in your web browser.
- The chips above the list show one source at a time; click the chip again (or
  **All**) to see every source.
- Headlines refresh every three minutes while the panel is open, and whenever you
  refresh (`F5`). Nothing is downloaded while the panel is hidden.

Choose the sources in the channel manager's **News sources** tab (the list button
on the News panel opens it). Switch outlets on and off as with channels. These
are on at first: ynet מבזקים, N12, מעריב מבזקים, הארץ and ישראל היום. Also
built in, in Hebrew: ynet ראשי, N12 צבא וביטחון, N12 חדשות בעולם, מעריב,
וואלה!, גלובס, ערוץ 7 מבזקים, כיכר השבת, בחדרי חרדים and רוטר; in
English: The Jerusalem Post, Haaretz, Ynetnews, Globes, BBC News, The Guardian,
The New York Times, The Washington Post, CNBC, Sky News, Fox News, CBS News, NPR,
Axios, France 24, DW and Euronews.

**Add news source** takes any RSS or Atom feed address, or a news site's home
page when the page names its feed. **Test feed** checks it and fills in its name.
If a network's web filter blocks a site, its row in the list says so.

Some sites are blocked in News Center altogether (the list is `BLOCKED_DOMAINS` in
`app/app.js` and `BlockedDomains` in `host/src/MainForm.cs`): they can't be added
as a source or a channel, saved ones are dropped, the elections view leaves out
news from them, and the window refuses every request to them – pages, frames,
feeds, redirects and links.

## The Knesset view

**Knesset** in the title bar (or `K`) opens a full-window view, in Hebrew, of the
Knesset's day-to-day work. The channels keep playing underneath; `K` or `Esc`
brings them back, and `F5` refreshes the view.

| Tab | What it shows |
| --- | --- |
| היום (Today) | What's on air now (the plenum's current topic and item, and the Knesset streams in the grid), today's plenum and committee sessions in time order with their agendas – for the plenum, each topic's number of items and how many the government supports, the item being discussed and who is speaking – cancelled and closed sessions, the next plenum sitting, the week ahead in the committees, and where the Knesset is in its year |
| לוח שנה (Calendar) | A month at a glance: each day's plenum sitting and its time, the number of committee sessions, holidays and the Knesset's recess (hatched), with the Hebrew dates and the month's totals (sittings, sessions, votes). Choose a day (click, or the arrow keys) to see it in full below: the sitting with its topics, and every committee session with its first agenda item. The arrows move between months |
| ועדות (Committees) | Every committee of the current Knesset by type, with its chair and next session; a committee's responsibilities, chair, members, substitutes, staff, contact details, upcoming and recent sessions, and press releases |
| מליאה (Plenum) | The agenda of the current sitting (today's, else the next one once its agenda is out, else the last one), as the Knesset publishes it: topic by topic, every item with its letter, number (פ/…, כ-…), initiators, **בתמיכת הממשלה** when the government supports it, the secretariat's notes (exemptions, combined answers, attached bills), who presents it and who answers for the government, its summary (תקציר, cut to three lines until you open it, or all of them at once), the legal adviser's notes (for example a required majority of 61), its text, extra documents, its legislative stages, its votes and its speakers. While the sitting is on: the topic and item being discussed, who is speaking and who's next, what's done, and the page refreshes itself every minute. Arrows move to earlier and later sittings; a long agenda has a search. Below: all the sittings; a sitting's details add the items only laid on the table, its votes and its record (דברי הכנסת) |
| הצבעות (Votes) | Every vote, newest first; a vote's result, totals and how each MK voted, by faction |
| חקיקה (Legislation) | How a bill becomes law, every bill of the current Knesset with a stage bar (filter by stage, search), recently passed laws with their summaries; a bill's stage in plain words, initiators, committee, every session it was discussed in (with recordings) and documents |
| חברי הכנסת (MKs) | The factions and their seats, all 120 MKs with photos and roles, who is in the building now; an MK's roles, committees, activity this Knesset and contact details |
| ממשלה (Government) | The prime minister, ministers and deputy ministers, and whether it's a transitional government |
| מדריך (Guide) | Short explanations (the Knesset, coalition and opposition, a working week, committees, the plenum and votes, how to read the plenum's agenda, how a law is made, oversight, secondary legislation, a new Knesset, the government), a 55-term glossary with search, and links to the Knesset's own pages |

Session details show the invitees, the agenda with links, documents (protocols,
background material, decisions) and press releases. **צפייה** (watch) on a live
committee room or the plenum makes that stream the big channel in the grid, heard
alone; recordings play in a player over the view, with the channels silenced
until it closes. Links open the Knesset's website in your browser.

The data comes straight from the Knesset: its open-data service and its website's
own data service, through the window's fetch bridge. What they offer and how News
Center uses them is in [docs/knesset-data.md](docs/knesset-data.md). The Android
app shows the same view, from the same files, in its Knesset tab.

## The elections view

**Elections** in the title bar (or `E`) opens a full-window view, in Hebrew, of the
national elections around the world: presidents, parliaments and referendums. The
channels keep playing underneath; `E` or `Esc` brings them back, `K` switches to
the Knesset view, and `F5` refreshes.

| Tab | What it shows |
| --- | --- |
| הקרובות (Coming) | The next elections as cards with a countdown, then every coming election by month: the place with its flag, what is elected (in Hebrew where the office is a common one), the date and how far away it is, and notes such as the round, indirect elections, an approximate date or a place without full recognition. Elections whose date isn't set yet come last. Filter by kind (presidential, parliament, referendums, others) or search a place |
| לאחרונה (Recent) | The elections of the last few months, newest first, with the winners where Wikidata has them |
| לוח שנה (Calendar) | A month at a glance with the Hebrew dates: the flags of each day's elections. Choose a day (click, or the arrow keys) to list them below; the arrows move between months |
| חדשות (News) | The latest headlines about the elections from three weeks ago to six weeks ahead, each election with its own: Hebrew ones, and English ones when there are few in Hebrew |
| מדריך (Guide) | What's here, the kinds of elections and other terms, where the data comes from, and links (Wikipedia's election calendars, ElectionGuide, voter turnout, the world's parliaments, Israel's Central Elections Committee) |

An election's details show when (with the Hebrew date) and what is elected, the
opening of its Wikipedia article (in Hebrew when there is one, else in English),
its latest news, and links: the article, the polls page when Wikipedia has one,
the place's other elections and the year's calendar. Links open in your browser.

The dates come from Wikipedia's yearly election calendars, which volunteers keep
up to date. GitHub builds the list every day and publishes it; the view reads that
copy, builds the list itself when the copy is missing or old, and keeps the last
list for when there's no connection. How it all works, and what to do when a
source changes: [docs/elections-data.md](docs/elections-data.md). The Android app
shows the same view, from the same files, in its Elections tab.

## Sound

- Every channel starts muted each time News Center opens.
- **Spotlight + solo**: point at a channel and press the round button in its
  middle (or select it and press `Enter`). The channel becomes the big one in
  Spotlight and the only one you hear; every other channel is muted. Press the
  button on another channel to switch to it. On the big channel the button goes
  back to the grid and leaves its sound on. On Channel 12 the button sits at the
  top, clear of Mako's own play button.
- **M** mutes or unmutes a channel.
- **S** solos a channel and also unmutes it. Solo several channels to hear all of
  them; while any channel is soloed, only the soloed channels are heard.
  `Ctrl`+click **S** (or `Shift`+`S`) solos only that channel.
- Mute always wins over solo.
- The top-bar **S** light clears all solos, and the **M** light unmutes everything,
  or mutes everything when nothing is muted.
- Volume sliders go to 200%: past the tick at 100% the sound is boosted, and a
  limiter keeps it from distorting. Double-click a slider to reset it to 100%.
- Meters show each channel's level even while it is muted. To hide a channel's
  meter, point at the channel and press the small button next to the meter (or
  select it and press `V`). `Shift`+`V` hides every meter, or shows them all again.
  News Center remembers which meters are hidden.

## Layout

- **Grid** fits every live channel on screen.
- **Spotlight** (`P` on a channel, or `G`) shows one channel large with the
  others beside it. On a tall, portrait screen the large channel goes on top at
  full width, with the others in a grid below.
- **Drag a channel** to move it: grab it anywhere except its buttons and sliders
  (Channel 12 by its bottom bar) and the other channels make room as you move.
  In Spotlight, drop a channel on the big one to swap them. `Esc` puts a channel
  back while you're still carrying it. The new order is saved, and it is the same
  order as in the channel manager.
- The **tile size** slider in the title bar changes the size of the grid's tiles.
  Fit is the tick in the middle: everything is on one screen. Left of it the
  tiles get smaller so more fit side by side (on a portrait screen, a small step
  left puts two channels side by side). Right of it the tiles grow up to the
  full width and the grid scrolls. `Ctrl`+mouse wheel, `+` and `−` change the
  size too, and `0` (or double-clicking the slider) goes back to Fit. Selecting a
  channel with the keyboard scrolls it into view.

## Fullscreen

`F`, double-clicking a channel, or its fullscreen button fills the News Center
window with that channel; the window keeps its size and position. Move the
mouse to the top edge to bring back the title bar, press `1`–`9` or `←` `→` to
switch channels, and press `Esc` to return to the grid. Meters are hidden in
fullscreen.

## A channel in its own window

Point at a channel and press its **own window** button (next to fullscreen), or
select it and press `D`: the channel leaves the grid for a window of its own,
which you can put anywhere – on another monitor, beside other apps or on top of
them – and size as you like. The window has the channel's **M**, **S** and volume
controls, and the round button in its middle makes it the only channel you hear.
Its sound follows the same rules as the grid, both ways: muting, soloing or
"hear only this" in either window changes both.

- The **pin** (`T`) keeps the window on top of other windows.
- `F`, double-clicking the picture, or the fullscreen button fills the window's
  monitor with the channel; `Esc` brings the window back.
- The window's **back** button (`D`), or closing the window, puts the channel
  back in the grid.
- When the channel goes off air its window closes, and it opens again when the
  channel is back on air. After a restart, channels that were in their own
  windows open in them again, where you left them (and pinned if they were).
- Closing News Center closes these windows too. In the channel manager such a
  channel says *in its own window*, and watching it from the Knesset view brings
  its window forward.

In a channel's window, `M`, `S`, `Enter`, `↑` `↓`, `V` and `R` work as in the
grid.

## Keyboard

| Key | Action |
| --- | --- |
| `1`–`9`, `←` `→` | Select a channel |
| `Enter` | Spotlight + solo the selected channel; again to go back to the grid |
| `M` | Mute or unmute the selected channel |
| `S` | Solo the selected channel |
| `Shift`+`S` | Solo only the selected channel |
| `↑` `↓` | Volume of the selected channel |
| `F` | Fill the window with the selected channel |
| `D` | Put the selected channel in its own window (in that window: back to the grid) |
| `T` | In a channel's own window: keep it on top of other windows |
| `P` | Spotlight the selected channel |
| `G` | Switch between Grid and Spotlight |
| `+` `−`, `Ctrl`+wheel | Bigger or smaller tiles |
| `0` | Fit all tiles on screen |
| `V` | Hide or show the selected channel's meter |
| `Shift`+`V` | Hide or show every meter |
| `R` | Reload the selected channel |
| `N` | Show or hide the news |
| `K` | Open or close the Knesset view (in it: `F5` refreshes, `Esc` closes the details, then the view) |
| `E` | Open or close the elections view (in it: `F5` refreshes, `Esc` closes the details, then the view) |
| `F5` | Refresh everything |
| `C` | Channel manager |
| `Esc` | Leave fullscreen, close panels, put back a channel you're dragging |

## Managing channels

Open **Channels** to add, edit, reorder (drag, or `Alt`+`↑`/`↓`), switch off and
remove channels. A channel can be:

- a **live stream**: paste an HLS address (`.m3u8`), an embed `<iframe>` code, or
  a `watch.knesset.tv` link, and the stream address is extracted automatically.
  **Test stream** checks it before you save.
- a **web page with its own player**: it plays inside its tile, and News Center shows
  just the page's video player when it can find it.

Removed built-in and Knesset channels don't come back by themselves; **Reset**
restores the built-in list. **Export** and **Import** save and restore the
channel list as JSON. To ship a channel with the project, add it to
`app/channels.js`; to ship a news source, add it to `app/news.js`. The manager's
**News sources** tab works the same way for the News panel.

## Project layout

| Path | Contents |
| --- | --- |
| `NewsCenter.exe` | The app window (built from `host/`) |
| `app/` | The dashboard: `index.html`, `styles.css`, `app.js`, `channels.js` (built-in channels), `news.js` (built-in news sources) |
| `app/knesset.js`, `app/knesset-guide.js`, `app/knesset.css` | The Knesset view, its Hebrew guide (glossary, bill stages, links) and its styles; the Android app's Knesset tab uses the same three files |
| `app/elections.js`, `app/elections-data.js`, `app/elections.css` | The elections view, the code that reads its sources (shared with GitHub's daily job), and its styles; the Android app's Elections tab uses the same three files |
| `app/page-helper.js` | Runs inside web-page channels (sound, player-only view, meter) |
| `host/src/` | C# source of the windows: `MainForm.cs` (the main window), `ChannelWindow.cs` (a channel's own window) |
| `host/build.cmd` | Rebuilds `NewsCenter.exe`; downloads the C# compiler and WebView2 SDK from nuget.org on first use |
| `host/make-icon.mjs` | Regenerates `host/NewsCenter.ico` from `app/icon.svg` (needs Node.js) |

Changes in `app/` take effect the next time News Center starts; changes in `host/`
need `host\build.cmd`.

[hls.js](https://github.com/video-dev/hls.js) 1.7.4 (Apache-2.0) is included in
`app/vendor`.

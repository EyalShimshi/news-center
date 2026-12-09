/*
 * News Center's world elections view: every country's national elections in plain Hebrew – the
 * coming ones with a countdown, the latest ones with their results, a calendar, the news, and a
 * short guide. The list comes from elections-data.js (Wikipedia's election calendars, linked
 * through Wikipedia and Wikidata): the copy GitHub publishes every day, else one built here, else
 * the last one saved on this device. See docs/elections-data.md. The Windows dashboard (app.js)
 * and the Android app's elections screen (android/app/src/main/assets/elections/android.js) create
 * it with NewsCenterElections(api):
 *   fetchText(url) → Promise<{ ok, status, text }>, isBlocked(url), showToast(message),
 *   onToggle(open), and optionally embedded (the view is the whole page and never closes) and
 *   onBackState(canGoBack).
 */
(() => {
  'use strict';

  const DATA = window.NewsCenterElectionsData;
  const STORAGE_KEY = 'newscenter.elections.v1';
  const SAVED_KEY = 'newscenter.elections.list.v1';
  // The published list is asked for again after this long (a refresh asks at once).
  const CHECK_MS = 3 * 60 * 60 * 1000;
  const NEWS_TTL = 20 * 60 * 1000;
  const ARTICLE_TTL = 6 * 60 * 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  // The news page follows the elections from three weeks ago to six weeks ahead, the nearest
  // first; each shows a few headlines, with English ones added when there are few in Hebrew.
  const NEWS_PAST_DAYS = 21;
  const NEWS_AHEAD_DAYS = 45;
  const NEWS_PLACES = 16;
  const NEWS_PER_ELECTION = 4;
  const NEWS_MIN_HEBREW_EACH = 2;
  // One election's details add English headlines when there are fewer Hebrew ones than this.
  const ELECTION_MIN_HEBREW = 4;
  const SUMMARY_CHARS = 1400;

  const TABS = [
    ['coming', 'הקרובות'],
    ['recent', 'לאחרונה'],
    ['calendar', 'לוח שנה'],
    ['news', 'חדשות'],
    ['guide', 'מדריך'],
  ];

  const MAIN_KINDS = ['president', 'parliament', 'referendum'];
  const FILTERS = [
    ['all', 'הכול', () => true],
    ['president', 'נשיאות', entry => entry.kinds.includes('president')],
    ['parliament', 'פרלמנט', entry => entry.kinds.includes('parliament')],
    ['referendum', 'משאלי עם', entry => entry.kinds.includes('referendum')],
    ['other', 'אחרות', entry => !entry.kinds.some(kind => MAIN_KINDS.includes(kind))],
  ];

  const WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

  // Offices a row leaves out, because its title already says them ("בחירות לנשיאות" – "נשיא").
  const PLAIN_OFFICES = new Set(['נשיא', 'סגן נשיא', 'הפרלמנט', 'משאל עם']);

  const TERMS = [
    ['בחירות לנשיאות', 'הציבור בוחר את נשיא המדינה. בחלק מהמדינות הנשיא עומד בראש השלטון (כמו בארצות הברית ובצרפת), ובאחרות תפקידו בעיקר ייצוגי.'],
    ['בחירות לפרלמנט', 'הציבור בוחר את בית המחוקקים. בשיטה פרלמנטרית, כמו בישראל, הרוב בפרלמנט קובע מי ירכיב את הממשלה.'],
    ['בחירות לנשיאות ולפרלמנט', 'שתי ההצבעות באותו יום, ולכן הן נקראות לפעמים "בחירות כלליות".'],
    ['משאל עם', 'הציבור מכריע ישירות בשאלה אחת, למשל שינוי בחוקה או עצמאות. בשווייץ יש כמה משאלי עם בכל שנה.'],
    ['בחירות עקיפות', 'לא הציבור מצביע, אלא הפרלמנט או אספה של נציגים. כך נבחרים למשל נשיא גרמניה ונשיא הודו.'],
    ['סיבוב שני', 'כשאף מועמד לא קיבל רוב בסיבוב הראשון, שני המובילים מתמודדים שוב, בדרך כלל כמה שבועות אחריו.'],
    ['מועד משוער', 'המועד עוד לא נקבע סופית: ידוע רק החודש, או שנקבע רק מועד אחרון לבחירות.'],
    ['עוד לא נקבע מועד', 'בחירות שאמורות להתקיים השנה או בשנה הבאה, אבל התאריך שלהן עוד לא פורסם.'],
    ['בלי הכרה מלאה', 'מקום שאינו חבר באו״ם ושרוב המדינות לא מכירות בו, כמו צפון קפריסין וטרנסניסטריה. בלוח של ויקיפדיה הוא כתוב בנטוי.'],
    ['בחירות מוקדמות', 'בחירות לפני המועד הקבוע, למשל אחרי שהפרלמנט התפזר או שהממשלה נפלה.'],
  ];

  /* ---------- Small helpers ---------- */

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value == null || value === false) continue;
        if (key === 'class') el.className = value;
        else if (key === 'text') el.textContent = value;
        else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
        else if (key === 'style') el.style.cssText = value;
        else el.setAttribute(key, value === true ? '' : value);
      }
    }
    return fill(el, ...children);
  }

  // Adds children the way h() does: nested lists flattened, and null, false and '' left out (the
  // DOM's own append would write them out as text).
  function fill(el, ...children) {
    for (const child of children.flat(Infinity)) {
      if (child == null || child === false || child === '') continue;
      el.append(child instanceof Node ? child : String(child));
    }
    return el;
  }

  const icon = (name, cls = 'icon') => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', cls);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', `#${name}`);
    svg.append(use);
    return svg;
  };

  const clean = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
  const isWebAddress = url => /^https?:\/\/[^\s]+$/i.test(String(url || ''));
  const english = text => h('bdi', { dir: 'ltr', lang: 'en' }, text);

  function count(n, one, many, two = '') {
    if (n === 1) return one;
    if (n === 2 && two) return two;
    return `${n} ${many}`;
  }

  /* ---------- Dates ---------- */

  const fullDayFormat = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const rowDayFormat = new Intl.DateTimeFormat('he-IL', { weekday: 'short', day: 'numeric', month: 'long' });
  const dayMonthFormat = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long' });
  const monthNameFormat = new Intl.DateTimeFormat('he-IL', { month: 'long' });
  const monthFormat = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' });
  const stampFormat = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const hebrewParts = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });

  const fromKey = key => {
    const [y, m, d] = String(key).split('-').map(Number);
    return new Date(y, m - 1, d || 1);
  };
  const startOfDay = date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const sameDay = (a, b) => a && b && startOfDay(a).getTime() === startOfDay(b).getTime();
  const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  const daysUntil = (key, now) => Math.round((fromKey(key) - startOfDay(now)) / DAY_MS);

  const LETTERS = [[400, 'ת'], [300, 'ש'], [200, 'ר'], [100, 'ק'], [90, 'צ'], [80, 'פ'], [70, 'ע'], [60, 'ס'], [50, 'נ'], [40, 'מ'], [30, 'ל'], [20, 'כ'], [10, 'י'], [9, 'ט'], [8, 'ח'], [7, 'ז'], [6, 'ו'], [5, 'ה'], [4, 'ד'], [3, 'ג'], [2, 'ב'], [1, 'א']];

  function hebrewNumber(number) {
    let n = number % 1000;
    let text = '';
    for (const [value, letter] of LETTERS) {
      while (n >= value) {
        if (n === 15 || n === 16) {
          text += n === 15 ? 'טו' : 'טז';
          n = 0;
          break;
        }
        text += letter;
        n -= value;
      }
    }
    return text.length > 1 ? `${text.slice(0, -1)}״${text.slice(-1)}` : `${text}׳`;
  }

  function hebrewOf(date) {
    try {
      const parts = Object.fromEntries(hebrewParts.formatToParts(date).map(part => [part.type, part.value]));
      return { day: Number(parts.day), month: parts.month, year: Number(parts.year) };
    } catch {
      return null;
    }
  }

  // "ח׳ בכסלו תשפ״ז"
  function hebrewDate(date) {
    const parts = hebrewOf(date);
    return parts ? `${hebrewNumber(parts.day)} ב${parts.month} ${hebrewNumber(parts.year)}` : '';
  }

  // The Hebrew months a Gregorian month spans: "חשון–כסלו תשפ״ז".
  function hebrewMonthRange(year, month) {
    const seen = [];
    for (let day = new Date(year, month, 1); day.getMonth() === month; day = new Date(year, month, day.getDate() + 1)) {
      const parts = hebrewOf(day);
      if (parts && !seen.some(item => item.month === parts.month && item.year === parts.year)) seen.push(parts);
    }
    if (!seen.length) return '';
    const years = [...new Set(seen.map(item => item.year))];
    if (years.length === 1) return `${seen.map(item => item.month).join('–')} ${hebrewNumber(years[0])}`;
    return seen.map(item => `${item.month} ${hebrewNumber(item.year)}`).join(' – ');
  }

  // "יום רביעי, 16 בדצמבר 2026", "3–8 במרץ 2027", "אפריל 2027 (היום עוד לא נקבע)".
  function whenText(entry) {
    if (!entry.start) return `${entry.year}, המועד עוד לא נקבע`;
    const start = fromKey(entry.start);
    const end = fromKey(entry.end || entry.start);
    if (entry.precision === 'month') return `${monthFormat.format(start)} (היום עוד לא נקבע)`;
    if (!entry.end || entry.end === entry.start) return fullDayFormat.format(start);
    if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) return `${start.getDate()}–${end.getDate()} ב${monthNameFormat.format(start)} ${start.getFullYear()}`;
    return `${dayMonthFormat.format(start)} – ${dayMonthFormat.format(end)} ${end.getFullYear()}`;
  }

  // "יום ד׳, 16 בדצמבר", "3–8 במרץ", "במהלך אפריל".
  function shortWhen(entry) {
    if (!entry.start) return String(entry.year);
    const start = fromKey(entry.start);
    if (entry.precision === 'month') return `במהלך ${monthNameFormat.format(start)}`;
    if (entry.end && entry.end !== entry.start) {
      const end = fromKey(entry.end);
      return start.getMonth() === end.getMonth() ? `${start.getDate()}–${end.getDate()} ב${monthNameFormat.format(start)}` : `${dayMonthFormat.format(start)} – ${dayMonthFormat.format(end)}`;
    }
    return rowDayFormat.format(start);
  }

  function relative(days) {
    const abs = Math.abs(days);
    if (abs === 1) return days > 0 ? 'מחר' : 'אתמול';
    let amount;
    if (abs < 14) amount = abs === 2 ? 'יומיים' : `${abs} ימים`;
    else if (abs < 60) {
      const weeks = Math.round(abs / 7);
      amount = weeks === 2 ? 'שבועיים' : `${weeks} שבועות`;
    } else if (abs < 365) {
      const months = Math.round(abs / 30.44);
      amount = months === 2 ? 'חודשיים' : `${months} חודשים`;
    } else {
      const years = Math.round(abs / 365.25);
      amount = years === 1 ? 'שנה' : years === 2 ? 'שנתיים' : `${years} שנים`;
    }
    return days > 0 ? `בעוד ${amount}` : `לפני ${amount}`;
  }

  // How far an election is from today: { text, tone } with tone now, soon (a week), later or past.
  function countdown(entry, now) {
    if (!entry.start) return null;
    const today = startOfDay(now);
    const start = fromKey(entry.start);
    const end = fromKey(entry.end || entry.start);
    if (entry.precision === 'month') {
      if (end < today) return { text: 'הסתיים', tone: 'past' };
      if (start <= today) return { text: 'החודש', tone: 'soon' };
      return { text: `בעוד כ־${relative(Math.round((start - today) / DAY_MS)).replace(/^בעוד /, '')}`, tone: 'later' };
    }
    if (today >= start && today <= end) return { text: end > start ? 'מתקיימות עכשיו' : 'היום', tone: 'now' };
    if (start > today) {
      const days = Math.round((start - today) / DAY_MS);
      return { text: relative(days), tone: days <= 7 ? 'soon' : 'later' };
    }
    return { text: relative(-Math.round((today - end) / DAY_MS)), tone: 'past' };
  }

  function ago(iso, now) {
    const date = new Date(iso);
    const minutes = Math.round((now - date) / 60000);
    if (Number.isNaN(minutes)) return '';
    if (minutes < 60) return minutes <= 1 ? 'עכשיו' : `לפני ${minutes} דקות`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours === 1 ? 'לפני שעה' : hours === 2 ? 'לפני שעתיים' : `לפני ${hours} שעות`;
    const days = Math.round(hours / 24);
    if (days < 7) return days === 1 ? 'אתמול' : days === 2 ? 'לפני יומיים' : `לפני ${days} ימים`;
    return dayMonthFormat.format(date);
  }

  const normalize = text => clean(String(text || '')).toLowerCase().replace(/["'״׳`]/g, '');

  /* ---------- The view ---------- */

  window.NewsCenterElections = function createElectionsView(api) {
    const isBlocked = typeof api.isBlocked === 'function' ? api.isBlocked : () => false;
    const cache = new Map();
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {};
    } catch {
      saved = {};
    }
    const view = {
      open: false,
      tab: TABS.some(([id]) => id === saved.tab) ? saved.tab : 'coming',
      filter: 'all',
      search: '',
      calMonth: null,
      calDay: null,
      calFocus: false,
      list: null,
      loading: null,
      renderToken: 0,
    };

    /* Data */

    async function getJson(url) {
      const result = await api.fetchText(url);
      if (!result.ok) throw new Error(`השרת ענה ${result.status}`);
      try {
        return JSON.parse(result.text);
      } catch {
        throw new Error('התשובה לא הייתה תקינה');
      }
    }

    // Each answer is kept for `ttl`; a failed request is forgotten so the next try asks again.
    function cached(key, ttl, load, force = false) {
      const entry = cache.get(key);
      if (!force && entry && Date.now() - entry.time < ttl) return entry.promise;
      const promise = load();
      cache.set(key, { time: Date.now(), promise });
      promise.catch(() => {
        if (cache.get(key)?.promise === promise) cache.delete(key);
      });
      return promise;
    }

    function readSaved() {
      try {
        const box = JSON.parse(localStorage.getItem(SAVED_KEY) || 'null');
        return box && box.data && box.data.version === DATA.VERSION && Array.isArray(box.data.entries) ? box : null;
      } catch {
        return null;
      }
    }

    function writeSaved(data, source) {
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify({ savedAt: Date.now(), source, data }));
      } catch {
        // A full storage only means the next start asks again.
      }
    }

    async function fetchPublished() {
      const data = await getJson(DATA.DATA_URL);
      const problems = DATA.validate(data);
      if (problems.length) throw new Error(problems[0]);
      return data;
    }

    // The list: the copy GitHub publishes each day, else one built here from Wikipedia, else the
    // last one saved on this device (shown as such). A saved list from the last few hours is used
    // as it is.
    function loadList(force = false) {
      if (!force && view.list && Date.now() - view.list.checked < CHECK_MS) return Promise.resolve(view.list);
      if (view.loading) return view.loading;
      view.loading = (async () => {
        const now = new Date();
        const box = readSaved();
        if (!force && box && box.source !== 'saved' && Date.now() - box.savedAt < CHECK_MS && DATA.isFresh(box.data, now)) {
          view.list = { data: box.data, source: box.source, checked: box.savedAt };
          return view.list;
        }
        let data = null;
        let source = '';
        let failure = null;
        try {
          const published = await fetchPublished();
          if (DATA.isFresh(published, now)) {
            data = published;
            source = 'published';
          }
        } catch {
          // Not published yet, or not reachable: the list is built here instead.
        }
        if (!data) {
          try {
            data = await DATA.buildElections({ fetchText: api.fetchText, now });
            source = 'built';
          } catch (error) {
            failure = error;
          }
        }
        if (data) {
          writeSaved(data, source);
        } else if (box) {
          data = box.data;
          source = 'saved';
        } else {
          throw failure || new Error('לא הצלחתי לקבל את לוח הבחירות');
        }
        view.list = { data, source, checked: Date.now() };
        return view.list;
      })().finally(() => {
        view.loading = null;
      });
      return view.loading;
    }

    const newsItems = (url, force) => cached(`news|${url}`, NEWS_TTL, async () => {
      const result = await api.fetchText(url);
      if (!result.ok) throw new Error(`Google News ענה ${result.status}`);
      return DATA.parseNews(result.text, isBlocked).filter(item => isWebAddress(item.link));
    }, force);

    // An election's article (the Hebrew one when there is one), its opening paragraphs.
    function loadSummary(entry) {
      const article = entry.articles.find(item => !item.missing);
      if (!article) return Promise.resolve(null);
      const lang = article.he ? 'he' : 'en';
      const title = article.he || article.title;
      return cached(`summary|${lang}|${title}`, ARTICLE_TTL, async () => {
        const data = await getJson(DATA.summaryUrl(title, lang));
        const page = data.query && Array.isArray(data.query.pages) ? data.query.pages[0] : null;
        return page && page.extract ? { lang, title: page.title, text: page.extract } : null;
      });
    }

    function loadPolling(entry) {
      const article = entry.articles.find(item => !item.missing);
      if (!article) return Promise.resolve(null);
      const title = DATA.pollingTitle(article.title);
      return cached(`polls|${title}`, ARTICLE_TTL, async () => {
        const data = await getJson(DATA.existsUrl(title));
        const page = data.query && Array.isArray(data.query.pages) ? data.query.pages[0] : null;
        return page && !page.missing && !page.invalid ? page.title : null;
      });
    }

    // Each election once per headline, newest first.
    function uniqueNews(rows) {
      const seen = new Set();
      return rows.filter(row => {
        const key = normalize(row.item.title);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).sort((a, b) => String(b.item.date || '').localeCompare(String(a.item.date || '')));
    }

    async function electionNews(entry) {
      const he = DATA.newsSearch(entry, 'he');
      const heItems = await newsItems(he.url).catch(() => null);
      const hebrew = heItems ? uniqueNews(heItems.filter(item => DATA.newsFor(item, [entry], 'he')).map(item => ({ item, entry }))).slice(0, 8) : [];
      if (hebrew.length >= ELECTION_MIN_HEBREW) return { hebrew, english: [], pages: [he.page] };
      const en = DATA.newsSearch(entry, 'en');
      const enItems = await newsItems(en.url).catch(() => null);
      if (!heItems && !enItems) throw new Error('Google News לא ענה');
      const englishRows = enItems ? uniqueNews(enItems.filter(item => DATA.newsFor(item, [entry], 'en')).map(item => ({ item, entry }))).slice(0, 8) : [];
      return { hebrew, english: englishRows, pages: [he.page, en.page] };
    }

    /* Shell */

    const root = h('section', { id: 'elections', class: 'kn el', dir: 'rtl', lang: 'he', 'aria-label': 'בחירות בעולם', hidden: true });
    const subtitle = h('p', { class: 'kn-sub' }, 'טוען…');
    const tabList = h('nav', { class: 'kn-tabs', role: 'tablist', 'aria-label': 'נושאים' });
    // Keyboard hints only where there's a keyboard; embedded (Android), the view never closes.
    const keys = text => (api.embedded ? '' : ` (${text})`);
    const refreshButton = h('button', { type: 'button', class: 'icon-btn refresh', title: `רענון${keys('F5')}`, onclick: () => refresh() }, icon('i-reload'));
    const closeButton = api.embedded ? null : h('button', { type: 'button', class: 'icon-btn', title: 'חזרה לערוצים (E או Esc)', onclick: () => setOpen(false) }, icon('i-close'));
    const main = h('div', { class: 'kn-main', tabindex: '-1' });
    const detail = h('aside', { class: 'kn-detail', hidden: true, 'aria-label': 'פרטים' });
    root.append(
      h('header', { class: 'kn-header' },
        h('div', { class: 'kn-title' }, icon('i-ballot', 'icon kn-logo'), h('div', null, h('h2', null, 'בחירות בעולם'), subtitle)),
        tabList,
        h('div', { class: 'kn-actions' }, refreshButton, closeButton)),
      h('div', { class: 'kn-body' }, main, detail));

    for (const [id, label] of TABS) {
      tabList.append(h('button', {
        type: 'button', role: 'tab', class: 'kn-tab', 'data-tab': id, 'aria-selected': String(id === view.tab),
        onclick: () => setTab(id),
      }, label));
    }

    // Tells the host whether its back gesture has something here to close.
    let backState = false;
    function notifyBack() {
      const value = !detail.hidden;
      if (value === backState) return;
      backState = value;
      if (typeof api.onBackState === 'function') api.onBackState(value);
    }

    function setOpen(open) {
      if (view.open === open) return;
      view.open = open;
      root.hidden = !open;
      document.body.classList.toggle('elections-open', open);
      api.onToggle(open);
      if (open) {
        render();
        main.focus({ preventScroll: true });
      } else {
        closeDetail();
      }
    }

    function setTab(tab) {
      view.tab = tab;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ tab }));
      } catch {
        // Saving the tab is only a convenience.
      }
      for (const tabButton of tabList.children) tabButton.setAttribute('aria-selected', String(tabButton.dataset.tab === tab));
      closeDetail();
      main.scrollTop = 0;
      render();
    }

    function refresh() {
      if (!view.open) return;
      cache.clear();
      render({ force: true });
    }

    // Back after a long while (another app, or a day later): the list catches up.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && view.open && view.list && Date.now() - view.list.checked > CHECK_MS) render({ quiet: true });
    });

    function sourceText(list) {
      const stamp = list.data.generated ? stampFormat.format(new Date(list.data.generated)) : '';
      if (list.source === 'saved') return `הלוח השמור מ־${stamp}`;
      if (list.source === 'built') return `עודכן עכשיו מוויקיפדיה`;
      return `עודכן ב־${stamp}`;
    }

    function renderSubtitle() {
      const list = view.list;
      if (!list) return;
      const now = new Date();
      const today = DATA.dayKey(now);
      const next = list.data.entries.find(entry => entry.start && entry.precision === 'day' && (entry.end || entry.start) >= today);
      const left = next ? countdown(next, now) : null;
      subtitle.textContent = [next ? `הבאות: ${next.country.name}, ${left ? left.text : shortWhen(next)}` : '', sourceText(list)].filter(Boolean).join(' · ');
    }

    // Renders the current tab; a newer render makes an older one's late answers go nowhere.
    async function render({ force = false, quiet = false } = {}) {
      const token = ++view.renderToken;
      if (!quiet) main.replaceChildren(loading('טוען את לוח הבחירות…'));
      refreshButton.classList.add('is-busy');
      try {
        const content = await RENDERERS[view.tab](force);
        if (token !== view.renderToken) return;
        const scroll = main.scrollTop;
        main.replaceChildren(content);
        if (quiet) main.scrollTop = scroll;
      } catch (error) {
        if (token !== view.renderToken) return;
        // A quiet redraw keeps what's shown, unless that is still the loading message.
        if (!quiet || main.querySelector(':scope > .kn-loading')) main.replaceChildren(problem(error, () => render({ force: true })));
      } finally {
        if (token === view.renderToken) {
          refreshButton.classList.remove('is-busy');
          renderSubtitle();
        }
      }
    }

    const loading = text => h('div', { class: 'kn-loading' }, h('div', { class: 'spinner' }), h('p', null, text));

    function problem(error, retry) {
      return h('div', { class: 'kn-problem' },
        h('p', null, 'לא הצלחתי לקבל את לוח הבחירות.'),
        h('p', { class: 'muted' }, error && error.message ? error.message : ''),
        h('p', { class: 'muted' }, 'כדאי לבדוק את החיבור לאינטרנט.'),
        retry ? h('button', { type: 'button', class: 'btn primary small', onclick: retry }, 'לנסות שוב') : null);
    }

    const section = (title, ...children) => h('section', { class: 'kn-section' }, title ? h('h3', null, title) : null, ...children);
    const empty = text => h('p', { class: 'kn-empty' }, text);
    const badge = (text, tone = '', title = null) => h('span', { class: `kn-badge${tone ? ` ${tone}` : ''}`, title }, text);
    const explain = text => h('p', { class: 'kn-explain' }, text);

    function externalLink(href, label, cls = 'kn-link') {
      if (!isWebAddress(href) || isBlocked(href)) return null;
      return h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer', title: 'נפתח בדפדפן' }, label, icon('i-external', 'icon tiny'));
    }

    // A flag from Wikimedia Commons; if it doesn't load, Commons is asked by the file's name (it
    // may have been renamed), and then the place's letters stand in.
    function flag(country, size = 'small') {
      const stand = () => h('span', { class: `el-flag ${size} none`, 'aria-hidden': 'true' }, country && country.iso ? country.iso : '');
      const url = DATA.flagUrl(country);
      if (!url) return stand();
      const img = h('img', { class: `el-flag ${size}`, src: url, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
      let retried = false;
      img.addEventListener('error', () => {
        const fallback = DATA.flagFallbackUrl(country);
        if (!retried && fallback && fallback !== img.src) {
          retried = true;
          img.src = fallback;
        } else {
          img.replaceWith(stand());
        }
      });
      return img;
    }

    function matchesSearch(entry) {
      const query = normalize(view.search);
      if (!query) return true;
      const words = DATA.describe(entry);
      return normalize([entry.country.name, entry.country.en, entry.countryText, entry.office, words.title, words.office].join(' ')).includes(query);
    }

    function badges(entry) {
      return [
        entry.approx && entry.start ? badge('מועד משוער', 'warn', 'המועד עוד לא נקבע סופית') : null,
        entry.disputed ? badge('בלי הכרה מלאה', 'muted', 'מקום שאינו חבר באו״ם ושרוב המדינות לא מכירות בו') : null,
      ];
    }

    function winnersText(entry) {
      const names = (entry.winners || []).map(winner => winner.name).filter(Boolean);
      if (!names.length) return '';
      return `${names.length === 1 ? 'הזוכה' : 'הזוכים'}: ${names.join(', ')}`;
    }

    // The row's second line: the office when it says more than the title ("הסנאט", not "נשיא"
    // under "בחירות לנשיאות"), the round, indirect elections and the winners.
    function rowDetails(entry, words, past) {
      const office = words.office ? (PLAIN_OFFICES.has(words.office) ? null : words.office) : (entry.office ? english(entry.office) : null);
      const result = past ? winnersText(entry) : '';
      const parts = [office, words.round || null, entry.indirect ? 'בחירות עקיפות' : null, result ? h('span', { class: 'el-result' }, result) : null].filter(Boolean);
      return parts.flatMap((part, index) => (index ? [' · ', part] : [part]));
    }

    function row(entry, now, { past = false } = {}) {
      const words = DATA.describe(entry);
      const left = countdown(entry, now);
      const details = rowDetails(entry, words, past);
      return h('li', null, h('button', { type: 'button', class: 'el-row', 'data-id': entry.id, onclick: () => openElection(entry) },
        flag(entry.country),
        h('span', { class: 'el-row-main' },
          h('span', { class: 'el-row-title' }, h('strong', null, entry.country.name), h('span', { class: 'el-kind' }, words.title)),
          details.length ? h('span', { class: 'el-row-sub' }, details) : null,
          h('span', { class: 'el-row-badges' }, badges(entry))),
        h('span', { class: 'el-row-when' }, h('b', null, shortWhen(entry)), left ? h('span', { class: `el-left ${left.tone}` }, left.text) : null)));
    }

    function nextCard(entry, now) {
      const words = DATA.describe(entry);
      const left = countdown(entry, now);
      return h('button', { type: 'button', class: 'el-next-card', 'data-id': entry.id, onclick: () => openElection(entry) },
        h('span', { class: 'el-next-top' }, flag(entry.country, 'big'), left ? h('span', { class: `el-left big ${left.tone}` }, left.text) : null),
        h('strong', { class: 'el-next-country' }, entry.country.name),
        h('span', { class: 'el-next-kind' }, [words.title, words.round].filter(Boolean).join(' · ')),
        h('span', { class: 'el-next-when muted' }, shortWhen(entry)));
    }

    // Elections by month: [['2026-12', entries], …].
    function byMonth(entries) {
      const groups = new Map();
      for (const entry of entries) {
        const key = entry.start.slice(0, 7);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(entry);
      }
      return [...groups.entries()];
    }

    function monthGroup(key, entries, now, options) {
      const date = fromKey(`${key}-01`);
      const current = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
      return h('section', { class: 'el-month' },
        h('h3', null, monthFormat.format(date), current ? badge('החודש') : null, h('span', { class: 'muted el-month-count' }, String(entries.length))),
        h('ul', { class: 'el-list' }, entries.map(entry => row(entry, now, options))));
    }

    function sourcesNote(list) {
      return h('p', { class: 'kn-note muted el-sources' },
        `${sourceText(list)}. התאריכים מלוח הבחירות של ויקיפדיה, שמתנדבים מעדכנים לפי ההודעות הרשמיות, ועשויים להשתנות. `,
        externalLink(DATA.calendarUrl(new Date().getFullYear()), 'הלוח בוויקיפדיה'));
    }

    function staleNote(list) {
      if (list.source !== 'saved') return null;
      return explain(`לא הצלחתי לעדכן את לוח הבחירות, אז מוצג הלוח ששמרתי ב־${stampFormat.format(new Date(list.data.generated))}. בחירות שנקבעו מאז לא מופיעות בו.`);
    }

    /* Detail pane */

    async function openDetail(title, build) {
      detail.hidden = false;
      root.classList.add('has-detail');
      notifyBack();
      const body = h('div', { class: 'kn-detail-body' }, loading('טוען…'));
      detail.replaceChildren(
        h('header', { class: 'kn-detail-header' },
          h('h3', null, title),
          h('button', { type: 'button', class: 'icon-btn', title: `סגירה${keys('Esc')}`, onclick: closeDetail }, icon('i-close'))),
        body);
      const token = (detail.token = (detail.token || 0) + 1);
      try {
        const content = await build();
        if (detail.token === token) body.replaceChildren(content);
      } catch (error) {
        if (detail.token === token) body.replaceChildren(problem(error));
      }
      detail.scrollTop = 0;
    }

    function closeDetail() {
      detail.hidden = true;
      detail.token = (detail.token || 0) + 1;
      root.classList.remove('has-detail');
      notifyBack();
    }

    function summaryView(summary) {
      if (!summary) return [empty('אין עדיין ערך בוויקיפדיה על הבחירות האלה.')];
      const paragraphs = [];
      let total = 0;
      for (const paragraph of summary.text.split(/\n+/).map(clean).filter(Boolean)) {
        if (total && total + paragraph.length > SUMMARY_CHARS) break;
        paragraphs.push(paragraph);
        total += paragraph.length;
      }
      const inEnglish = summary.lang === 'en';
      return [
        h('p', { class: 'kn-note muted' }, inEnglish ? 'מוויקיפדיה באנגלית (אין עדיין ערך בעברית):' : 'מוויקיפדיה:'),
        h('div', { class: `el-summary${inEnglish ? ' is-en' : ''}`, lang: inEnglish ? 'en' : 'he', dir: inEnglish ? 'ltr' : 'rtl' }, paragraphs.map(paragraph => h('p', null, paragraph))),
        h('p', { class: 'kn-note' }, externalLink(DATA.articleUrl(summary.title, summary.lang), 'להמשך הערך בוויקיפדיה')),
      ];
    }

    function newsList(rows, now, lang) {
      return h('ul', { class: `el-news${lang === 'en' ? ' is-en' : ''}` }, rows.map(({ item, entry }) => h('li', { class: 'el-news-item' },
        h('a', { class: 'el-news-link', href: item.link, target: '_blank', rel: 'noopener noreferrer', lang: lang === 'en' ? 'en' : null, dir: lang === 'en' ? 'ltr' : null }, item.title),
        h('span', { class: 'el-news-meta' },
          entry ? h('span', { class: 'el-news-place' }, flag(entry.country, 'tiny'), entry.country.name) : null,
          item.source ? h('bdi', null, item.source) : null,
          item.date ? h('span', null, ago(item.date, now)) : null))));
    }

    function openElection(entry) {
      const words = DATA.describe(entry);
      openDetail(`${entry.country.name} · ${words.title}`, async () => {
        const now = new Date();
        const left = countdown(entry, now);
        const article = entry.articles.find(item => !item.missing) || null;
        const hebrew = entry.start && entry.precision === 'day' ? hebrewDate(fromKey(entry.start)) : '';
        const facts = h('dl', { class: 'el-facts' },
          h('dt', null, 'מתי'),
          h('dd', null, whenText(entry), hebrew ? h('span', { class: 'muted' }, ` · ${hebrew}`) : null, left ? h('span', { class: `el-left ${left.tone}` }, left.text) : null),
          h('dt', null, 'מה בוחרים'),
          h('dd', null, words.office || (entry.office ? english(entry.office) : words.title), words.round ? ` · ${words.round}` : null,
            words.office && entry.office ? h('span', { class: 'muted el-office-en', dir: 'ltr', lang: 'en' }, entry.office) : null),
          entry.winners && entry.winners.length ? [h('dt', null, entry.winners.length === 1 ? 'הזוכה' : 'הזוכים'), h('dd', null, entry.winners.map(winner => winner.name).join(', '))] : null);
        const notes = [
          entry.approx && entry.start ? explain(entry.precision === 'month' ? 'המועד משוער: ידוע החודש, אבל היום עוד לא נקבע.' : 'המועד משוער: ייתכן שזה רק המועד האחרון לבחירות, או שהוא עוד לא נקבע סופית.') : null,
          !entry.start ? explain('המועד של הבחירות האלה עוד לא נקבע. הן יופיעו בלוח עם התאריך ברגע שיפורסם.') : null,
          entry.indirect ? explain('בחירות עקיפות: לא הציבור מצביע, אלא הפרלמנט או אספה של נציגים.') : null,
          entry.round === 2 ? explain('סיבוב שני: מתקיים כשאף מועמד לא קיבל רוב בסיבוב הראשון. שני המובילים מתמודדים שוב.') : null,
          entry.disputed ? explain('המקום הזה אינו חבר באו״ם ורוב המדינות לא מכירות בו, ולכן בלוח של ויקיפדיה הוא כתוב בנטוי.') : null,
        ];
        const about = h('div', { class: 'el-about' }, h('p', { class: 'muted' }, 'טוען מוויקיפדיה…'));
        const news = h('div', { class: 'el-detail-news' }, h('p', { class: 'muted' }, 'טוען חדשות…'));
        const links = h('ul', { class: 'kn-docs el-links' },
          article && article.he ? h('li', null, externalLink(DATA.articleUrl(article.he, 'he'), 'הערך בוויקיפדיה')) : null,
          article ? h('li', null, externalLink(DATA.articleUrl(article.title, 'en'), 'הערך בוויקיפדיה באנגלית')) : null,
          entry.countryPage ? h('li', null, externalLink(DATA.articleUrl(entry.countryPage, 'en'), 'כל הבחירות במקום הזה (ויקיפדיה באנגלית)')) : null,
          h('li', null, externalLink(DATA.calendarUrl(entry.year), `לוח הבחירות של ${entry.year} (ויקיפדיה באנגלית)`)));
        const box = h('div', { class: 'kn-stack el-detail' },
          h('div', { class: 'el-detail-head' }, flag(entry.country, 'big'),
            h('div', null,
              h('p', { class: 'kn-big' }, [words.title, words.round].filter(Boolean).join(' · ')),
              h('p', { class: 'muted' }, entry.country.name, entry.country.en && entry.country.en !== entry.country.name ? [' · ', english(entry.country.en)] : null),
              h('div', { class: 'el-row-badges' }, badges(entry)))),
          facts,
          notes,
          section('על הבחירות', about),
          section('חדשות', news),
          section('קישורים', links));
        loadSummary(entry).then(summary => {
          about.replaceChildren();
          fill(about, summaryView(summary));
        }).catch(() => about.replaceChildren(empty('לא הצלחתי להביא את הערך מוויקיפדיה.')));
        electionNews(entry).then(result => {
          news.replaceChildren();
          const total = result.hebrew.length + result.english.length;
          fill(news,
            result.hebrew.length ? newsList(result.hebrew, new Date(), 'he') : null,
            result.english.length ? [h('h4', null, 'באנגלית'), newsList(result.english, new Date(), 'en')] : null,
            total ? null : empty('אין חדשות מהחודש האחרון על הבחירות האלה.'),
            h('p', { class: 'kn-note' }, result.pages.map(page => externalLink(page, page.includes('hl=he') ? 'עוד ב-Google News' : 'עוד ב-Google News באנגלית')).filter(Boolean).flatMap((link, i) => (i ? [' · ', link] : [link]))));
        }).catch(() => news.replaceChildren(empty('לא הצלחתי להביא חדשות כרגע.')));
        loadPolling(entry).then(title => {
          if (title) links.append(h('li', null, externalLink(DATA.articleUrl(title, 'en'), 'סקרי דעת קהל (ויקיפדיה באנגלית)')));
        }).catch(() => {});
        return box;
      });
    }

    /* ---------- The coming elections ---------- */

    async function renderComing(force) {
      const list = await loadList(force);
      const now = new Date();
      const today = DATA.dayKey(now);
      const entries = list.data.entries;
      const dated = entries.filter(entry => entry.start && (entry.end || entry.start) >= today);
      const later = entries.filter(entry => !entry.start);
      const all = [...dated, ...later];
      const fragment = h('div', { class: 'kn-page el-page' });
      fill(fragment, staleNote(list));
      const next = dated.filter(entry => entry.precision === 'day').slice(0, 4);
      if (next.length) fragment.append(section('הבאות בתור', h('div', { class: 'el-next' }, next.map(entry => nextCard(entry, now)))));

      const search = h('input', { type: 'search', class: 'kn-search', placeholder: 'חיפוש מדינה', value: view.search, 'aria-label': 'חיפוש מדינה' });
      const chips = h('div', { class: 'kn-chips', role: 'toolbar', 'aria-label': 'סוג הבחירות' });
      const months = h('div', { class: 'el-months' });
      const paint = () => {
        const test = (FILTERS.find(([id]) => id === view.filter) || FILTERS[0])[2];
        for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.filter === view.filter));
        const shown = all.filter(entry => test(entry) && matchesSearch(entry));
        const undated = shown.filter(entry => !entry.start);
        months.replaceChildren();
        fill(months,
          byMonth(shown.filter(entry => entry.start)).map(([key, group]) => monthGroup(key, group, now)),
          undated.length ? h('section', { class: 'el-month' },
            h('h3', null, 'עוד לא נקבע מועד', h('span', { class: 'muted el-month-count' }, String(undated.length))),
            h('ul', { class: 'el-list' }, undated.map(entry => row(entry, now)))) : null,
          shown.length ? null : empty('אין בחירות שמתאימות לחיפוש.'));
      };
      for (const [id, label, test] of FILTERS) {
        chips.append(h('button', { type: 'button', class: 'chip', 'data-filter': id, onclick: () => {
          view.filter = id;
          paint();
        } }, label, h('span', { class: 'chip-count' }, String(all.filter(test).length))));
      }
      search.addEventListener('input', () => {
        view.search = search.value;
        paint();
      });
      paint();
      fragment.append(section(`כל הבחירות הקרובות (${all.length})`, h('div', { class: 'kn-toolbar' }, search), chips, months));
      fragment.append(sourcesNote(list));
      return fragment;
    }

    /* ---------- Recent elections ---------- */

    async function renderRecent(force) {
      const list = await loadList(force);
      const now = new Date();
      const today = DATA.dayKey(now);
      const past = list.data.entries.filter(entry => entry.start && (entry.end || entry.start) < today)
        .sort((a, b) => b.start.localeCompare(a.start) || a.country.name.localeCompare(b.country.name, 'he'));
      const fragment = h('div', { class: 'kn-page el-page' });
      fill(fragment, staleNote(list));
      fragment.append(explain('הבחירות מהחודשים האחרונים, מהחדשות לישנות. בפרטים של כל אחת יש סיכום מוויקיפדיה, שבו מופיעות התוצאות כשהן ידועות, וקישורים לתוצאות המלאות.'));
      if (!past.length) fragment.append(empty('אין בחירות מהחודשים האחרונים.'));
      fill(fragment, byMonth(past).map(([key, group]) => monthGroup(key, group, now, { past: true })));
      fragment.append(sourcesNote(list));
      return fragment;
    }

    /* ---------- Calendar ---------- */

    function calendarCell(date, list, now) {
      const today = sameDay(date, now);
      const selected = Boolean(view.calDay) && sameDay(view.calDay, date);
      const hebrew = hebrewOf(date);
      const names = list.map(entry => `${entry.country.name}: ${DATA.describe(entry).title}`);
      const label = [fullDayFormat.format(date), hebrew ? `${hebrewNumber(hebrew.day)} ב${hebrew.month}` : '', ...names].filter(Boolean).join(', ');
      const classes = ['kn-cal-day', 'el-cal-day', today ? 'is-today' : '', selected ? 'is-selected' : '', list.length ? 'has-el' : ''];
      return h('button', {
        type: 'button', class: classes.filter(Boolean).join(' '), 'data-day': DATA.dayKey(date), 'aria-pressed': String(selected),
        'aria-current': today ? 'date' : null, 'aria-label': label, tabindex: selected ? '0' : '-1',
      },
        h('span', { class: 'kn-cal-top' },
          h('span', { class: 'kn-cal-num' }, String(date.getDate())),
          hebrew ? h('span', { class: 'kn-cal-heb' }, `${hebrewNumber(hebrew.day)}${hebrew.day === 1 ? ` ${hebrew.month}` : ''}`) : null),
        list.length ? h('span', { class: 'el-cal-flags' }, list.slice(0, 3).map(entry => flag(entry.country, 'tiny')), list.length > 3 ? h('span', { class: 'el-cal-more' }, `+${list.length - 3}`) : null) : null,
        list.length ? h('span', { class: 'el-cal-name' }, list.length === 1 ? list[0].country.name : count(list.length, '', 'בחירות')) : null);
    }

    function paintDay(panel, date, list, monthOnly, now) {
      panel.replaceChildren();
      fill(panel,
        h('div', { class: 'kn-cal-panel-head' },
          h('h3', null, fullDayFormat.format(date)),
          sameDay(date, now) ? badge('היום') : null,
          h('span', { class: 'muted' }, hebrewDate(date))),
        list.length ? h('ul', { class: 'el-list' }, list.map(entry => row(entry, now, { past: (entry.end || entry.start) < DATA.dayKey(now) }))) : empty('אין בחירות ביום הזה.'),
        monthOnly.length ? [h('h4', null, 'החודש, בלי יום מדויק'), h('ul', { class: 'el-list' }, monthOnly.map(entry => row(entry, now)))] : null);
    }

    // A month at a glance: the flags of each day's elections; choosing a day lists them below.
    async function renderCalendar(force) {
      const data = (await loadList(force)).data;
      const now = new Date();
      const month = view.calMonth || new Date(now.getFullYear(), now.getMonth(), 1);
      const year = month.getFullYear();
      const index = month.getMonth();
      const thisMonth = now.getFullYear() === year && now.getMonth() === index;
      const days = new Map();
      const monthOnly = [];
      for (const entry of data.entries) {
        if (!entry.start) continue;
        const start = fromKey(entry.start);
        if (entry.precision === 'month') {
          if (start.getFullYear() === year && start.getMonth() === index) monthOnly.push(entry);
          continue;
        }
        for (let day = start, end = fromKey(entry.end || entry.start); day <= end; day = addDays(day, 1)) {
          if (day.getFullYear() !== year || day.getMonth() !== index) continue;
          const key = DATA.dayKey(day);
          if (!days.has(key)) days.set(key, []);
          days.get(key).push(entry);
        }
      }
      if (!view.calDay || view.calDay.getFullYear() !== year || view.calDay.getMonth() !== index) {
        const first = [...days.keys()].sort()[0];
        view.calDay = thisMonth ? startOfDay(now) : first ? fromKey(first) : new Date(year, index, 1);
      }
      const move = (target, day = null, focus = false) => {
        view.calMonth = new Date(target.getFullYear(), target.getMonth(), 1);
        view.calDay = day;
        view.calFocus = focus;
        render();
      };
      const total = new Set([...days.values()].flat().concat(monthOnly).map(entry => entry.id)).size;
      const fragment = h('div', { class: 'kn-page kn-calendar el-calendar' });
      fragment.append(h('div', { class: 'kn-cal-head' },
        h('button', { type: 'button', class: 'kn-btn kn-cal-move', title: 'החודש הקודם', 'aria-label': 'החודש הקודם', onclick: () => move(new Date(year, index - 1, 1)) }, '→'),
        h('div', { class: 'kn-cal-title' }, h('h3', null, monthFormat.format(month)), h('span', { class: 'muted' }, hebrewMonthRange(year, index))),
        h('button', { type: 'button', class: 'kn-btn kn-cal-move', title: 'החודש הבא', 'aria-label': 'החודש הבא', onclick: () => move(new Date(year, index + 1, 1)) }, '←'),
        thisMonth ? null : h('button', { type: 'button', class: 'kn-btn small', onclick: () => move(now, startOfDay(now)) }, 'לחודש הנוכחי')));
      fragment.append(h('p', { class: 'kn-cal-sum' }, total ? `${count(total, 'בחירות אחת', 'בחירות')} בחודש הזה` : 'אין בחירות ארציות בחודש הזה'));
      const grid = h('div', { class: 'kn-cal', role: 'group', 'aria-label': monthFormat.format(month) });
      for (const name of WEEKDAYS) grid.append(h('div', { class: 'kn-cal-wd', 'aria-hidden': 'true' }, name));
      for (let i = 0; i < month.getDay(); i++) grid.append(h('div', { class: 'kn-cal-pad', 'aria-hidden': 'true' }));
      for (let date = new Date(year, index, 1); date.getMonth() === index; date = addDays(date, 1)) {
        grid.append(calendarCell(date, days.get(DATA.dayKey(date)) || [], now));
      }
      const panel = h('section', { class: 'kn-section kn-cal-panel' });
      const choose = (date, focus) => {
        view.calDay = date;
        for (const cell of grid.querySelectorAll('.kn-cal-day')) {
          const on = cell.dataset.day === DATA.dayKey(date);
          cell.classList.toggle('is-selected', on);
          cell.setAttribute('aria-pressed', String(on));
          cell.tabIndex = on ? 0 : -1;
          if (on && focus) cell.focus();
        }
        paintDay(panel, date, days.get(DATA.dayKey(date)) || [], monthOnly, now);
      };
      grid.addEventListener('click', event => {
        const cell = event.target.closest('.kn-cal-day');
        if (!cell) return;
        choose(fromKey(cell.dataset.day), false);
        // On a phone the day is below the month: bring it into sight.
        if (panel.getBoundingClientRect().top > main.getBoundingClientRect().bottom - 120) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      grid.addEventListener('keydown', event => {
        if (!event.target.closest('.kn-cal-day')) return;
        // Right to left: the left arrow is the next day.
        const step = { ArrowLeft: 1, ArrowRight: -1, ArrowDown: 7, ArrowUp: -7 }[event.key];
        if (!step) return;
        event.preventDefault();
        const date = addDays(view.calDay, step);
        if (date.getFullYear() === year && date.getMonth() === index) choose(date, true);
        else move(date, date, true);
      });
      fragment.append(h('div', { class: 'kn-cal-wrap' }, grid), panel);
      paintDay(panel, view.calDay, days.get(DATA.dayKey(view.calDay)) || [], monthOnly, now);
      if (view.calFocus) {
        view.calFocus = false;
        requestAnimationFrame(() => grid.querySelector('.kn-cal-day.is-selected')?.focus());
      }
      return fragment;
    }

    /* ---------- News ---------- */

    // The elections the news page follows: from three weeks ago to six weeks ahead, the nearest
    // first, one per place.
    function nearbyElections(entries, now) {
      const seen = new Set();
      return entries
        .filter(entry => entry.start && entry.precision === 'day')
        .map(entry => ({ entry, days: daysUntil(entry.start, now) }))
        .filter(({ days }) => days >= -NEWS_PAST_DAYS && days <= NEWS_AHEAD_DAYS)
        .sort((a, b) => Math.abs(a.days) - Math.abs(b.days))
        .map(({ entry }) => entry)
        .filter(entry => {
          const key = entry.country.qid || entry.country.name;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .slice(0, NEWS_PLACES);
    }

    async function renderNews(force) {
      const list = await loadList();
      const now = new Date();
      const places = nearbyElections(list.data.entries, now);
      const fragment = h('div', { class: 'kn-page el-page' });
      if (!places.length) {
        fragment.append(empty('אין בחירות בשבועות האחרונים או הקרובים, אז אין חדשות לחפש.'));
        return fragment;
      }
      const search = async lang => {
        const items = await newsItems(DATA.combinedNewsSearch(places, lang), force);
        return uniqueNews(items.map(item => ({ item, entry: DATA.newsFor(item, places, lang) })).filter(found => found.entry));
      };
      const [hebrew, english] = await Promise.all([search('he').catch(() => null), search('en').catch(() => null)]);
      if (!hebrew && !english) throw new Error('Google News לא ענה');
      // Each election's own headlines: Hebrew ones, and English ones when there are few in Hebrew.
      const groups = places.map(entry => {
        const he = (hebrew || []).filter(found => found.entry === entry).slice(0, NEWS_PER_ELECTION);
        const en = he.length < NEWS_MIN_HEBREW_EACH ? (english || []).filter(found => found.entry === entry).slice(0, NEWS_PER_ELECTION - he.length) : [];
        return { entry, he, en };
      });
      const withNews = groups.filter(group => group.he.length || group.en.length);
      const without = groups.filter(group => !group.he.length && !group.en.length).map(group => group.entry.country.name);
      fragment.append(explain('חדשות מהשבועות האחרונים על הבחירות שהיו לאחרונה או שיהיו בקרוב, הקרובות ביותר להיום קודם. כשיש מעט חדשות בעברית, מופיעות גם חדשות באנגלית.'));
      for (const { entry, he, en } of withNews) {
        const words = DATA.describe(entry);
        const left = countdown(entry, now);
        fragment.append(h('section', { class: 'kn-section el-news-group' },
          h('h3', null, h('button', { type: 'button', class: 'el-news-head', onclick: () => openElection(entry) },
            flag(entry.country), h('span', null, entry.country.name), h('span', { class: 'el-kind' }, words.title),
            left ? h('span', { class: `el-left ${left.tone}` }, left.text) : null)),
          he.length ? newsList(he, now, 'he') : null,
          en.length ? [he.length ? h('h4', null, 'באנגלית') : null, newsList(en, now, 'en')] : null));
      }
      if (!withNews.length) fragment.append(empty('אין כרגע חדשות על הבחירות האלה.'));
      if (without.length) fragment.append(h('p', { class: 'kn-note muted' }, `בלי חדשות מהשבועות האחרונים: ${without.join(', ')}.`));
      if (!hebrew || !english) fragment.append(h('p', { class: 'kn-note muted' }, `החיפוש ${hebrew ? 'באנגלית' : 'בעברית'} לא ענה כרגע.`));
      fragment.append(h('p', { class: 'kn-note muted' }, 'החדשות מחיפוש ב-Google News. לחיצה על כותרת פותחת את הכתבה בדפדפן.'));
      return fragment;
    }

    /* ---------- Guide ---------- */

    async function renderGuide() {
      const year = new Date().getFullYear();
      const fragment = h('div', { class: 'kn-page kn-guide' });
      fragment.append(section('מה יש כאן',
        h('p', { class: 'kn-prose' }, 'כל הבחירות הארציות בעולם – לנשיאות, לפרלמנט ומשאלי עם – עם התאריך, כמה זמן נשאר, מה בוחרים ומה כותבים עליהן בחדשות.'),
        h('p', { class: 'kn-prose' }, '"הקרובות" מציג את הבחירות הבאות לפי חודשים, "לאחרונה" את הבחירות מהחודשים האחרונים, "לוח שנה" חודש במבט אחד ו"חדשות" את מה שכותבים על הבחירות הקרובות והאחרונות. לחיצה על בחירות פותחת את הפרטים: מה בוחרים, סיכום מוויקיפדיה, החדשות האחרונות וקישורים לתוצאות ולסקרים.')));
      fragment.append(h('section', { class: 'kn-section' }, h('h3', null, 'מונחים'),
        h('dl', { class: 'kn-glossary' }, TERMS.flatMap(([term, text]) => [h('dt', null, term), h('dd', null, text)]))));
      fragment.append(section('מאיפה המידע',
        h('p', { class: 'kn-prose' }, 'התאריכים מגיעים מלוח הבחירות של ויקיפדיה באנגלית, שמתנדבים מעדכנים כל הזמן לפי ההודעות הרשמיות של כל מדינה. שמות המדינות בעברית, הדגלים והזוכים מוויקינתונים, והחדשות מחיפוש ב-Google News.'),
        h('p', { class: 'kn-prose' }, 'בכל יום GitHub בונה מחדש את רשימת הבחירות ומפרסם אותה, והאפליקציה קוראת אותה משם. אם הרשימה חסרה או ישנה, האפליקציה בונה אותה בעצמה מוויקיפדיה, ובלי חיבור לאינטרנט מוצגת הרשימה האחרונה שנשמרה, עם התאריך שלה.'),
        h('p', { class: 'kn-prose' }, 'מועדי בחירות משתנים לפעמים (הקדמה, דחייה, סיבוב שני), ולכן כדאי לבדוק את המועד הרשמי לפני שמסתמכים עליו.')));
      fragment.append(section('לעוד מידע', h('ul', { class: 'kn-docs' },
        h('li', null, externalLink(DATA.calendarUrl(year), `לוח הבחירות של ${year} בוויקיפדיה`)),
        h('li', null, externalLink(DATA.calendarUrl(year + 1), `לוח הבחירות של ${year + 1} בוויקיפדיה`)),
        h('li', null, externalLink('https://www.electionguide.org/', 'ElectionGuide – לוח בחירות ותוצאות (IFES)')),
        h('li', null, externalLink('https://www.idea.int/data-tools/data/voter-turnout-database', 'שיעורי ההצבעה בעולם (International IDEA)')),
        h('li', null, externalLink('https://data.ipu.org/', 'הפרלמנטים בעולם (IPU Parline)')),
        h('li', null, externalLink('https://www.bechirot.gov.il/', 'ועדת הבחירות המרכזית לכנסת')))));
      return fragment;
    }

    const RENDERERS = {
      coming: renderComing,
      recent: renderRecent,
      calendar: renderCalendar,
      news: renderNews,
      guide: renderGuide,
    };

    return {
      element: root,
      dialogs: [],
      isOpen: () => view.open,
      setOpen,
      toggle: () => setOpen(!view.open),
      refresh,
      // Esc closes the details first, then the view.
      escape() {
        if (!detail.hidden) closeDetail();
        else setOpen(false);
      },
      // A phone's back gesture: closes the details; false when nothing was open.
      back() {
        if (!detail.hidden) {
          closeDetail();
          return true;
        }
        return false;
      },
      rerender() {
        if (view.open && !main.querySelector(':scope > .kn-loading')) render({ quiet: true });
      },
    };
  };
})();

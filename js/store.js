/* ============================================================
   يومي — store.js
   Constants, dates, formatting and persistence.
   ============================================================ */
(function (global) {
  'use strict';

  var STORE_KEY = 'yawmi.v1';

  /* the colours a category can take: ink for text, soft for its chip */
  var COLORS = {
    blue: { label: 'أزرق', ink: '#2F6FB0', soft: '#E9F0F8' },
    purple: { label: 'بنفسجي', ink: '#7553A6', soft: '#F0EBF7' },
    terracotta: { label: 'تراكوتا', ink: '#BC6A3C', soft: '#FAEEE6' },
    green: { label: 'أخضر', ink: '#2C7A5B', soft: '#E6F1EB' },
    amber: { label: 'عنبري', ink: '#A9781A', soft: '#FBF2E1' },
    rose: { label: 'وردي', ink: '#B04A72', soft: '#F9E9EF' },
    teal: { label: 'تركواز', ink: '#1F7C86', soft: '#E4F2F3' },
    slate: { label: 'رمادي', ink: '#6B6462', soft: '#F0EEEC' }
  };

  var COLOR_KEYS = ['blue', 'purple', 'terracotta', 'green', 'amber', 'rose', 'teal', 'slate'];

  /* the set a new visitor starts with; every one of them is theirs to change */
  var DEFAULT_CATEGORIES = [
    { id: 'work', label: 'شغل', color: 'blue' },
    { id: 'study', label: 'دراسة', color: 'purple' },
    { id: 'personal', label: 'شخصي', color: 'terracotta' }
  ];

  var PRIOS = {
    high: { label: 'عالية', rank: 0 },
    medium: { label: 'متوسطة', rank: 1 },
    low: { label: 'منخفضة', rank: 2 }
  };

  /* what the reminder does by default; she can switch each one off from settings */
  var DEFAULT_PREFS = { sound: true, voice: true, notify: true };

  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  var WEEKDAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

  var QUOTES = [
    'يوم جديد، خطوة صغيرة أحسن من ولا حاجة.',
    'ابدأ بأصعب مهمة، والباقي بيهون.',
    'مهمة واحدة بتركيز أحسن من عشرة على السريع.',
    'خد نفس، وبص في اللي قدامك بس.',
    'اللي هتعمله النهارده أرحم من اللي هتشيليه لبكرة.',
    'بلاش تكمل قائمة طويلة، اختار أهم تلاتة.'
  ];

  /* ---------- digits & numbers ---------- */

  function ar(value) {
    return String(value).replace(/[0-9]/g, function (d) {
      return '٠١٢٣٤٥٦٧٨٩'[Number(d)];
    });
  }

  /* "1 task", "2 tasks", "3 tasks", "11 tasks" with correct Arabic agreement */
  function tasksWord(n) {
    if (n === 1) return 'مهمة واحدة';
    if (n === 2) return 'مهمتين';
    if (n <= 10) return ar(n) + ' مهام';
    return ar(n) + ' مهمة';
  }

  function daysWord(n) {
    if (n === 1) return 'يوم';
    if (n === 2) return 'يومين';
    if (n <= 10) return ar(n) + ' أيام';
    return ar(n) + ' يوم';
  }

  /* ---------- dates ---------- */

  function isoOf(date) {
    var y = date.getFullYear();
    var m = String(date.getMonth() + 1).padStart(2, '0');
    var d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function todayISO() {
    return isoOf(new Date());
  }

  function parseISO(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  function addDays(iso, n) {
    var d = parseISO(iso);
    if (!d) return null;
    d.setDate(d.getDate() + n);
    return isoOf(d);
  }

  function diffDays(iso, fromISO) {
    var a = parseISO(iso);
    var b = parseISO(fromISO || todayISO());
    if (!a || !b) return 0;
    return Math.round((a - b) / 86400000);
  }

  function longDate(iso) {
    var d = parseISO(iso) || new Date();
    return WEEKDAYS[d.getDay()] + ' ' + ar(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + ar(d.getFullYear());
  }

  function shortDate(iso) {
    var d = parseISO(iso);
    if (!d) return '';
    var now = new Date();
    var text = ar(d.getDate()) + ' ' + MONTHS[d.getMonth()];
    if (d.getFullYear() !== now.getFullYear()) text += ' ' + ar(d.getFullYear());
    return text;
  }

  /* what to say about a task's date, and how to colour it */
  function dueInfo(task) {
    if (!task.due) return { text: 'من غير موعد', tone: 'none' };
    var delta = diffDays(task.due, todayISO());
    if (delta === 0) return { text: 'النهارده', tone: 'today' };
    if (delta === 1) return { text: 'بكرة', tone: 'soon' };
    if (delta === -1) return { text: 'متأخرة من امبارح', tone: 'late' };
    if (delta < -1) return { text: 'متأخرة ' + daysWord(-delta), tone: 'late' };
    if (delta <= 6) return { text: WEEKDAYS[parseISO(task.due).getDay()], tone: 'soon' };
    return { text: shortDate(task.due), tone: 'none' };
  }

  /* ---------- time of day ---------- */

  /* keeps only a real "HH:MM" in 24h form; anything else becomes null */
  function normalizeTime(value) {
    if (typeof value !== 'string') return null;
    var m = /^([0-9]{1,2}):([0-9]{2})$/.exec(value.trim());
    if (!m) return null;
    var h = Number(m[1]);
    var mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return (h < 10 ? '0' + h : String(h)) + ':' + (mi < 10 ? '0' + mi : String(mi));
  }

  /* "09:00" becomes "٩:٠٠ ص" */
  function clockText(value) {
    var t = normalizeTime(value);
    if (!t) return '';
    var p = t.split(':');
    var h = Number(p[0]);
    var suffix = h < 12 ? 'ص' : 'م';
    var h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return ar(h12) + ':' + ar(p[1]) + ' ' + suffix;
  }

  /* the exact moment a task is due: its date plus its time, or null */
  function dueDateTime(task) {
    if (!task || !task.due) return null;
    var t = normalizeTime(task.time);
    var d = parseISO(task.due);
    if (!t || !d) return null;
    var p = t.split(':');
    d.setHours(Number(p[0]), Number(p[1]), 0, 0);
    return d;
  }

  /* what to show for a task's time, and how loud to make it */
  function timeInfo(task) {
    if (!task || !task.time) return { has: false, text: '', tone: 'none' };
    var tone = 'set';
    var when = dueDateTime(task);
    if (when && !task.done) {
      var diff = when.getTime() - Date.now();
      if (diff < 0) tone = 'past';
      else if (diff <= 30 * 60000) tone = 'soon';
    }
    return { has: true, text: clockText(task.time), tone: tone };
  }

  function normalizePrefs(raw) {
    var p = raw && typeof raw === 'object' ? raw : {};
    return {
      sound: p.sound !== false,
      voice: p.voice !== false,
      notify: p.notify !== false
    };
  }

  /* ---------- greeting & quote ---------- */

  function greeting(hour) {
    var h = typeof hour === 'number' ? hour : new Date().getHours();
    if (h >= 4 && h < 12) return 'صباح الخير';
    if (h >= 12 && h < 17) return 'نهارك سعيد';
    if (h >= 17 && h < 23) return 'مساء الخير';
    return 'سهران لسه؟';
  }

  function quoteOfDay(iso) {
    var d = parseISO(iso || todayISO()) || new Date();
    var seed = d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate();
    return QUOTES[seed % QUOTES.length];
  }

  /* ---------- categories ---------- */

  function normalizeCategory(cat) {
    var c = cat && typeof cat === 'object' ? cat : {};
    var label = typeof c.label === 'string' ? c.label.trim().slice(0, 40) : '';
    if (!label) return null;
    return {
      id: typeof c.id === 'string' && c.id ? c.id : newCategoryId(),
      label: label,
      color: COLORS[c.color] ? c.color : 'slate'
    };
  }

  function newCategoryId() {
    return 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
  }

  function defaultCategories() {
    return DEFAULT_CATEGORIES.map(function (c) { return { id: c.id, label: c.label, color: c.color }; });
  }

  function colorOf(categories, id) {
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === id) return COLORS[categories[i].color] || COLORS.slate;
    }
    return COLORS.slate;
  }

  function categoryOf(categories, id) {
    for (var i = 0; i < categories.length; i++) {
      if (categories[i].id === id) return categories[i];
    }
    return null;
  }

  /* ---------- tasks ---------- */

  function uid() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function sampleTasks() {
    var today = todayISO();
    return [
      { id: 'sample-1', title: 'تسليم تقرير الشهر للإدارة', note: '', category: 'work', priority: 'high', due: today, done: false, createdAt: Date.now() - 3000, sample: true },
      { id: 'sample-2', title: 'مراجعة الدرس الأول قبل المحاضرة', note: '', category: 'study', priority: 'medium', due: today, done: false, createdAt: Date.now() - 2000, sample: true },
      { id: 'sample-3', title: 'مكالمة مع ماما', note: '', category: 'personal', priority: 'low', due: addDays(today, 1), done: false, createdAt: Date.now() - 1000, sample: true }
    ];
  }

  function normalize(task) {
    var t = task && typeof task === 'object' ? task : {};
    return {
      id: typeof t.id === 'string' && t.id ? t.id : uid(),
      title: typeof t.title === 'string' ? t.title.trim().slice(0, 240) : '',
      note: typeof t.note === 'string' ? t.note.trim().slice(0, 400) : '',
      category: typeof t.category === 'string' && t.category ? t.category : null,
      priority: PRIOS[t.priority] ? t.priority : 'medium',
      due: typeof t.due === 'string' && parseISO(t.due) ? t.due : null,
      time: normalizeTime(t.time),
      remindedAt: typeof t.remindedAt === 'number' ? t.remindedAt : null,
      done: !!t.done,
      doneAt: typeof t.doneAt === 'number' ? t.doneAt : null,
      createdAt: typeof t.createdAt === 'number' ? t.createdAt : Date.now(),
      sample: !!t.sample
    };
  }

  function load() {
    var raw = null;
    try {
      raw = global.localStorage.getItem(STORE_KEY);
    } catch (err) {
      return { tasks: [], categories: defaultCategories(), prefs: normalizePrefs(null), storage: false, first: true };
    }
    if (!raw) {
      return { tasks: sampleTasks().map(normalize), categories: defaultCategories(), prefs: normalizePrefs(null), storage: true, first: true };
    }
    try {
      var parsed = JSON.parse(raw);
      var list = parsed && Array.isArray(parsed.tasks) ? parsed.tasks : [];
      var cats = parsed && Array.isArray(parsed.categories)
        ? parsed.categories.map(normalizeCategory).filter(Boolean)
        : defaultCategories();
      return {
        tasks: list.map(normalize).filter(function (t) { return t.title; }),
        categories: cats,
        prefs: normalizePrefs(parsed && parsed.prefs),
        storage: true,
        first: false
      };
    } catch (err) {
      return { tasks: [], categories: defaultCategories(), prefs: normalizePrefs(null), storage: true, first: false };
    }
  }

  function save(data) {
    try {
      global.localStorage.setItem(STORE_KEY, JSON.stringify({
        v: 3,
        savedAt: Date.now(),
        tasks: data.tasks,
        categories: data.categories,
        prefs: normalizePrefs(data.prefs)
      }));
      return true;
    } catch (err) {
      return false;
    }
  }

  function sortTasks(list) {
    return list.slice().sort(function (a, b) {
      var pa = PRIOS[a.priority].rank;
      var pb = PRIOS[b.priority].rank;
      if (pa !== pb) return pa - pb;
      if (a.due && b.due && a.due !== b.due) return a.due < b.due ? -1 : 1;
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      if (a.due && b.due && a.time !== b.time) {
        if (a.time && !b.time) return -1;
        if (!a.time && b.time) return 1;
        if (a.time && b.time) return a.time < b.time ? -1 : 1;
      }
      return a.createdAt - b.createdAt;
    });
  }

  global.YawmiStore = {
    STORE_KEY: STORE_KEY,
    COLORS: COLORS,
    COLOR_KEYS: COLOR_KEYS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    PRIOS: PRIOS,
    WEEKDAYS: WEEKDAYS,
    DEFAULT_PREFS: DEFAULT_PREFS,
    normalizeTime: normalizeTime,
    clockText: clockText,
    dueDateTime: dueDateTime,
    timeInfo: timeInfo,
    normalizePrefs: normalizePrefs,
    ar: ar,
    tasksWord: tasksWord,
    daysWord: daysWord,
    isoOf: isoOf,
    todayISO: todayISO,
    parseISO: parseISO,
    addDays: addDays,
    diffDays: diffDays,
    longDate: longDate,
    shortDate: shortDate,
    dueInfo: dueInfo,
    greeting: greeting,
    quoteOfDay: quoteOfDay,
    normalizeCategory: normalizeCategory,
    newCategoryId: newCategoryId,
    defaultCategories: defaultCategories,
    colorOf: colorOf,
    categoryOf: categoryOf,
    uid: uid,
    sampleTasks: sampleTasks,
    normalize: normalize,
    load: load,
    save: save,
    sortTasks: sortTasks
  };
})(window);

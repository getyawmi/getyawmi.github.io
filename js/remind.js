/* ============================================================
   يومي — remind.js
   The reminder: sound, Arabic speech, system notification and
   the in-page banner. Runs only while the page is open.
   ============================================================ */
(function (global) {
  'use strict';

  var S = global.YawmiStore;
  var R = global.YawmiRender;
  var doc = global.document;

  /* ring only if the moment just passed; anything older is "missed" */
  var GRACE_MS = 120000;
  /* how far back "missed" looks when the app opens again */
  var MISSED_WINDOW_MS = 24 * 3600 * 1000;
  var TICK_MS = 5000;

  var state = null;
  var api = null;

  var audio = null;
  var live = [];        /* reminders ringing right now */
  var missed = [];      /* times that passed while the app was closed */
  var lastFired = null;

  function $(id) { return doc.getElementById(id); }
  function esc(text) { return R && R.esc ? R.esc(text) : String(text == null ? '' : text); }

  /* ---------- sound ---------- */

  /* browsers keep audio locked until the page has been touched once */
  function unlockAudio() {
    try {
      if (!audio) {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        if (!Ctx) return;
        audio = new Ctx();
      }
      if (audio.state === 'suspended' && audio.resume) audio.resume();
    } catch (err) { /* no audio, the rest still works */ }
  }

  /* three soft notes, enough to notice from the next room */
  function chime() {
    if (state && state.prefs && state.prefs.sound === false) return false;
    unlockAudio();
    if (!audio || !audio.createOscillator) return false;
    try {
      var t0 = audio.currentTime + 0.03;
      var notes = [880, 1174.66, 987.77];
      notes.forEach(function (freq, i) {
        var at = t0 + i * 0.23;
        var osc = audio.createOscillator();
        var gain = audio.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(at);
        osc.stop(at + 0.4);
      });
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- speech ---------- */

  function arabicVoices() {
    var synth = global.speechSynthesis;
    if (!synth || !synth.getVoices) return [];
    var voices = synth.getVoices() || [];
    return voices.filter(function (v) { return /^ar(\b|[-_])/i.test(v.lang || ''); });
  }

  function pickVoice() {
    var list = arabicVoices();
    if (!list.length) return null;
    for (var i = 0; i < list.length; i++) {
      if (/^ar[-_]?eg/i.test(list[i].lang || '')) return list[i];
    }
    return list[0];
  }

  function speak(text) {
    var synth = global.speechSynthesis;
    if (!synth || !synth.speak) return false;
    if (state && state.prefs && state.prefs.voice === false) return false;
    try {
      var line = new global.SpeechSynthesisUtterance(String(text));
      var voice = pickVoice();
      line.lang = (voice && voice.lang) || 'ar-EG';
      if (voice) line.voice = voice;
      line.rate = 0.95;
      line.pitch = 1;
      line.volume = 1;
      synth.speak(line);
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- system notification ---------- */

  function permission() {
    if (typeof global.Notification !== 'function') return 'unsupported';
    return global.Notification.permission;
  }

  function askPermission() {
    if (typeof global.Notification !== 'function') return;
    if (global.Notification.permission !== 'default') {
      paintPerm();
      return;
    }
    try {
      var answer = global.Notification.requestPermission(function () { paintPerm(); });
      if (answer && answer.then) answer.then(paintPerm, function () { paintPerm(); });
    } catch (err) { /* older browsers: nothing to ask */ }
  }

  function notify(title, body, tag) {
    if (state && state.prefs && state.prefs.notify === false) return false;
    if (permission() !== 'granted') return false;
    try {
      var note = new global.Notification(title, {
        body: body,
        icon: 'icon-180.png',
        badge: 'icon-192.png',
        tag: tag,
        lang: 'ar',
        dir: 'rtl'
      });
      note.onclick = function () {
        try { global.focus(); note.close(); } catch (err) {}
      };
      return true;
    } catch (err) {
      return false;
    }
  }

  /* ---------- working out what to do ---------- */

  function collectMissed() {
    var now = Date.now();
    var list = [];
    state.tasks.forEach(function (task) {
      if (task.done || task.remindedAt || !task.time) return;
      var when = S.dueDateTime(task);
      if (!when) return;
      var at = when.getTime();
      if (at + GRACE_MS >= now) return;          /* not late enough to count as missed */
      if (now - at > MISSED_WINDOW_MS) return;   /* too old to nag about */
      list.push({ id: task.id, title: task.title, text: S.clockText(task.time), at: at });
    });
    list.sort(function (a, b) { return a.at - b.at; });
    return list;
  }

  function tick() {
    if (!state) return;
    var now = Date.now();
    var due = [];
    state.tasks.forEach(function (task) {
      if (task.done || task.remindedAt || !task.time) return;
      var when = S.dueDateTime(task);
      if (!when) return;
      var at = when.getTime();
      if (at > now || now - at > GRACE_MS) return;
      due.push({ id: task.id, title: task.title, text: S.clockText(task.time), at: at });
    });
    if (!due.length) return;
    due.sort(function (a, b) { return a.at - b.at; });
    ring(due);
  }

  function ring(items) {
    var now = Date.now();
    items.forEach(function (item) {
      var task = api.findTask(item.id);
      if (task) task.remindedAt = now;
    });
    lastFired = { at: now, items: items.map(function (i) { return i.title; }) };
    api.persist();

    chime();
    items.slice(0, 3).forEach(function (item) {
      speak('تذكير بمهمة: ' + item.title);
    });
    items.forEach(function (item) {
      notify('يومي — وقت المهمة', item.title + ' — ' + item.text, 'yawmi-' + item.id);
    });

    live = items.slice();
    paintRing();
    api.paint();
    if (doc.hidden && doc.title.indexOf('🔔') !== 0) doc.title = '🔔 ' + doc.title;
  }

  /* ---------- banners ---------- */

  var BELL = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">' +
    '<path d="M12 3.6a5.4 5.4 0 0 0-5.4 5.4v3.1l-1.4 3.1h13.6l-1.4-3.1V9A5.4 5.4 0 0 0 12 3.6z" ' +
    'fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M9.8 18.2a2.3 2.3 0 0 0 4.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  function paintRing() {
    var host = $('ring-banner');
    if (!host) return;
    live = live.filter(function (item) { return !!api.findTask(item.id); });
    if (!live.length) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    var rows = live.map(function (item) {
      return '<li class="ring-item">' +
        '<div class="ring-item-main">' +
        '<span class="ring-time">' + (R && R.CLOCK_SVG ? R.CLOCK_SVG : '') + esc(item.text) + '</span>' +
        '<p class="ring-title">' + esc(item.title) + '</p>' +
        '</div>' +
        '<button type="button" class="ring-done" data-ring-done="' + esc(item.id) + '">خلصتها</button>' +
        '</li>';
    }).join('');
    host.innerHTML =
      '<div class="ring-head">' +
      '<span class="ring-bell">' + BELL + '</span>' +
      '<strong>وقت المهمة دلوقتي</strong>' +
      '<button type="button" class="ring-close" data-ring-close="1" aria-label="اقفل التنبيه">×</button>' +
      '</div>' +
      '<ul class="ring-list">' + rows + '</ul>' +
      '<div class="ring-foot">' +
      '<button type="button" class="ring-snooze" data-ring-snooze="10">أجّلها ١٠ دقايق</button>' +
      '<button type="button" class="ring-ok" data-ring-close="1">تمام</button>' +
      '</div>';
    host.hidden = false;
  }

  function paintMissed() {
    var host = $('missed-banner');
    if (!host) return;
    if (!missed.length) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    var rows = missed.map(function (item) {
      return '<li>' +
        '<span class="missed-time">' + esc(item.text) + '</span>' +
        '<span class="missed-title">' + esc(item.title) + '</span>' +
        '</li>';
    }).join('');
    var count = missed.length;
    var head = count === 1 ? 'فاتت مهمة واحدة في وقتها'
      : (count === 2 ? 'فاتت مهمتين في وقتهم' : 'فاتوا ' + S.ar(count) + ' مهام في وقتهم');
    host.innerHTML =
      '<div class="missed-head"><span class="missed-icon">' + BELL + '</span>' +
      '<strong>' + esc(head) + '</strong>' +
      '<span class="missed-hint">التطبيق كان مقفول</span>' +
      '<button type="button" class="ring-close" data-missed-close="1" aria-label="اقفل">×</button>' +
      '</div>' +
      '<ul class="missed-list">' + rows + '</ul>';
    host.hidden = false;
  }

  function paintPerm() {
    var row = $('do-notify');
    if (!row) return;
    var small = row.querySelector('small');
    if (!small) return;
    var p = permission();
    if (p === 'granted') small.textContent = 'شغالة: هتلاقي إشعار على الجهاز كمان';
    else if (p === 'denied') small.textContent = 'مقفولة من إعدادات المتصفح — الصوت بس اللي هيشتغل';
    else if (p === 'unsupported') small.textContent = 'المتصفح ده مش بيدعم الإشعارات';
    else small.textContent = 'لسه مسألناش — اضغطي عشان نطلبها';
  }

  function paintPrefs() {
    ['sound', 'voice', 'notify'].forEach(function (key) {
      var box = $('pref-' + key);
      if (box) box.checked = state.prefs[key] !== false;
    });
  }

  /* called by app.js after every repaint */
  function sync() {
    if (!state) return;
    missed = collectMissed();
    paintMissed();
    paintRing();
    paintPrefs();
    paintPerm();
    paintPrimer();
  }

  /* Chrome keeps sound and speech locked until the page has been touched once.
     If a task has a time and nobody has touched the page yet, ask for one tap. */
  function needsTap() {
    var ua = global.navigator && global.navigator.userActivation;
    if (!ua || typeof ua.hasBeenActive !== 'boolean') return false;
    if (ua.hasBeenActive) return false;
    return state.tasks.some(function (t) { return !t.done && t.time; });
  }

  function paintPrimer() {
    var el = $('sound-primer');
    if (!el) return;
    el.hidden = !needsTap();
  }

  /* ---------- actions from the banners ---------- */

  function complete(id) {
    var task = api.findTask(id);
    if (!task) return;
    task.done = true;
    task.doneAt = Date.now();
    task.sample = false;
    live = live.filter(function (item) { return item.id !== id; });
    missed = missed.filter(function (item) { return item.id !== id; });
    api.persist();
    api.paint();
    paintRing();
    paintMissed();
    api.toast('خلصت: ' + task.title);
  }

  function snoozeAll(minutes) {
    var when = new Date(Date.now() + minutes * 60000);
    live.forEach(function (item) {
      var task = api.findTask(item.id);
      if (!task) return;
      task.due = S.isoOf(when);
      task.time = ('0' + when.getHours()).slice(-2) + ':' + ('0' + when.getMinutes()).slice(-2);
      task.remindedAt = null;
    });
    live = [];
    api.persist();
    api.paint();
    paintRing();
    api.toast('هفكرك تاني الساعة ' + S.clockText(('0' + when.getHours()).slice(-2) + ':' + ('0' + when.getMinutes()).slice(-2)));
  }

  function dismissMissed() {
    var now = Date.now();
    missed.forEach(function (item) {
      var task = api.findTask(item.id);
      if (task) task.remindedAt = now;
    });
    missed = [];
    api.persist();
    paintMissed();
    api.paint();
  }

  function test() {
    var line = 'تجربة التنبيه: كده هسمعك اسم المهمة';
    chime();
    speak(line);
    notify('يومي — تجربة', line, 'yawmi-test');
    api.toast('التنبيه اشتغل');
  }

  /* ---------- wiring ---------- */

  function bind() {
    ['pointerdown', 'keydown'].forEach(function (type) {
      doc.addEventListener(type, unlockAudio, { once: true, passive: true });
    });

    doc.addEventListener('pointerdown', function () {
      paintPrimer();
    }, true);

    doc.addEventListener('click', function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      if (target.closest('#sound-primer')) {
        unlockAudio();
        chime();
        speak('الصوت شغال');
        paintPrimer();
        return;
      }
      var done = target.closest('[data-ring-done]');
      if (done) { complete(done.getAttribute('data-ring-done')); return; }
      var snooze = target.closest('[data-ring-snooze]');
      if (snooze) { snoozeAll(Number(snooze.getAttribute('data-ring-snooze')) || 10); return; }
      if (target.closest('[data-ring-close]')) { live = []; paintRing(); return; }
      if (target.closest('[data-missed-close]')) { dismissMissed(); return; }
    });

    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden) return;
      if (doc.title.indexOf('🔔') === 0) doc.title = doc.title.replace('🔔 ', '');
      tick();
      sync();
    });

    var synth = global.speechSynthesis;
    if (synth && synth.addEventListener) {
      synth.addEventListener('voiceschanged', function () { /* voices just loaded */ });
    }
  }

  function init(appState, appApi) {
    state = appState;
    api = appApi;
    bind();
    tick();
    sync();
    global.setInterval(tick, TICK_MS);
  }

  function status() {
    return {
      permission: permission(),
      voices: (global.speechSynthesis && global.speechSynthesis.getVoices
        ? global.speechSynthesis.getVoices().map(function (v) { return v.lang + ' ' + v.name; })
        : []),
      arabic: arabicVoices().length,
      sound: !!(audio && audio.state),
      audioState: audio ? audio.state : 'none',
      lastFired: lastFired,
      live: live.length,
      missed: missed.length
    };
  }

  global.YawmiRemind = {
    init: init,
    sync: sync,
    tick: tick,
    test: test,
    speak: speak,
    chime: chime,
    askPermission: askPermission,
    unlockAudio: unlockAudio,
    status: status
  };
})(window);

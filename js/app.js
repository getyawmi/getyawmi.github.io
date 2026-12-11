/* ============================================================
   يومي — app.js
   Wires the page: composer, tabs, sheets, storage, toasts.
   ============================================================ */
(function (global) {
  'use strict';

  var S = global.YawmiStore;
  var R = global.YawmiRender;
  var doc = global.document;

  var RING = 2 * Math.PI * 18; /* r = 18 */

  var state = {
    tasks: [],
    categories: [],
    prefs: { sound: true, voice: true, notify: true },
    view: 'today',
    editingId: null,
    storage: true,
    draft: { category: null, priority: 'medium', dueMode: 'today', dueDate: '' },
    catFilter: null,
    lastDate: S.todayISO()
  };

  function $(id) { return doc.getElementById(id); }

  function qsa(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }

  /* ---------- persistence ---------- */

  function persist() {
    var ok = S.save({ tasks: state.tasks, categories: state.categories, prefs: state.prefs });
    state.storage = ok;
    paintStorage();
  }

  function paintStorage() {
    var footer = doc.querySelector('.footer p');
    if (!footer) return;
    footer.textContent = state.storage
      ? 'مهامك محفوظة على الجهاز ده لوحده. لو مسحت بيانات المتصفح هتتمسح، فخدي نسخة احتياطية من القائمة اللي فوق.'
      : 'المتصفح ده مش بيسمح بحفظ المهام (يمكن وضع التصفح المتخفي). المهام هتفضل موجودة بس لحد ما تقفلي الصفحة.';
    footer.style.color = state.storage ? '' : 'var(--high)';
  }

  /* ---------- header ---------- */

  function paintHeader() {
    var b = R.buckets(state.tasks);
    var c = R.counts(state.tasks);

    $('today-date').textContent = S.longDate(S.todayISO());
    $('greeting').textContent = S.greeting();
    $('hero-quote').textContent = S.quoteOfDay();

    var totalToday = c.totalToday;
    $('ring-wrap').hidden = totalToday === 0;
    var remaining = c.remaining;

    var line;
    if (totalToday === 0) {
      line = 'مفيش مهام مستحقة النهارده. لو حابب تبدأ، ضيف مهمة.';
    } else if (remaining <= 0) {
      line = 'كل مهام النهارده خلصت. خدها براحة.';
    } else if (remaining === 1) {
      line = 'فاضلة مهمة واحدة النهارده.';
    } else if (remaining === 2) {
      line = 'فاضل مهمتين النهارده.';
    } else {
      line = 'فاضل ' + S.tasksWord(remaining) + ' النهارده.';
    }
    if (b.overdue.length && remaining > 0) {
      var late = b.overdue.length;
      if (late === 1) line += ' وفيه كمان مهمة متأخرة.';
      else if (late === 2) line += ' وفيه كمان مهمتين متأخرين.';
      else line += ' وفيه كمان ' + S.tasksWord(late) + ' متأخرة.';
    }
    $('hero-line').textContent = line;

    var doneOfDueToday = c.doneDueToday;
    var pct = totalToday === 0 ? 0 : Math.min(1, doneOfDueToday / totalToday);
    $('ring-fill').style.strokeDasharray = RING.toFixed(2);
    $('ring-fill').style.strokeDashoffset = (RING * (1 - pct)).toFixed(2);
    $('ring-label').textContent = S.ar(doneOfDueToday) + '/' + S.ar(totalToday);
    $('ring-wrap').setAttribute('aria-label', 'خلصت ' + S.ar(doneOfDueToday) + ' من ' + S.ar(totalToday) + ' مهام النهارده');

    doc.querySelector('.hero').classList.toggle('is-complete', totalToday > 0 && remaining <= 0);
  }

  /* ---------- views ---------- */

  function paint() {
    var c = R.counts(state.tasks);
    $('count-today').textContent = c.today ? S.ar(c.today) : '';
    $('count-week').textContent = c.week ? S.ar(c.week) : '';
    $('count-all').textContent = c.all ? S.ar(c.all) : '';
    $('count-done').textContent = c.done ? S.ar(c.done) : '';

    ['today', 'week', 'all', 'done'].forEach(function (view) {
      var host = $('view-' + view);
      if (!host) return;
      var isCurrent = state.view === view;
      host.hidden = !isCurrent;
      if (isCurrent) host.innerHTML = R.renderView(view, state);
    });

    qsa('.tab').forEach(function (tab) {
      var on = tab.getAttribute('data-view') === state.view;
      tab.classList.toggle('is-active', on);
      if (on) tab.setAttribute('aria-current', 'true');
      else tab.removeAttribute('aria-current');
    });

    var samples = state.tasks.filter(function (t) { return t.sample; });
    $('sample-note').hidden = samples.length === 0;

    if (global.YawmiCats) global.YawmiCats.renderChips();
    paintHeader();
    if (global.YawmiRemind) global.YawmiRemind.sync();
  }

  function setView(view) {
    state.view = view;
    paint();
    var top = doc.querySelector('.tabs');
    if (top && top.getBoundingClientRect().top < 0) {
      global.scrollTo({ top: top.offsetTop - 12, behavior: 'smooth' });
    }
  }

  /* ---------- toast ---------- */

  var toastTimer = null;
  function toast(message, actionLabel, action) {
    var el = $('toast');
    el.innerHTML = '';
    var span = doc.createElement('span');
    span.textContent = message;
    el.appendChild(span);
    if (actionLabel && action) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.textContent = actionLabel;
      btn.addEventListener('click', function () {
        hideToast();
        action();
      });
      el.appendChild(btn);
    }
    el.hidden = false;
    global.clearTimeout(toastTimer);
    toastTimer = global.setTimeout(hideToast, actionLabel ? 6000 : 2600);
  }

  function hideToast() {
    $('toast').hidden = true;
    global.clearTimeout(toastTimer);
  }

  /* ---------- task actions ---------- */

  function findTask(id) {
    for (var i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i].id === id) return state.tasks[i];
    }
    return null;
  }

  function toggle(id) {
    var task = findTask(id);
    if (!task) return;
    task.done = !task.done;
    task.doneAt = task.done ? Date.now() : null;
    task.sample = task.sample && !task.done ? task.sample : false;
    persist();
    paint();
    if (task.done) toast('خلصت: ' + task.title);
  }

  function remove(id) {
    var index = state.tasks.findIndex(function (t) { return t.id === id; });
    if (index === -1) return;
    var removed = state.tasks[index];
    state.tasks.splice(index, 1);
    persist();
    paint();
    toast('اتمسحت المهمة', 'رجّعها', function () {
      state.tasks.splice(Math.min(index, state.tasks.length), 0, removed);
      persist();
      paint();
    });
  }

  function snooze(id) {
    var task = findTask(id);
    if (!task) return;
    task.due = S.addDays(S.todayISO(), 1);
    persist();
    paint();
    toast('اتأجلت لبكرة');
  }

  function clearTime(id) {
    var task = findTask(id);
    if (!task) return;
    task.time = null;
    task.remindedAt = null;
    persist();
    paint();
    toast('اتمسح وقت التنبيه');
  }

  function askNotify() {
    if (global.YawmiRemind) global.YawmiRemind.askPermission();
  }

  /* ---------- sheet ---------- */

  var sheetTaskId = null;

  function openSheet(id) {
    var task = findTask(id);
    if (!task) return;
    sheetTaskId = id;
    $('sheet-title').textContent = task.title;
    var actions = [
      { label: 'تعديل المهمة', run: function () { startEdit(id); } },
      { label: task.done ? 'رجّعها للمهام' : 'علّم إنها خلصت', run: function () { toggle(id); } },
      { label: 'أجّلها لبكرة', run: function () { snooze(id); } },
      { label: 'حذف المهمة', danger: true, run: function () { remove(id); } }
    ];
    if (task.time) {
      actions.splice(2, 0,
        { label: 'غيّر وقت التنبيه', run: function () { startEdit(id, true); } },
        { label: 'امسح وقت التنبيه', run: function () { clearTime(id); } });
    } else if (task.due) {
      actions.splice(2, 0, { label: 'حدّد وقت تنبيه', run: function () { startEdit(id, true); } });
    }
    var host = $('sheet-actions');
    host.innerHTML = '';
    actions.forEach(function (action) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'sheet-item' + (action.danger ? ' is-danger' : '');
      btn.textContent = action.label;
      btn.addEventListener('click', function () {
        closeSheet();
        action.run();
      });
      host.appendChild(btn);
    });
    $('sheet').hidden = false;
    $('sheet-close').focus();
  }

  function closeSheet() {
    $('sheet').hidden = true;
    sheetTaskId = null;
  }

  function openMenu() {
    $('menu').hidden = false;
    $('menu-close').focus();
  }

  function closeMenu() {
    $('menu').hidden = true;
  }

  /* ---------- composer ---------- */

  var composerEl;

  function paintDraft() {
    qsa('.chip-cat').forEach(function (chip) {
      chip.setAttribute('aria-checked', String(state.draft.category === chip.getAttribute('data-cat')));
    });
    qsa('.chip-prio').forEach(function (chip) {
      chip.setAttribute('aria-checked', String(state.draft.priority === chip.getAttribute('data-prio')));
    });
    qsa('#f-due .chip').forEach(function (chip) {
      chip.setAttribute('aria-checked', String(state.draft.dueMode === chip.getAttribute('data-due')));
    });
    var pickRow = $('f-date-row');
    pickRow.hidden = state.draft.dueMode !== 'pick';
    if (state.draft.dueMode === 'pick' && !$('f-date').value) {
      $('f-date').value = state.draft.dueDate || S.todayISO();
      $('f-date').min = S.todayISO();
    }
    var hasDate = state.draft.dueMode !== 'none';
    $('f-time-field').hidden = !hasDate;
    $('f-time').disabled = !hasDate;
    if (!hasDate) $('f-time').value = '';
  }

  function openComposer() {
    $('composer-open').hidden = true;
    $('composer-form').hidden = false;
    paintDraft();
    var title = $('f-title');
    title.focus();
    title.setSelectionRange(title.value.length, title.value.length);
  }

  function closeComposer() {
    state.editingId = null;
    $('composer-form').hidden = true;
    $('composer-open').hidden = false;
    $('f-status').textContent = '';
    resetForm();
  }

  function resetForm() {
    $('f-title').value = '';
    $('f-note').value = '';
    $('f-date').value = '';
    $('f-time').value = '';
    autoGrow();
    state.draft = { category: null, priority: 'medium', dueMode: 'today', dueDate: '' };
    $('composer-title').textContent = 'مهمة جديدة';
    $('f-save').textContent = 'أضف المهمة';
    paintDraft();
  }

  function startEdit(id, focusTime) {
    var task = findTask(id);
    if (!task) return;
    state.editingId = id;
    $('composer-title').textContent = 'تعديل المهمة';
    $('f-save').textContent = 'حفظ التعديل';
    $('f-title').value = task.title;
    $('f-note').value = task.note || '';
    state.draft = {
      category: task.category || null,
      priority: task.priority,
      dueMode: task.due ? (task.due === S.todayISO() ? 'today' : (task.due === S.addDays(S.todayISO(), 1) ? 'tomorrow' : 'pick')) : 'none',
      dueDate: task.due || ''
    };
    if (state.draft.dueMode === 'pick') $('f-date').value = task.due;
    openComposer();
    $('f-time').value = task.time || '';
    autoGrow();
    $('composer-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (focusTime && task.due) $('f-time').focus();
  }

  function autoGrow() {
    var el = $('f-title');
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }

  function draftDue() {
    var mode = state.draft.dueMode;
    if (mode === 'today') return S.todayISO();
    if (mode === 'tomorrow') return S.addDays(S.todayISO(), 1);
    if (mode === 'pick') return $('f-date').value || S.todayISO();
    return null;
  }

  function submit(event) {
    if (event) event.preventDefault();
    var title = $('f-title').value.trim();
    if (!title) {
      $('f-status').textContent = 'اكتب عنوان المهمة الأول.';
      $('f-title').focus();
      return;
    }
    var due = draftDue();
    var time = due ? S.normalizeTime($('f-time').value) : null;
    if (time) askNotify();
    if (state.editingId) {
      var task = findTask(state.editingId);
      if (task) {
        var moved = task.due !== due || task.time !== time;
        task.title = title.slice(0, 240);
        task.note = $('f-note').value.trim().slice(0, 400);
        task.category = state.draft.category;
        task.priority = state.draft.priority;
        task.due = due;
        task.time = time;
        if (moved) task.remindedAt = null;
        task.sample = false;
      }
      persist();
      paint();
      toast('اتحفظ التعديل');
      closeComposer();
      return;
    }
    var catId = state.draft.category && S.categoryOf(state.categories, state.draft.category)
      ? state.draft.category : null;
    var created = {
      id: S.uid(),
      title: title.slice(0, 240),
      note: $('f-note').value.trim().slice(0, 400),
      category: catId,
      priority: state.draft.priority,
      due: due,
      time: time,
      remindedAt: null,
      done: false,
      doneAt: null,
      createdAt: Date.now(),
      sample: false
    };
    state.tasks.unshift(created);
    persist();
    paint();
    $('f-title').value = '';
    $('f-note').value = '';
    $('f-status').textContent = 'اتضافت ✓';
    autoGrow();
    $('f-title').focus();
  }

  /* ---------- backup ---------- */

  function exportBackup() {
    closeMenu();
    var data = JSON.stringify({
      app: 'yawmi', v: 2, exportedAt: new Date().toISOString(),
      categories: state.categories, tasks: state.tasks
    }, null, 2);
    var blob = new Blob([data], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = doc.createElement('a');
    a.href = url;
    a.download = 'yawmi-backup-' + S.todayISO() + '.json';
    doc.body.appendChild(a);
    a.click();
    doc.body.removeChild(a);
    global.setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    toast('اتنزلت النسخة الاحتياطية');
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var parsed = JSON.parse(String(reader.result));
        var list = parsed && Array.isArray(parsed.tasks) ? parsed.tasks : (Array.isArray(parsed) ? parsed : null);
        if (!list) throw new Error('bad file');
        var cleaned = list.map(S.normalize).filter(function (t) { return t.title; });
        if (!cleaned.length) throw new Error('empty');
        var cats = parsed && Array.isArray(parsed.categories)
          ? parsed.categories.map(S.normalizeCategory).filter(Boolean)
          : null;
        var replace = global.confirm('هيتم استرجاع ' + S.tasksWord(cleaned.length) + ' من النسخة الاحتياطية. تحب أستبدل المهام الحالية؟');
        if (!replace) {
          cleaned = state.tasks.concat(cleaned);
        }
        state.tasks = cleaned;
        if (cats && cats.length) state.categories = cats;
        persist();
        paint();
        toast('اتسترجعت النسخة الاحتياطية');
      } catch (err) {
        toast('الملف ده مش نسخة احتياطية صحيحة');
      }
    };
    reader.readAsText(file);
  }

  /* ---------- events ---------- */

  function bind() {
    $('composer-open').addEventListener('click', openComposer);
    $('f-cancel').addEventListener('click', closeComposer);
    $('composer-form').addEventListener('submit', submit);

    $('f-title').addEventListener('input', autoGrow);
    $('f-title').addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
      if (event.key === 'Escape') closeComposer();
    });

    $('f-category').addEventListener('click', function (event) {
      if (event.target.closest('[data-act="new-cat"]')) {
        if (global.YawmiCats) global.YawmiCats.startNew();
        return;
      }
      var chip = event.target.closest('.chip-cat');
      if (!chip) return;
      var value = chip.getAttribute('data-cat');
      state.draft.category = state.draft.category === value ? null : value;
      paintDraft();
    });

    $('f-priority').addEventListener('click', function (event) {
      var chip = event.target.closest('.chip-prio');
      if (!chip) return;
      state.draft.priority = chip.getAttribute('data-prio');
      paintDraft();
    });

    $('f-due').addEventListener('click', function (event) {
      var chip = event.target.closest('.chip');
      if (!chip) return;
      state.draft.dueMode = chip.getAttribute('data-due');
      paintDraft();
      if (state.draft.dueMode === 'pick') $('f-date').focus();
    });

    $('f-time').addEventListener('change', function () {
      if ($('f-time').value) askNotify();
    });

    $('f-time-clear').addEventListener('click', function () {
      $('f-time').value = '';
      $('f-time').focus();
    });

    $('tabs').addEventListener('click', function (event) {
      var tab = event.target.closest('.tab');
      if (!tab) return;
      setView(tab.getAttribute('data-view'));
    });

    $('views').addEventListener('click', function (event) {
      var filter = event.target.closest('[data-filter]');
      if (filter) {
        var value = filter.getAttribute('data-filter');
        state.catFilter = value ? value : null;
        paint();
        return;
      }
      var trigger = event.target.closest('[data-act]');
      if (!trigger) return;
      var id = trigger.getAttribute('data-id');
      var act = trigger.getAttribute('data-act');
      if (act === 'toggle') toggle(id);
      if (act === 'menu') openSheet(id);
    });

    $('sheet-backdrop').addEventListener('click', closeSheet);
    $('sheet-close').addEventListener('click', closeSheet);
    $('menu-btn').addEventListener('click', openMenu);
    $('menu-backdrop').addEventListener('click', closeMenu);
    $('menu-close').addEventListener('click', closeMenu);

    $('do-categories').addEventListener('click', function () {
      closeMenu();
      if (global.YawmiCats) global.YawmiCats.openManager();
    });

    $('do-test-alert').addEventListener('click', function () {
      if (global.YawmiRemind) global.YawmiRemind.test();
    });

    $('do-notify').addEventListener('click', function () {
      askNotify();
    });

    ['sound', 'voice', 'notify'].forEach(function (key) {
      var box = $('pref-' + key);
      if (!box) return;
      box.addEventListener('change', function () {
        state.prefs[key] = !!box.checked;
        persist();
        if (!global.YawmiRemind) return;
        if (key === 'sound' && box.checked) global.YawmiRemind.chime();
        if (key === 'voice' && box.checked) global.YawmiRemind.speak('صوت التنبيه شغال');
        if (key === 'notify' && box.checked) askNotify();
      });
    });
    $('do-export').addEventListener('click', exportBackup);    $('do-import').addEventListener('click', function () { $('import-file').click(); });
    $('import-file').addEventListener('change', function (event) {
      var file = event.target.files && event.target.files[0];
      closeMenu();
      if (file) importBackup(file);
      event.target.value = '';
    });

    $('do-clear-done').addEventListener('click', function () {
      closeMenu();
      var removed = state.tasks.filter(function (t) { return t.done; });
      if (!removed.length) { toast('مفيش مهام مكتملة'); return; }
      if (!global.confirm('هتمسح ' + S.tasksWord(removed.length) + ' خلصوا. تمام؟')) return;
      state.tasks = state.tasks.filter(function (t) { return !t.done; });
      persist();
      paint();
      toast('اتمسحت المهام اللي خلصت');
    });

    $('do-clear-all').addEventListener('click', function () {
      closeMenu();
      if (!state.tasks.length) { toast('مفيش مهام'); return; }
      if (!global.confirm('هتمسح كل المهام نهائي. متأكد؟')) return;
      state.tasks = [];
      persist();
      paint();
      toast('اتمسحت كل المهام');
    });

    $('sample-clear').addEventListener('click', function () {
      state.tasks = state.tasks.filter(function (t) { return !t.sample; });
      persist();
      paint();
      toast('اتمسحت الأمثلة');
    });

    doc.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape') return;
      if (!$('cats').hidden) { if (global.YawmiCats) global.YawmiCats.closeManager(); }
      else if (!$('sheet').hidden) closeSheet();
      else if (!$('menu').hidden) closeMenu();
    });

    /* refresh the day when the page comes back after a while */
    global.setInterval(function () {
      var now = S.todayISO();
      if (now !== state.lastDate) {
        state.lastDate = now;
        paint();
      }
    }, 30000);

    doc.addEventListener('visibilitychange', function () {
      if (!doc.hidden) paintHeader();
    });
  }

  /* ---------- start ---------- */

  function init() {
    var loaded = S.load();
    state.tasks = loaded.tasks;
    state.categories = loaded.categories;
    state.prefs = loaded.prefs || { sound: true, voice: true, notify: true };
    state.storage = loaded.storage;
    bind();
    if (global.YawmiCats) {
      global.YawmiCats.bind();
      global.YawmiCats.renderChips();
    }
    paintStorage();
    paint();
    if (!loaded.storage) toast('المتصفح مش بيحفظ المهام');
    if (global.YawmiRemind) {
      global.YawmiRemind.init(state, {
        persist: persist,
        paint: paint,
        toast: toast,
        findTask: findTask
      });
    }
  }

  global.YawmiApp = {
    state: state,
    persist: persist,
    paint: paint,
    paintHeader: paintHeader,
    toast: toast,
    closeMenu: closeMenu,
    findTask: findTask,
    clearTime: clearTime
  };

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init);
  else init();
})(window);

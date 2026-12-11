/* ============================================================
   يومي — render.js
   Turns the task list into the four views.
   ============================================================ */
(function (global) {
  'use strict';

  var S = global.YawmiStore;

  var CHECK_SVG = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">' +
    '<path d="M4.8 12.6l4.5 4.5L19.2 7" fill="none" stroke="currentColor" stroke-width="2.8" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';

  var MENU_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<circle cx="6" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>' +
    '<circle cx="18" cy="12" r="1.6" fill="currentColor"/></svg>';

  var CLOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/>' +
    '<path d="M12 7.4V12l3.2 2" fill="none" stroke="currentColor" stroke-width="2.2" ' +
    'stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function categoryTag(categories, id) {
    var cat = id ? S.categoryOf(categories, id) : null;
    if (!cat) return '';
    var col = S.COLORS[cat.color] || S.COLORS.slate;
    return '<span class="tag tag-cat" style="color:' + col.ink + ';background:' + col.soft + '">' +
      '<i></i>' + esc(cat.label) + '</span>';
  }

  function row(task, categories, options) {
    var opts = options || {};
    var due = S.dueInfo(task);
    var late = due.tone === 'late' && !task.done;
    var classes = ['task'];
    if (task.done) classes.push('is-done');
    if (late) classes.push('is-overdue');
    if (task.time && task.due) classes.push('has-time');

    var tags = [];
    if (!opts.hideCategory) tags.push(categoryTag(categories, task.category));
    if (task.priority !== 'medium' || opts.showPriority) {
      tags.push('<span class="tag tag-prio ' + esc(task.priority) + '"><i></i>' + esc(S.PRIOS[task.priority].label) + '</span>');
    }
    tags.push('<span class="tag tag-due ' + esc(due.tone) + '">' + esc(due.text) + '</span>');
    if (task.time && task.due) {
      var when = S.timeInfo(task);
      tags.push('<span class="tag tag-time ' + esc(when.tone) + '">' + CLOCK_SVG + esc(when.text) + '</span>');
    }

    return '<article class="' + classes.join(' ') + '" data-id="' + esc(task.id) + '">' +
      '<button type="button" class="check" data-act="toggle" data-id="' + esc(task.id) + '" ' +
      'aria-pressed="' + (task.done ? 'true' : 'false') + '" ' +
      'aria-label="' + (task.done ? 'رجّع المهمة' : 'علّم إنها خلصت') + ': ' + esc(task.title) + '">' + CHECK_SVG + '</button>' +
      '<div class="task-body">' +
      '<p class="task-title">' + esc(task.title) + '</p>' +
      (task.note ? '<p class="task-note">' + esc(task.note) + '</p>' : '') +
      '<div class="task-meta">' + tags.join('') + '</div>' +
      '</div>' +
      '<button type="button" class="row-menu" data-act="menu" data-id="' + esc(task.id) + '" ' +
      'aria-label="خيارات المهمة: ' + esc(task.title) + '">' + MENU_SVG + '</button>' +
      '</article>';
  }

  function groupHead(label, count, extraClass) {
    return '<div class="group-head ' + (extraClass || '') + '"><span>' + esc(label) + '</span>' +
      '<span class="line"></span><span class="gh-count">' + (typeof count === 'number' ? S.ar(count) : '') + '</span></div>';
  }

  function group(label, tasks, categories, opts) {
    if (!tasks.length) return '';
    return '<div class="group">' + groupHead(label, tasks.length, opts && opts.cls) +
      tasks.map(function (t) { return row(t, categories, opts); }).join('') + '</div>';
  }

  function empty(title, line, emoji) {
    return '<div class="empty">' +
      '<span class="empty-emoji" aria-hidden="true">' + (emoji || '🗒️') + '</span>' +
      '<p class="empty-title">' + esc(title) + '</p>' +
      '<p class="empty-line">' + esc(line) + '</p>' +
      '</div>';
  }

  function celebrate(text) {
    return '<div class="celebrate"><span class="spark" aria-hidden="true">🎉</span><span>' + esc(text) + '</span></div>';
  }

  /* ---------- buckets ---------- */

  function buckets(tasks) {
    var today = S.todayISO();
    var weekEnd = S.addDays(today, 6);
    var open = tasks.filter(function (t) { return !t.done; });
    return {
      today: today,
      weekEnd: weekEnd,
      open: open,
      overdue: S.sortTasks(open.filter(function (t) { return t.due && t.due < today; })),
      dueToday: S.sortTasks(open.filter(function (t) { return t.due === today; })),
      undated: S.sortTasks(open.filter(function (t) { return !t.due; })),
      later: S.sortTasks(open.filter(function (t) { return t.due && t.due > today; })),
      doneToday: tasks.filter(function (t) {
        return t.done && t.doneAt && S.isoOf(new Date(t.doneAt)) === today;
      }).sort(function (a, b) { return b.doneAt - a.doneAt; }),
      done: tasks.filter(function (t) { return t.done; }).sort(function (a, b) {
        return (b.doneAt || 0) - (a.doneAt || 0);
      })
    };
  }

  function counts(tasks) {
    var b = buckets(tasks);
    var week = b.open.filter(function (t) {
      return (t.due && t.due <= b.weekEnd) || !t.due;
    });
    var dueTodayAll = tasks.filter(function (t) { return t.due === b.today; });
    var doneDueToday = dueTodayAll.filter(function (t) { return t.done; }).length;
    return {
      today: b.overdue.length + b.dueToday.length,
      week: week.length,
      all: b.open.length,
      done: b.done.length,
      totalToday: b.overdue.length + dueTodayAll.length,
      doneDueToday: doneDueToday,
      remaining: b.overdue.length + dueTodayAll.length - doneDueToday,
      doneToday: b.doneToday.length
    };
  }

  /* ---------- views ---------- */

  function renderToday(state) {
    var tasks = state.tasks;
    var cats = state.categories;
    var b = buckets(tasks);
    var html = '';
    var finishedToday = b.dueToday.length === 0 && b.overdue.length === 0;

    if (b.overdue.length) html += group('متأخرة', b.overdue, cats, { cls: 'is-overdue' });
    html += group('مهام النهارده', b.dueToday, cats);

    if (finishedToday && b.doneToday.length) {
      html += celebrate('خلصت كل مهام النهارده. استمتع بباقي اليوم.');
    }

    if (!b.overdue.length && !b.dueToday.length && !b.doneToday.length && !b.undated.length) {
      html += empty('مفيش مهام النهارده', 'ابدأ بإضافة أول مهمة، وابدأها صغيرة.', '🌤️');
    } else if (!b.overdue.length && !b.dueToday.length && b.doneToday.length) {
      html += empty('مفيش مهام فاضلة النهارده', 'لو عايز تضيف حاجة، اضغط على «إضافة مهمة».', '✅');
    }

    html += group('من غير موعد', b.undated, cats);

    if (b.doneToday.length) {
      html += '<div class="group">' + groupHead('خلصت النهارده', b.doneToday.length) +
        b.doneToday.map(function (t) { return row(t, cats); }).join('') + '</div>';
    }

    return html;
  }

  function renderWeek(state) {
    var tasks = state.tasks;
    var cats = state.categories;
    var b = buckets(tasks);
    var html = '';
    if (b.overdue.length) html += group('متأخرة', b.overdue, cats, { cls: 'is-overdue' });

    var any = false;
    for (var i = 0; i < 7; i++) {
      var day = S.addDays(b.today, i);
      var list = b.open.filter(function (t) { return t.due === day; });
      if (!list.length) continue;
      any = true;
      var label = i === 0 ? 'النهارده' : (i === 1 ? 'بكرة' : S.WEEKDAYS[S.parseISO(day).getDay()]);
      html += '<div class="group">' +
        '<div class="day-head"><strong>' + esc(label) + '</strong><span>' + esc(S.shortDate(day)) + '</span>' +
        '<span class="line"></span><span class="gh-count">' + S.ar(list.length) + '</span></div>' +
        S.sortTasks(list).map(function (t) { return row(t, cats); }).join('') + '</div>';
    }

    if (!any && !b.overdue.length) {
      html += empty('الأسبوع فاضي', 'ضيف مهامك بمواعيدها وهتلاقيها هنا يوم بيوم.', '🗓️');
    }
    html += group('من غير موعد', b.undated, cats);
    return html;
  }

  function filterRow(state, b) {
    var cats = state.categories;
    var chips = ['<button type="button" class="fchip' + (state.catFilter ? '' : ' is-on') +
      '" data-filter="">الكل <span>' + S.ar(b.open.length) + '</span></button>'];
    cats.forEach(function (cat) {
      var count = b.open.filter(function (t) { return t.category === cat.id; }).length;
      var col = S.COLORS[cat.color] || S.COLORS.slate;
      chips.push('<button type="button" class="fchip' + (state.catFilter === cat.id ? ' is-on' : '') +
        '" data-filter="' + esc(cat.id) + '" style="--c:' + col.ink + ';--c-soft:' + col.soft + '">' +
        '<i class="dot"></i>' + esc(cat.label) + ' <span>' + S.ar(count) + '</span></button>');
    });
    return '<div class="filter-row" role="group" aria-label="فلترة بالتصنيف">' + chips.join('') + '</div>';
  }

  function renderAll(state) {
    var tasks = state.tasks;
    var cats = state.categories;
    var b = buckets(tasks);
    if (!b.open.length) {
      return empty('مفيش مهام مفتوحة', 'كل حاجة خلصت. ابدأ قائمة جديدة لما تحب.', '🙌');
    }

    var html = filterRow(state, b);
    var filter = state.catFilter;
    var shown = 0;

    cats.forEach(function (cat) {
      if (filter && filter !== cat.id) return;
      var list = b.open.filter(function (t) { return t.category === cat.id; });
      if (!list.length) return;
      shown += list.length;
      html += group(cat.label, S.sortTasks(list), cats, { hideCategory: true });
    });

    if (!filter) {
      var general = b.open.filter(function (t) {
        return !t.category || !S.categoryOf(cats, t.category);
      });
      if (general.length) {
        shown += general.length;
        html += group('من غير تصنيف', S.sortTasks(general), cats, { hideCategory: true });
      }
    }

    if (!shown) {
      html += empty('مفيش مهام في التصنيف ده', 'اختار تصنيف تاني أو ضيف مهمة جديدة.', '🔎');
    }
    return html;
  }

  function renderDone(state) {
    var b = buckets(state.tasks);
    if (!b.done.length) {
      return empty('لسه مفيش حاجة خلصت', 'أول ما تعلّم على مهمة إنها خلصت هتظهر هنا.', '🌱');
    }
    return '<div class="group">' + groupHead('خلصت', b.done.length) +
      b.done.map(function (t) { return row(t, state.categories); }).join('') + '</div>';
  }

  function renderView(view, state) {
    if (view === 'week') return renderWeek(state);
    if (view === 'all') return renderAll(state);
    if (view === 'done') return renderDone(state);
    return renderToday(state);
  }

  global.YawmiRender = {
    esc: esc,
    row: row,
    renderView: renderView,
    counts: counts,
    buckets: buckets,
    categoryTag: categoryTag,
    CLOCK_SVG: CLOCK_SVG
  };
})(window);

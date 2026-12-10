/* ============================================================
   يومي — categories.js
   Each visitor's own categories: chips in the form, and the
   add / rename / recolour / delete sheet.
   ============================================================ */
(function (global) {
  'use strict';

  var S = global.YawmiStore;
  var doc = global.document;

  var editingId = null; /* null, 'new', or a category id */
  var draft = { label: '', color: 'blue' };

  function app() { return global.YawmiApp; }
  function $(id) { return doc.getElementById(id); }
  function esc(text) { return global.YawmiRender.esc(text); }

  function countFor(catId, onlyOpen) {
    return app().state.tasks.filter(function (t) {
      return t.category === catId && (!onlyOpen || !t.done);
    }).length;
  }

  /* ---------- chips in the composer ---------- */

  function renderChips() {
    var host = $('f-category');
    if (!host) return;
    var state = app().state;
    var html = state.categories.map(function (cat) {
      var col = S.COLORS[cat.color] || S.COLORS.slate;
      var on = state.draft.category === cat.id;
      return '<button type="button" class="chip chip-cat" data-cat="' + esc(cat.id) + '" role="radio" ' +
        'aria-checked="' + (on ? 'true' : 'false') + '" ' +
        'style="--c:' + col.ink + ';--c-soft:' + col.soft + '"><i class="dot"></i>' + esc(cat.label) + '</button>';
    });
    html.push('<button type="button" class="chip chip-add" data-act="new-cat" aria-label="إضافة تصنيف جديد">' +
      '<span aria-hidden="true">＋</span> تصنيف</button>');
    host.innerHTML = html.join('');
  }

  /* ---------- the manager sheet ---------- */

  function openManager() {
    editingId = null;
    renderManager();
    $('cats').hidden = false;
    $('cats-close').focus();
  }

  function closeManager() {
    $('cats').hidden = true;
    editingId = null;
    renderChips();
  }

  function renderManager() {
    var body = $('cats-body');
    if (!body) return;
    var state = app().state;

    if (editingId) {
      body.innerHTML = editorHtml();
      var input = $('cat-name');
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
      return;
    }

    var rows = state.categories.map(function (cat) {
      var col = S.COLORS[cat.color] || S.COLORS.slate;
      var n = countFor(cat.id, false);
      return '<div class="cat-row">' +
        '<span class="cat-dot" style="background:' + col.ink + '"></span>' +
        '<span class="cat-name">' + esc(cat.label) + '</span>' +
        '<span class="cat-count">' + (n ? S.ar(n) : '') + '</span>' +
        '<button type="button" class="cat-btn" data-edit="' + esc(cat.id) + '" aria-label="تعديل تصنيف ' + esc(cat.label) + '">تعديل</button>' +
        '<button type="button" class="cat-btn is-danger" data-del="' + esc(cat.id) + '" aria-label="حذف تصنيف ' + esc(cat.label) + '">حذف</button>' +
        '</div>';
    });

    if (!state.categories.length) {
      rows.push('<p class="cat-empty">مفيش تصنيفات لسه. ضيف واحد عشان ترتب مهامك زي ما تحب.</p>');
    }

    body.innerHTML = '<div class="cat-list">' + rows.join('') + '</div>' +
      '<button type="button" class="cat-add" id="cat-add"><span aria-hidden="true">＋</span> إضافة تصنيف</button>' +
      '<p class="cat-hint">التصنيفات دي بتاعتك إنت بس، وبتتحفظ مع مهامك على الجهاز ده.</p>';
  }

  function editorHtml() {
    var swatches = S.COLOR_KEYS.map(function (key) {
      var col = S.COLORS[key];
      var on = draft.color === key;
      return '<button type="button" class="swatch' + (on ? ' is-on' : '') + '" data-color="' + key + '" ' +
        'style="background:' + col.ink + '" aria-label="' + esc(col.label) + '" aria-pressed="' + (on ? 'true' : 'false') + '"></button>';
    }).join('');

    return '<div class="cat-editor">' +
      '<label class="field-label" for="cat-name">اسم التصنيف</label>' +
      '<input id="cat-name" type="text" maxlength="40" autocomplete="off" value="' + esc(draft.label) + '" placeholder="مثلاً: بيت، فريلانس، كورس">' +
      '<span class="field-label">اللون</span>' +
      '<div class="swatches">' + swatches + '</div>' +
      '<div class="cat-editor-actions">' +
      '<button type="button" class="btn btn-primary" id="cat-save">حفظ</button>' +
      '<button type="button" class="btn btn-ghost" id="cat-cancel">إلغاء</button>' +
      '</div>' +
      '<p class="composer-status" id="cat-status" role="status"></p>' +
      '</div>';
  }

  function startNew() {
    editingId = 'new';
    draft = { label: '', color: S.COLOR_KEYS[app().state.categories.length % S.COLOR_KEYS.length] };
    if ($('cats').hidden) openManager();
    else renderManager();
  }

  function startEdit(id) {
    var cat = S.categoryOf(app().state.categories, id);
    if (!cat) return;
    editingId = id;
    draft = { label: cat.label, color: cat.color };
    renderManager();
  }

  function save() {
    var input = $('cat-name');
    var label = input ? input.value.trim().slice(0, 40) : '';
    if (!label) {
      var status = $('cat-status');
      if (status) status.textContent = 'اكتب اسم للتصنيف الأول.';
      if (input) input.focus();
      return;
    }
    var state = app().state;
    var duplicate = state.categories.some(function (c) {
      return c.id !== editingId && c.label.trim() === label;
    });
    if (duplicate) {
      var st = $('cat-status');
      if (st) st.textContent = 'فيه تصنيف بالاسم ده بالفعل.';
      return;
    }

    if (editingId === 'new') {
      var created = { id: S.newCategoryId(), label: label, color: draft.color };
      state.categories.push(created);
      if (!state.draft.category) state.draft.category = created.id;
      app().persist();
      app().paint();
      editingId = null;
      renderManager();
      app().toast('اتضاف تصنيف ' + label);
    } else {
      var cat = S.categoryOf(state.categories, editingId);
      if (cat) {
        cat.label = label;
        cat.color = draft.color;
        app().persist();
        app().paint();
        app().toast('اتحفظ التصنيف');
      }
      editingId = null;
      renderManager();
    }
    renderChips();
  }

  function remove(id) {
    var state = app().state;
    var cat = S.categoryOf(state.categories, id);
    if (!cat) return;
    var affected = countFor(id, false);
    var question = 'هتحذف تصنيف «' + cat.label + '».';
    if (affected) {
      question += ' ' + S.tasksWord(affected) + ' هيفضلوا من غير تصنيف.';
    }
    if (!global.confirm(question + ' تمام؟')) return;

    state.categories = state.categories.filter(function (c) { return c.id !== id; });
    state.tasks.forEach(function (t) {
      if (t.category === id) t.category = null;
    });
    if (state.draft.category === id) state.draft.category = null;
    if (state.catFilter === id) state.catFilter = null;
    app().persist();
    app().paint();
    renderManager();
    renderChips();
    app().toast('اتحذف تصنيف ' + cat.label);
  }

  /* ---------- events ---------- */

  function bind() {
    var body = $('cats-body');
    if (!body) return;

    body.addEventListener('click', function (event) {
      var target = event.target;
      var edit = target.closest('[data-edit]');
      var del = target.closest('[data-del]');
      var swatch = target.closest('.swatch');

      if (edit) { startEdit(edit.getAttribute('data-edit')); return; }
      if (del) { remove(del.getAttribute('data-del')); return; }
      if (target.closest('#cat-add')) { startNew(); return; }
      if (target.closest('#cat-save')) { save(); return; }
      if (target.closest('#cat-cancel')) { editingId = null; renderManager(); return; }
      if (swatch) {
        var input = $('cat-name');
        if (input) draft.label = input.value;
        draft.color = swatch.getAttribute('data-color');
        renderManager();
        return;
      }
    });

    body.addEventListener('input', function (event) {
      if (event.target.id === 'cat-name') draft.label = event.target.value;
    });

    body.addEventListener('keydown', function (event) {
      if (event.target.id !== 'cat-name') return;
      if (event.key === 'Enter') { event.preventDefault(); save(); }
      if (event.key === 'Escape') { editingId = null; renderManager(); }
    });

    $('cats-close').addEventListener('click', closeManager);
    $('cats-backdrop').addEventListener('click', closeManager);
  }

  global.YawmiCats = {
    renderChips: renderChips,
    openManager: openManager,
    closeManager: closeManager,
    startNew: startNew,
    bind: bind
  };
})(window);

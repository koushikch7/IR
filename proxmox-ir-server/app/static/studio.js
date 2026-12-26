'use strict';

(() => {
  const GROUPS = ['power', 'volume', 'navigation', 'input', 'numbers', 'playback', 'climate', 'fan', 'custom'];
  const MAX_HISTORY = 40;

  let loadedId = null;
  let draft = [];
  let dirty = false;
  let running = false;
  let halt = false;
  let loading = false;
  let picked = null;
  let lastDeviceId = '';
  let undoStack = [];
  let redoStack = [];
  let libraryRequest = 0;

  const cloneDraft = (items) => items.map((b) => ({ ...b }));
  const msg = (t) => { $('smsg').textContent = t; };
  const deviceId = () => $('sdev').value;
  const getDev = () => devices.find((d) => d.id === deviceId());
  const note = (e) => msg(e.message || String(e));

  function updateHistoryControls() {
    $('undoBtn').disabled = !undoStack.length || running || loading;
    $('redoBtn').disabled = !redoStack.length || running || loading;
    $('draftBanner').hidden = !dirty;
    $('saveLayout').disabled = !dirty || running || loading;
    $('saveLayoutTop').disabled = !dirty || running || loading;
  }

  function pushHistory() {
    undoStack.push(cloneDraft(draft));
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
  }

  function clearHistory() {
    undoStack = [];
    redoStack = [];
    updateHistoryControls();
  }

  function undo() {
    if (!undoStack.length || running || loading) return;
    redoStack.push(cloneDraft(draft));
    draft = undoStack.pop();
    dirty = true;
    clearPick();
    render();
    msg('Undid last layout change.');
  }

  function redo() {
    if (!redoStack.length || running || loading) return;
    undoStack.push(cloneDraft(draft));
    draft = redoStack.pop();
    dirty = true;
    clearPick();
    render();
    msg('Redid layout change.');
  }

  $('undoBtn').onclick = undo;
  $('redoBtn').onclick = redo;

  // Keyboard shortcuts for Undo / Redo inside Remote Studio
  document.addEventListener('keydown', (e) => {
    if ($('studio').hidden) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
  });

  // Unsaved-draft guard when closing or refreshing browser tab
  window.addEventListener('beforeunload', (e) => {
    if (dirty || running) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  function getLabels() {
    const list = $('labels').value.split(/\n/).map((s) => s.trim()).filter(Boolean);
    if (!list.length || list.length > 100 || list.some((x) => x.length > 40)) {
      throw Error('Enter 1–100 labels, at most 40 characters each.');
    }
    return list;
  }

  function clearPick() {
    picked = null;
  }

  function tileState(item) {
    if (item.capture_state === 'invalid') return { code: 'invalid', label: 'Re-learn' };
    if (item.capture_state === 'recovered_nec') return { code: 'recovered_nec', label: 'Recovered' };
    if (item.capture_state === 'usable' || item.learned) return { code: 'usable', label: 'Ready' };
    return { code: 'unlearned', label: 'Unlearned' };
  }

  function place(item, row, col) {
    pushHistory();
    const other = draft.find((b) => b !== item && b.row === row && b.col === col);
    if (other) {
      other.row = item.row;
      other.col = item.col;
    }
    item.row = row;
    item.col = col;
    dirty = true;
    clearPick();
    render();
  }

  function draw() {
    const grid = $('grid');
    grid.replaceChildren();
    if (!draft.includes(picked)) clearPick();

    const cols = Math.min(8, Math.max(3, ...draft.map((b) => Number(b.col) || 1)) + 1);
    const rows = Math.min(100, Math.max(1, ...draft.map((b) => Number(b.row) || 1)) + 1);
    grid.style.gridTemplateColumns = `repeat(${cols}, minmax(72px, 1fr))`;

    for (let row = 1; row <= rows; row++) {
      for (let col = 1; col <= cols; col++) {
        const b = draft.find((x) => x.row === row && x.col === col);
        const el = document.createElement('button');
        el.type = 'button';

        if (b) {
          const st = tileState(b);
          el.className = 'tile';
          el.dataset.state = st.code;
          const nameSpan = document.createElement('span');
          nameSpan.textContent = b.label;
          const stateSpan = document.createElement('span');
          stateSpan.className = 'tile-state';
          stateSpan.textContent = st.label;
          el.append(nameSpan, stateSpan);
          el.setAttribute('aria-label', `${b.label}, ${st.label}, row ${row}, column ${col}`);
          el.setAttribute('aria-pressed', String(picked === b));
          el.title = 'Drag or tap to move/swap';
          el.draggable = true;
          el.ondragstart = (e) => {
            picked = b;
            e.dataTransfer.setData('text/plain', 'ir-layout');
            e.dataTransfer.effectAllowed = 'move';
          };
        } else {
          el.className = 'slot';
          el.textContent = '+';
          el.setAttribute('aria-label', `Empty slot, row ${row}, column ${col}`);
          el.setAttribute('aria-pressed', 'false');
          el.title = 'Move selected tile here';
        }

        el.onclick = () => {
          if (picked && picked !== b) {
            place(picked, row, col);
            return;
          }
          picked = picked === b ? null : b || null;
          draw();
        };
        el.ondragover = (e) => { if (picked) e.preventDefault(); };
        el.ondrop = (e) => {
          e.preventDefault();
          if (picked && draft.includes(picked)) place(picked, row, col);
        };
        grid.append(el);
      }
    }

    const before = $('catalog').value;
    const dev = getDev();
    $('catalog').replaceChildren(...(dev?.buttons || []).map((b) => new Option(b.label, b.key_slug)));
    if (dev?.buttons.some((b) => b.key_slug === before)) $('catalog').value = before;

    $('removeKey').disabled = !picked;
    updateHistoryControls();

    const unavailable = running || loading || dirty || !loadedId || loadedId !== deviceId();
    $('batch').disabled = $('allQ').disabled = unavailable;
    $('stopQ').disabled = !running;
  }

  function render() {
    const rowsEl = $('rows');
    rowsEl.replaceChildren();
    for (const item of draft) {
      const row = document.createElement('div');
      row.className = 'line';
      for (const [k, n] of [['label', 'Label'], ['group', 'Group'], ['row', 'Row'], ['col', 'Col'], ['voice', 'Voice']]) {
        const lbl = document.createElement('label');
        if (k === 'voice') {
          lbl.className = 'voice-cell';
          lbl.textContent = n;
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = Boolean(item.voice);
          cb.onchange = () => {
            pushHistory();
            item.voice = cb.checked;
            dirty = true;
            draw();
          };
          lbl.append(cb);
          row.append(lbl);
          continue;
        }
        lbl.textContent = n;
        const field = document.createElement(k === 'group' ? 'select' : 'input');
        if (k === 'group') field.replaceChildren(...GROUPS.map((g) => new Option(g, g)));
        if (k === 'row' || k === 'col') {
          field.type = 'number';
          field.min = 1;
          field.max = k === 'col' ? 8 : 100;
        }
        field.value = item[k];
        let snapTaken = false;
        field.onfocus = () => { snapTaken = false; };
        field.oninput = () => {
          if (!snapTaken) { pushHistory(); snapTaken = true; }
          item[k] = ['row', 'col'].includes(k) ? Number(field.value) : field.value;
          dirty = true;
          draw();
        };
        lbl.append(field);
        row.append(lbl);
      }
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = 'Remove';
      del.onclick = () => {
        pushHistory();
        draft = draft.filter((b) => b !== item);
        dirty = true;
        render();
      };
      row.append(del);
      rowsEl.append(row);
    }
    draw();
  }

  function optDevices() {
    const old = deviceId();
    $('sdev').replaceChildren(...devices.map((d) => new Option(d.name, d.id)));
    if (devices.some((d) => d.id === old)) $('sdev').value = old;
  }

  async function load() {
    const id = deviceId();
    loadedId = null;
    draft = [];
    dirty = false;
    clearHistory();
    render();
    if (!id) return;
    const r = await api('/studio/layout/' + encodeURIComponent(id));
    if (deviceId() !== id) return;
    loadedId = id;
    draft = r.buttons;
    dirty = false;
    clearHistory();
    render();
    const ready = draft.filter((b) => b.capture_state === 'usable' || b.capture_state === 'recovered_nec').length;
    const invalid = draft.filter((b) => b.capture_state === 'invalid').length;
    msg(draft.length
      ? `${ready}/${draft.length} usable${invalid ? ` · ${invalid} need re-learning` : ''}.`
      : 'Empty layout. Add labels above or place controls from the catalog.');
  }

  $('sdev').onchange = async () => {
    if (dirty) {
      const discard = await window.uiConfirm(
        'Discard unsaved layout?',
        'Switching remotes now discards changes you have not saved.',
        'Discard and switch',
        true,
      );
      if (!discard) {
        $('sdev').value = lastDeviceId;
        return;
      }
    }
    lastDeviceId = deviceId();
    await act(load);
  };

  async function act(fn) {
    if (loading || running) return;
    loading = true;
    $('edit').disabled = true;
    updateHistoryControls();
    try {
      await fn();
    } catch (e) {
      note(e);
    } finally {
      loading = false;
      $('edit').disabled = false;
      draw();
    }
  }

  function stableDevice() {
    if (dirty) throw Error('Save or reload your layout draft first.');
    if (!loadedId || loadedId !== deviceId()) throw Error('Select a loaded remote first.');
    return getDev();
  }

  async function reloadStudio(id) {
    await reload();
    optDevices();
    if (id && devices.some((d) => d.id === id)) $('sdev').value = id;
    lastDeviceId = deviceId();
    await load();
    await refreshRemotes();
  }

  async function erase(path) {
    const r = await fetch(path, { method: 'DELETE', headers: { 'X-IR-UI': '1' } });
    if (!r.ok) throw Error(`Delete failed (${r.status}).`);
  }

  $('newDevice').onclick = () => {
    show('learn');
    const f = $('adddevice');
    f.closest('details').open = true;
    f.elements.name.focus();
  };

  $('renameDevice').onclick = () => act(async () => {
    const d = stableDevice();
    const name = await window.uiPrompt('Rename device', 'Existing signals, positions, and scene IDs are preserved.', 'New device name', d.name);
    if (!name || name === d.name) return;
    await api('/api/v1/devices/' + encodeURIComponent(d.id) + '/rename', { name });
    await reloadStudio(d.id);
    msg('Device renamed.');
  });

  $('deleteDevice').onclick = () => act(async () => {
    const d = stableDevice();
    const learnedCount = d.buttons.filter((b) => b.learned).length;
    const confirmed = await window.uiTypeConfirm(
      `Delete ${d.name}?`,
      `This permanently deletes the device and its ${learnedCount} learned signals.`,
      d.name,
      'Delete device',
    );
    if (!confirmed) return;
    await erase('/api/v1/devices/' + encodeURIComponent(d.id));
    await reloadStudio(null);
    msg('Device deleted.');
  });

  function editControl(copy) {
    return act(async () => {
      const d = stableDevice();
      const b = d.buttons.find((x) => x.key_slug === $('catalog').value);
      if (!b) throw Error('Select a control first.');
      const toggle = b.action_hint === 'POWER_TOGGLE' || b.label.toLowerCase() === 'power';
      const detail = copy && toggle
        ? 'Both copies send the same power toggle, never a guaranteed discrete On or Off.'
        : copy
          ? 'Copies the signal, frequency, and voice setting to an independent control.'
          : 'Changes only the display label; its signal and scene ID remain unchanged.';
      const name = await window.uiPrompt(
        copy ? `Duplicate "${b.label}"` : `Rename "${b.label}"`,
        detail,
        'Control label',
        copy ? `${b.label} copy` : b.label,
      );
      if (!name || (!copy && name === b.label)) return;
      const r = await api(route(d.id, b.key_slug, copy ? 'duplicate' : 'rename'), { name });
      await reloadStudio(d.id);
      $('catalog').value = r.key;
      msg(copy ? 'Control duplicated. Use Place control to add it to the grid.' : 'Control renamed.');
    });
  }

  $('copyKey').onclick = () => editControl(true);
  $('nameKey').onclick = () => editControl(false);

  $('eraseKey').onclick = () => act(async () => {
    const d = stableDevice();
    const b = d.buttons.find((x) => x.key_slug === $('catalog').value);
    if (!b) return;
    const ok = await window.uiConfirm(
      `Delete "${b.label}"?`,
      `Permanently removes "${b.label}" from ${d.name}, including its signal and voice scene.`,
      'Delete control',
      true,
    );
    if (!ok) return;
    await erase(route(d.id, b.key_slug, '').replace(/\/$/, ''));
    await reloadStudio(d.id);
    msg('Control deleted.');
  });

  $('removeKey').onclick = () => {
    if (!picked) return;
    pushHistory();
    draft = draft.filter((b) => b !== picked);
    clearPick();
    dirty = true;
    render();
    msg('Removed from layout only. Save to apply; the learned signal stays in your library.');
  };

  $('placeKey').onclick = () => {
    const b = getDev()?.buttons.find((x) => x.key_slug === $('catalog').value);
    if (!b) return;
    const existing = draft.find((x) => x.key === b.key_slug);
    if (existing) {
      picked = existing;
      draw();
      msg('Already placed. Tap a destination slot to move it.');
      return;
    }
    let i = 0;
    while (i < 300 && draft.some((x) => x.row === 1 + Math.floor(i / 3) && x.col === 1 + (i % 3))) i++;
    if (draft.length >= 100 || i === 300) {
      msg('Layout is full.');
      return;
    }
    pushHistory();
    picked = {
      key: b.key_slug,
      label: b.label,
      group: GROUPS.includes(b.group_name) ? b.group_name : 'custom',
      row: 1 + Math.floor(i / 3),
      col: 1 + (i % 3),
      voice: b.expose_as_google_action,
      learned: b.learned,
      capture_state: b.capture_state || (b.learned ? 'usable' : 'unlearned'),
    };
    draft.push(picked);
    dirty = true;
    render();
  };

  async function merge(items, replace) {
    const before = draft;
    if (replace && dirty) {
      const ok = await window.uiConfirm(
        'Replace unsaved draft?',
        'This replaces your current on-screen layout draft with the new suggestions. You can Undo afterward.',
        'Replace draft',
      );
      if (!ok) return;
    }
    pushHistory();
    const out = replace ? [] : cloneDraft(draft);
    for (const b of items) {
      const old = before.find((x) => x.label.toLowerCase() === b.label.toLowerCase()) ||
        getDev()?.buttons.find((x) => x.label.toLowerCase() === b.label.toLowerCase());
      if (!replace && out.some((x) => x.label.toLowerCase() === b.label.toLowerCase())) continue;
      out.push({
        ...b,
        key: old?.key || old?.key_slug || null,
        voice: Boolean(old?.voice ?? old?.expose_as_google_action ?? true),
        learned: Boolean(old?.learned),
        capture_state: old?.capture_state || (old?.learned ? 'usable' : 'unlearned'),
      });
    }
    draft = out;
    dirty = true;
    render();
    msg('Draft updated. Review labels and positions, then click Save layout.');
  }

  function fitLabels(items, labels) {
    const names = new Set(items.map((x) => x.label.toLowerCase()));
    const used = new Set(items.map((x) => `${x.row}:${x.col}`));
    const result = [];
    let cell = 0;
    for (const label of labels) {
      const name = label.toLowerCase();
      if (names.has(name)) continue;
      if (items.length + result.length >= 100) throw Error('Layout supports up to 100 controls.');
      let row;
      let col;
      do {
        row = 1 + Math.floor(cell / 3);
        col = 1 + (cell % 3);
        cell++;
      } while (used.has(`${row}:${col}`));
      names.add(name);
      result.push({ label, group: 'custom', row, col });
    }
    return result;
  }

  $('manual').onclick = () => act(async () => merge(fitLabels(draft, getLabels()), false));
  $('organize').onclick = () => act(async () => {
    const labels = [...new Set([...draft.map((b) => b.label), ...($('labels').value.trim() ? getLabels() : [])])];
    if (!labels.length) throw Error('Enter labels first.');
    msg('Organizing labels with Gemini…');
    await merge((await api('/studio/suggest', { labels })).buttons, true);
  });

  $('scan').onclick = () => act(async () => {
    const f = $('photo').files[0];
    if (!f || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 12000000) {
      throw Error('Choose a JPEG, PNG, or WebP image under 12 MB.');
    }
    const bm = await createImageBitmap(f);
    const c = document.createElement('canvas');
    const s = Math.min(1, 1280 / Math.max(bm.width, bm.height));
    c.width = Math.max(1, Math.round(bm.width * s));
    c.height = Math.max(1, Math.round(bm.height * s));
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    bm.close();
    const image = c.toDataURL('image/jpeg', 0.82).split(',')[1];
    if (image.length > 1500000) throw Error('Crop the photo closer and try again.');
    msg('Analyzing remote photo with Gemini…');
    await merge((await api('/studio/suggest', { image })).buttons, true);
  });

  const saveLayoutAction = () => act(async () => {
    if (loadedId !== deviceId()) throw Error('Reload this remote before saving.');
    draft = (await api('/studio/layout/' + encodeURIComponent(deviceId()), { buttons: draft })).buttons;
    dirty = false;
    clearHistory();
    render();
    msg('Layout saved.');
    await reload();
  });

  const restoreLayoutAction = () => act(async () => {
    if (dirty) {
      const ok = await window.uiConfirm(
        'Discard unsaved changes?',
        'Reloading restores the last saved layout from the database.',
        'Reload saved',
        true,
      );
      if (!ok) return;
    }
    await load();
  });

  $('saveLayout').onclick = saveLayoutAction;
  $('saveLayoutTop').onclick = saveLayoutAction;
  $('restore').onclick = restoreLayoutAction;
  $('restoreTop').onclick = restoreLayoutAction;

  function queueKeys(layout, dev) {
    const byKey = new Map(dev.buttons.map((b) => [b.key_slug, b]));
    const layoutKeys = new Set(layout.map((b) => b.key));
    return [
      ...layout.map((b) => byKey.get(b.key)).filter(Boolean),
      ...dev.buttons.filter((b) => !layoutKeys.has(b.key_slug) && (!layout.length || b.learned)),
    ];
  }

  function renderQueuePanel(title, items, doneCount) {
    $('queuePanel').hidden = false;
    $('queueTitle').textContent = title;
    const pct = items.length ? Math.round((doneCount / items.length) * 100) : 0;
    $('queueProgressLabel').textContent = `${doneCount}/${items.length}`;
    $('queueProgressFill').style.width = `${pct}%`;
    $('queueProgressBar').setAttribute('aria-valuenow', String(pct));
    const list = $('queueList');
    list.replaceChildren();
    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'queue-item';
      li.dataset.status = item.status;
      const name = document.createElement('span');
      name.textContent = item.label;
      const st = document.createElement('span');
      st.className = 'q-status';
      st.textContent = item.detail;
      li.append(name, st);
      list.append(li);
    }
  }

  $('stopQ').onclick = () => {
    halt = true;
    msg('Stopping after the current capture. Saved buttons are kept.');
  };

  async function startBatch(all) {
    if (running || dirty || loading || loadedId !== deviceId()) return;
    const did = loadedId;
    running = true;
    halt = false;
    $('edit').disabled = true;
    draw();
    let saved = 0;
    const failed = [];
    let queueItems = [];
    try {
      const [fresh, catalog] = await Promise.all([
        api('/studio/layout/' + encodeURIComponent(did)),
        api('/api/v1/devices'),
      ]);
      const dev = catalog.devices.find((d) => d.id === did);
      if (!dev) throw Error('Remote no longer available.');
      draft = fresh.buttons;
      const todo = queueKeys(draft, dev).filter((b) => all || !b.replayable);
      if (!todo.length) {
        msg('Nothing to repair. Every button has a usable capture.');
        return;
      }
      if (all) {
        const ok = await window.uiConfirm(
          `Re-learn all ${todo.length} buttons?`,
          `Each successful capture replaces only that button on ${dev.name}. Failed captures keep the previous recording.`,
          'Start re-learn',
        );
        if (!ok) {
          msg('Cancelled. Nothing changed.');
          return;
        }
      }
      queueItems = todo.map((b) => ({ label: b.label, status: 'pending', detail: 'Pending' }));
      renderQueuePanel(`${dev.name} · ${all ? 'Re-learn all' : 'Repair queue'}`, queueItems, 0);

      for (let i = 0; i < todo.length && !halt; i++) {
        const b = todo[i];
        const step = `${i + 1}/${todo.length} · ${b.label}`;
        queueItems[i].status = 'listening';
        queueItems[i].detail = 'Get ready…';
        renderQueuePanel(`${dev.name} · Capture queue`, queueItems, saved);
        msg(`${dev.name}: next ${step}. Get ready…`);
        await new Promise((res) => setTimeout(res, 1500));
        if (halt) break;

        queueItems[i].detail = 'Press now';
        renderQueuePanel(`${dev.name} · Capture queue`, queueItems, saved);
        msg(`Press now: ${step}. Aim at the blaster and press once.`);

        try {
          const r = await api(route(did, b.key_slug, 'learn'), {});
          saved++;
          const qSummary = typeof r.quality_score === 'number'
            ? `Saved · ${r.quality_status} (${r.quality_score}/100)`
            : 'Saved';
          queueItems[i].status = 'saved';
          queueItems[i].detail = qSummary;
          const tile = draft.find((t) => t.key === b.key_slug);
          if (tile) {
            tile.learned = true;
            tile.capture_state = r.capture_state || 'usable';
          }
          draw();
        } catch (e) {
          if (!String(e.message).match(/capture|signal captured|zero-length/i)) throw e;
          failed.push(b.label);
          queueItems[i].status = 'skipped';
          queueItems[i].detail = 'Skipped · kept prior';
          msg(`Skipped ${b.label}: ${e.message}`);
          await new Promise((res) => setTimeout(res, 1200));
        }
        renderQueuePanel(`${dev.name} · Capture queue`, queueItems, saved);
      }

      const finalMsg = `${halt ? 'Stopped' : 'Finished'} · ${saved}/${todo.length} saved.${failed.length ? ' Not replaced: ' + failed.join(', ') + '.' : ''}`;
      msg(finalMsg);
      renderQueuePanel(`${halt ? 'Stopped' : 'Completed'} · ${saved}/${todo.length} saved`, queueItems, saved);
    } catch (e) {
      msg(`Paused after ${saved} saves: ${e.message}.`);
    } finally {
      running = false;
      $('edit').disabled = false;
      draw();
      try { await reload(); } catch {}
    }
  }

  $('batch').onclick = () => startBatch(false);
  $('allQ').onclick = () => startBatch(true);

  function batchShortcuts() {
    for (const card of $('remoteLibrary').querySelectorAll('details[data-library-id]')) {
      if (card.querySelector('[data-batch-mode]')) continue;
      const bar = document.createElement('div');
      bar.className = 'batch-bar';
      for (const [mode, title] of [['repair', 'Learn missing or damaged'], ['all', 'Re-learn all']]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = title;
        btn.dataset.batchMode = mode;
        btn.onclick = async () => {
          if (running || loading) return;
          if (dirty) {
            const ok = await window.uiConfirm(
              'Discard unsaved draft?',
              'Starting batch learning requires saving or discarding your current layout draft.',
              'Discard and learn',
              true,
            );
            if (!ok) return;
          }
          show('studio');
          await act(async () => {
            await reload();
            optDevices();
            $('sdev').value = card.dataset.libraryId;
            lastDeviceId = deviceId();
            await load();
          });
          if (!loadedId || loadedId !== card.dataset.libraryId) return;
          $('smsg').scrollIntoView({ block: 'center' });
          await startBatch(mode === 'all');
        };
        bar.append(btn);
      }
      card.querySelector('summary').after(bar);
    }
  }
  batchShortcuts();

  // Remote Library instant filter
  if ($('remoteFilter')) {
    $('remoteFilter').oninput = () => {
      const q = $('remoteFilter').value.trim().toLowerCase();
      for (const card of $('remoteLibrary').querySelectorAll('.remote-card')) {
        const hay = (card.dataset.search || card.textContent || '').toLowerCase();
        card.hidden = Boolean(q && !hay.includes(q));
      }
    };
  }

  async function ai() {
    const a = await api('/studio/ai');
    $('aistatus').textContent = a.configured
      ? 'API key configured locally. Gemini runs only when you click an AI button.'
      : 'No Gemini key saved. Manual labels and learning work without AI.';
    $('aiform').elements.model.value = a.model;
  }

  form('aiform', async (v, f) => {
    await api('/studio/ai', v);
    f.reset();
    await ai();
    $('notice').textContent = 'AI settings saved.';
  });

  document.querySelector('[data-tab=studio]').addEventListener('click', () => {
    if (!loading && !running) {
      optDevices();
      if (!dirty) {
        lastDeviceId = deviceId();
        act(load);
      }
    }
  });

  async function refreshRemotes() {
    const seq = ++libraryRequest;
    const box = $('remoteLibrary');
    try {
      const r = await fetch('/remote-library', { cache: 'no-store' });
      if (!r.ok) throw Error(`Refresh failed (${r.status}).`);
      const htmlText = await r.text();
      if (seq !== libraryRequest) return;
      const open = new Set([...box.querySelectorAll('details[open]')].map((d) => d.dataset.libraryId));
      box.innerHTML = htmlText;
      batchShortcuts();
      box.querySelectorAll('details').forEach((d) => {
        d.open = open.has(d.dataset.libraryId);
      });
      if ($('remoteFilter')?.value) $('remoteFilter').oninput();
    } catch (e) {
      $('notice').textContent = `${e.message} Showing the last loaded list.`;
    }
  }

  $('remoteLibrary').addEventListener('click', async (e) => {
    const fix = e.target.closest('button[data-repair-key]');
    if (fix) {
      try {
        show('learn');
        await reload(fix.dataset.repairDevice, fix.dataset.repairKey);
        $('result').textContent = 'Click Start listening, then press this button once on your original remote.';
      } catch (err) {
        $('notice').textContent = err.message;
      }
      return;
    }
    const b = e.target.closest('button[data-send-key]');
    if (!b || b.disabled) return;
    b.disabled = true;
    try {
      await api(route(b.dataset.sendDevice, b.dataset.sendKey, 'send'), {});
      $('notice').textContent = `Sent ${b.textContent}`;
    } catch (err) {
      $('notice').textContent = err.message;
    } finally {
      b.disabled = false;
    }
  });

  $('refreshRemotes').onclick = refreshRemotes;
  document.querySelector('[data-tab=remote]').addEventListener('click', refreshRemotes);

  // Google Home Native Appliances, Scenes & Count-Only SYNC Diagnostics
  async function loadGoogleDiscovery() {
    const tbody = $('applianceTable');
    const sceneBox = $('scenePreview');
    tbody.replaceChildren();
    sceneBox.textContent = 'Loading…';
    try {
      const data = await api('/console/google/discovery');
      $('ghAppliances').textContent = String(data.summary.appliances);
      $('ghScenes').textContent = String(data.summary.scenes);
      $('ghPending').textContent = String(data.summary.unlearned + data.summary.invalid);
      $('ghLastSync').textContent = data.last_sync
        ? `${data.last_sync.appliances}a / ${data.last_sync.scenes}s`
        : 'None yet';

      for (const a of data.appliances) {
        const tr = document.createElement('tr');
        const tdName = document.createElement('td');
        const strong = document.createElement('strong');
        strong.textContent = a.name;
        const room = document.createElement('div');
        room.className = 'hint';
        room.textContent = a.room;
        tdName.append(strong, room);

        const tdType = document.createElement('td');
        tdType.textContent = a.eligible ? a.google_type.split('.').pop() : 'Scenes only';

        const tdTraits = document.createElement('td');
        tdTraits.textContent = a.traits.length
          ? a.traits.join(', ') + (a.speed_names.length ? ` (${a.speed_names.join('/')})` : '')
          : '—';

        const tdScenes = document.createElement('td');
        tdScenes.style.fontFamily = 'var(--font-mono)';
        tdScenes.textContent = `${a.scene_count}/${a.total_buttons}`;

        const tdHint = document.createElement('td');
        tdHint.className = 'hint';
        tdHint.textContent = a.missing_hints.length ? a.missing_hints.join(' ') : 'Ready for native voice control.';

        tr.append(tdName, tdType, tdTraits, tdScenes, tdHint);
        tbody.append(tr);
      }

      sceneBox.replaceChildren();
      if (!data.scenes.length) {
        const empty = document.createElement('p');
        empty.className = 'empty-state';
        empty.textContent = 'No voice-eligible learned buttons yet.';
        sceneBox.append(empty);
      } else {
        const list = document.createElement('div');
        list.className = 'scene-list';
        for (const s of data.scenes) {
          const row = document.createElement('div');
          row.className = 'scene-row';
          const left = document.createElement('span');
          left.textContent = `${s.device_name} · ${s.label}${s.recovered ? ' (Recovered NEC)' : ''}`;
          const right = document.createElement('code');
          right.textContent = s.phrase;
          row.append(left, right);
          list.append(row);
        }
        sceneBox.append(list);
      }
    } catch (e) {
      sceneBox.textContent = e.message;
    }
  }

  document.querySelector('[data-tab=google]').addEventListener('click', loadGoogleDiscovery);

  show('studio');
  act(async () => {
    await reload();
    optDevices();
    lastDeviceId = deviceId();
    await load();
    await ai();
  });
})();

'use strict';

const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------------------
// i18n
// ---------------------------------------------------------------------------
const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;

// Erros do engine chegam como "código|param1|param2".
function errText(e) {
  const msg = String((e && e.message) || e);
  const [code, ...params] = msg.split('|');
  return chrome.i18n.getMessage(`err_${code}`, params) || msg;
}

function applyI18n(root = document) {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const n of root.querySelectorAll('[data-i18n]')) n.textContent = t(n.dataset.i18n);
  for (const n of root.querySelectorAll('[data-i18n-title]')) n.title = t(n.dataset.i18nTitle);
  for (const n of root.querySelectorAll('[data-i18n-placeholder]')) n.placeholder = t(n.dataset.i18nPlaceholder);
}

// ---------------------------------------------------------------------------
// Tipos e modos
// ---------------------------------------------------------------------------
const NUMERIC_TYPES = ['i8', 'u8', 'i16', 'u16', 'i32', 'u32', 'i64', 'u64', 'f32', 'f64'];
const STRING_TYPES = ['str8', 'str16'];
const CONCRETE_TYPES = [...NUMERIC_TYPES, ...STRING_TYPES];
const GROUP_TYPES = ['num', 'all'];
const isStr = (type) => STRING_TYPES.includes(type);
const DEFAULT_STR_LEN = 16;

const FIRST_MODES = ['exact', 'bigger', 'smaller', 'between', 'unknown'];
const NEXT_MODES = ['exact', 'bigger', 'smaller', 'between', 'increased', 'decreased', 'increasedBy', 'decreasedBy', 'changed', 'unchanged'];
const STR_FIRST_MODES = ['exact'];
const STR_NEXT_MODES = ['exact', 'changed', 'unchanged'];
const NEEDS_VALUE = new Set(['exact', 'bigger', 'smaller', 'between', 'increasedBy', 'decreasedBy']);

const POLL_MS = 500;
const RESULTS_LIMIT = 300;
const HEX_BYTES = 256;

const state = {
  tabId: null,
  windowId: null,
  origin: null,
  frames: [], // [{frameId, url}]
  targets: [], // [{frameId, frameUrl, id, size, source, shared}]
  target: null,
  scan: null,
  scanFrameId: null,
  busy: false,
  results: [],
  selected: new Set(), // chaves "tipo@endereço"
  lastClicked: null,
  cheats: [],
  cheatRows: new Map(),
  hexAddr: 0,
  hexPrev: null,
  polling: false,
  // busca de ponteiros
  ptr: { memId: null, frameUrl: null, type: 'i32', len: undefined, chains: [], truncated: false },
  ptrBusy: false,
  ptrStaticKey: null,
};
const PTR_MAX_RESULTS = 10000;
const PTR_SHOWN = 300;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const hex = (a) => '0x' + (a >>> 0).toString(16).toUpperCase().padStart(8, '0');
const shortHex = (a) => '0x' + (a >>> 0).toString(16).toUpperCase();
const rowKey = (r) => `${r.type}@${r.addr}`;
const fmtNum = (n) => Number(n).toLocaleString();

function parseAddr(s) {
  const clean = String(s).trim().replace(/^0x/i, '').replace(/[\s_]/g, '');
  if (!/^[0-9a-f]+$/i.test(clean)) return NaN;
  return parseInt(clean, 16);
}

function fmtSize(n) {
  if (n >= 1 << 30) return (n / (1 << 30)).toFixed(2) + ' GB';
  if (n >= 1 << 20) return (n / (1 << 20)).toFixed(1) + ' MB';
  return (n / 1024).toFixed(0) + ' KB';
}

// Strings da memória: corta NULs do fim e troca caracteres de controle por "·".
const showStr = (s) => (s == null ? s : s.replace(/\0+$/, '').replace(/[\0-\x1f\x7f]/g, '·'));
const showValue = (type, v) => (isStr(type) ? showStr(v) : v);

function el(tag, props = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e[k] = v;
  }
  for (const c of [].concat(children)) if (c != null) e.append(c);
  return e;
}

let msgTimer = null;
function setMsg(text, kind = 'info') {
  const m = $('#msg');
  clearTimeout(msgTimer);
  if (!text) {
    m.hidden = true;
    return;
  }
  m.textContent = text;
  m.className = 'msg' + (kind === 'err' ? ' err' : '');
  m.hidden = false;
  if (kind !== 'sticky') msgTimer = setTimeout(() => (m.hidden = true), kind === 'err' ? 6000 : 3500);
}
const showErr = (e) => setMsg(errText(e), 'err');

function frameLabel(frameId, url) {
  if (frameId === 0) return t('frameMain');
  try {
    return new URL(url).host || url;
  } catch {
    return url || `frame ${frameId}`;
  }
}

function debounce(fn, ms) {
  let tm;
  return (...a) => {
    clearTimeout(tm);
    tm = setTimeout(() => fn(...a), ms);
  };
}

function typeOptions(types, selected) {
  return types.map((v) => el('option', { value: v, text: t(`type_${v}`), selected: v === selected }));
}

// ---------------------------------------------------------------------------
// Comunicação
// ---------------------------------------------------------------------------
async function send(frameId, cmd, args = {}) {
  if (state.tabId == null) throw new Error(t('noTab'));
  const r = await chrome.tabs.sendMessage(state.tabId, { type: 'wasmce', cmd, args }, { frameId });
  if (!r) throw new Error(t('noResponse'));
  if (!r.ok) throw new Error(r.error);
  return r.result;
}

function frameForUrl(url) {
  const f = state.frames.find((x) => x.url === url);
  if (f) return f.frameId;
  return state.target ? state.target.frameId : 0;
}

// ---------------------------------------------------------------------------
// Alvos (frames + memórias)
// ---------------------------------------------------------------------------
async function refreshTargets() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tabChanged = tab?.id !== state.tabId;
  state.tabId = tab?.id ?? null;
  if (state.tabId == null) return;

  let frames = [];
  try {
    frames = (await chrome.webNavigation.getAllFrames({ tabId: state.tabId })) || [];
  } catch {
    frames = [];
  }
  state.frames = frames.map((f) => ({ frameId: f.frameId, url: f.url }));

  const top = state.frames.find((f) => f.frameId === 0);
  let origin = null;
  try {
    origin = top ? new URL(top.url).origin : null;
  } catch {
    /* ignore */
  }

  const lists = await Promise.all(
    state.frames.map(async (f) => {
      try {
        const mems = await send(f.frameId, 'listMemories');
        return mems.map((m) => ({ ...m, frameId: f.frameId, frameUrl: f.url }));
      } catch {
        return [];
      }
    }),
  );
  state.targets = lists.flat();

  const prev = state.target;
  state.target =
    (prev && !tabChanged && state.targets.find((x) => x.frameId === prev.frameId && x.id === prev.id)) ||
    [...state.targets].sort((a, b) => b.size - a.size)[0] ||
    null;
  renderTargets();
  renderPtrStatic();

  if (origin !== state.origin || tabChanged) {
    state.origin = origin;
    await loadCheats();
    await loadPtrs();
  }
  await syncStatus();
  await syncFreezes();

  if (!state.targets.length) setMsg(t('noMemoryMsg'), 'sticky');
  else if (!$('#msg').classList.contains('err')) setMsg('');
}
const refreshTargetsSoon = debounce(() => refreshTargets().catch(showErr), 400);

function renderTargets() {
  const sel = $('#target');
  sel.replaceChildren();
  if (!state.targets.length) {
    sel.append(el('option', { text: t('noMemoryOption'), value: '' }));
    sel.disabled = true;
    return;
  }
  sel.disabled = false;
  for (const x of state.targets) {
    const label = `#${x.id} · ${fmtSize(x.size)}${x.shared ? ' · shared' : ''} · ${frameLabel(x.frameId, x.frameUrl)} · ${x.source}`;
    const opt = el('option', { text: label, value: `${x.frameId}|${x.id}` });
    if (x === state.target) opt.selected = true;
    sel.append(opt);
  }
}

async function syncStatus() {
  state.scan = null;
  state.scanFrameId = null;
  const frameIds = [...new Set(state.targets.map((x) => x.frameId))];
  for (const frameId of frameIds) {
    try {
      const st = await send(frameId, 'status');
      if (st.scan) {
        state.scan = st.scan;
        state.scanFrameId = frameId;
        state.busy = st.busy;
        break;
      }
    } catch {
      /* ignore */
    }
  }
  if (!state.scan) state.busy = false;
  renderScanControls();
  await pollResults();
}

// ---------------------------------------------------------------------------
// Busca
// ---------------------------------------------------------------------------
const currentType = () => (state.scan ? state.scan.type : $('#type').value);

function modesFor(type, next) {
  if (isStr(type)) return next ? STR_NEXT_MODES : STR_FIRST_MODES;
  return next ? NEXT_MODES : FIRST_MODES;
}

function renderModes() {
  const modeSel = $('#mode');
  const type = currentType();
  const next = !!state.scan;
  const key = `${next}:${type}`;
  if (modeSel.dataset.key === key && modeSel.options.length) return;
  modeSel.dataset.key = key;
  const current = modeSel.value;
  const modes = modesFor(type, next);
  modeSel.replaceChildren(...modes.map((v) => el('option', { value: v, text: t(`mode_${v}`) })));
  if (modes.includes(current)) modeSel.value = current;
  renderValueInputs();
}

function renderValueInputs() {
  const mode = $('#mode').value;
  const type = currentType();
  $('#value').hidden = !NEEDS_VALUE.has(mode);
  $('#value2').hidden = mode !== 'between';
  $('#value').placeholder = mode === 'between' ? t('phFrom') : isStr(type) ? t('phText') : t('phValue');
  $('#ciWrap').hidden = !(isStr(type) || type === 'all');
  $('#aligned').closest('label').hidden = isStr(type);
}

function renderScanControls() {
  const has = !!state.scan;
  const busy = state.busy;
  $('#firstScan').hidden = has;
  $('#nextScan').hidden = !has;
  $('#undoScan').hidden = !has;
  $('#resetScan').hidden = !has;
  $('#cancelScan').hidden = !busy;
  $('#firstScan').disabled = busy || !state.target;
  $('#nextScan').disabled = busy;
  $('#undoScan').disabled = busy || !state.scan?.canUndo;
  $('#resetScan').disabled = busy;
  for (const id of ['#type', '#aligned', '#caseInsensitive']) $(id).disabled = has || busy;
  if (has) {
    $('#type').value = state.scan.type;
    $('#aligned').checked = state.scan.aligned;
    $('#caseInsensitive').checked = !!state.scan.caseInsensitive;
  }
  renderModes();
  renderValueInputs();
  renderScanInfo();
  $('#progress').hidden = !busy;
}

function renderScanInfo() {
  const info = $('#scanInfo');
  if (!state.scan) {
    info.textContent = '';
    return;
  }
  const n = state.scan.count;
  const parts = [t('scanInfo', state.scan.scanNo, fmtNum(n))];
  if (n > RESULTS_LIMIT) parts.push(t('scanShowing', RESULTS_LIMIT));
  if (state.scan.truncated) parts.push(t('scanTruncated'));
  info.textContent = parts.join(' ');
  info.title = state.scan.perType
    ? Object.entries(state.scan.perType)
        .map(([ty, c]) => `${t(`short_${ty}`)}: ${fmtNum(c)}`)
        .join('\n')
    : '';
}

function setProgress(ratio) {
  $('#progress').hidden = false;
  $('#progress > div').style.width = `${Math.round(ratio * 100)}%`;
}

async function doScan(first) {
  const mode = $('#mode').value;
  const args = { mode, value: $('#value').value, value2: $('#value2').value };
  let frameId;
  if (first) {
    if (!state.target) return setMsg(t('selectMemory'), 'err');
    frameId = state.target.frameId;
    Object.assign(args, {
      memId: state.target.id,
      type: $('#type').value,
      aligned: $('#aligned').checked,
      caseInsensitive: $('#caseInsensitive').checked,
    });
  } else {
    frameId = state.scanFrameId;
  }

  state.busy = true;
  setProgress(0);
  renderScanControls();
  try {
    const st = await send(frameId, first ? 'firstScan' : 'nextScan', args);
    state.scan = st.scan;
    state.scanFrameId = frameId;
    state.selected.clear();
    setMsg(t('scanDone', fmtNum(st.scan.count), st.elapsed));
  } catch (e) {
    showErr(e);
  } finally {
    state.busy = false;
    renderScanControls();
    await pollResults();
  }
}

async function scanCommand(cmd) {
  if (state.scanFrameId == null) return;
  try {
    const st = await send(state.scanFrameId, cmd);
    state.scan = st.scan;
    if (!st.scan) state.scanFrameId = null;
    state.selected.clear();
  } catch (e) {
    showErr(e);
  }
  renderScanControls();
  await pollResults();
}

async function pollResults() {
  if (!state.scan || state.scanFrameId == null) {
    state.results = [];
    renderResults();
    return;
  }
  if (state.busy) return;
  try {
    const r = await send(state.scanFrameId, 'getResults', { offset: 0, limit: RESULTS_LIMIT });
    state.results = r.rows;
    if (state.scan) state.scan.count = r.count;
  } catch {
    state.results = [];
  }
  renderResults();
  renderScanInfo();
}

function renderResults() {
  const tb = $('#results tbody');
  const rows = state.results.map((r) => {
    const key = rowKey(r);
    return el('tr', { class: state.selected.has(key) ? 'sel' : '', dataset: { key } }, [
      el('td', { text: hex(r.addr) }),
      el('td', { class: 'type-cell', text: t(`short_${r.type}`) }),
      el('td', { text: showValue(r.type, r.value) ?? '??', class: r.value !== r.prev ? 'changed' : '' }),
      el('td', { text: showValue(r.type, r.prev) ?? '' }),
    ]);
  });
  tb.replaceChildren(...rows);
  $('#addSelected').disabled = state.selected.size === 0;
}

function onResultClick(e) {
  const tr = e.target.closest('tr');
  if (!tr) return;
  const key = tr.dataset.key;
  if (e.shiftKey && state.lastClicked != null) {
    const keys = state.results.map(rowKey);
    let a = keys.indexOf(state.lastClicked);
    let b = keys.indexOf(key);
    if (a > b) [a, b] = [b, a];
    if (!e.ctrlKey && !e.metaKey) state.selected.clear();
    for (let i = a; i <= b; i++) state.selected.add(keys[i]);
  } else if (e.ctrlKey || e.metaKey) {
    if (state.selected.has(key)) state.selected.delete(key);
    else state.selected.add(key);
    state.lastClicked = key;
  } else {
    state.selected = new Set([key]);
    state.lastClicked = key;
  }
  renderResults();
}

function addResultsToTable(keys) {
  if (!state.scan) return;
  const tg = state.targets.find((x) => x.frameId === state.scanFrameId && x.id === state.scan.memId);
  const frameUrl = tg ? tg.frameUrl : state.frames.find((f) => f.frameId === state.scanFrameId)?.url;
  const byKey = new Map(state.results.map((r) => [rowKey(r), r]));
  for (const key of keys) {
    const r = byKey.get(key);
    if (!r) continue;
    addCheat({ addr: r.addr, type: r.type, len: r.len, memId: state.scan.memId, frameUrl });
  }
}

// ---------------------------------------------------------------------------
// Tabela de endereços
// ---------------------------------------------------------------------------
const storageKey = () => `table:${state.origin || 'unknown'}`;
const memIdOf = (v) => (String(v).includes('.') ? String(v) : `0.${v}`);

async function loadCheats() {
  const data = await chrome.storage.local.get(storageKey());
  const list = data[storageKey()] || [];
  state.cheats = list.map((c) => ({ ...c, memId: memIdOf(c.memId), frozen: false, value: null }));
  renderCheats();
}

const saveCheats = debounce(() => {
  const list = state.cheats.map(({ id, desc, addr, type, len, offsets, memId, frameUrl, interval }) => ({
    id,
    desc,
    addr,
    type,
    len,
    offsets,
    memId,
    frameUrl,
    interval,
  }));
  chrome.storage.local.set({ [storageKey()]: list });
}, 300);

function addCheat({ addr, type, len, offsets, memId, frameUrl, desc = '' }) {
  state.cheats.push({
    id: crypto.randomUUID(),
    desc: desc || t('defaultDesc', state.cheats.length + 1),
    addr,
    offsets: offsets && offsets.length ? [...offsets] : undefined,
    resolved: null,
    type,
    len: isStr(type) ? len || DEFAULT_STR_LEN : undefined,
    memId,
    frameUrl,
    interval: 100,
    frozen: false,
    value: null,
  });
  renderCheats();
  saveCheats();
}

const cheatArgs = (c) => ({ memId: c.memId, addr: c.addr, type: c.type, len: c.len, offsets: c.offsets });
const isPtr = (c) => Array.isArray(c.offsets) && c.offsets.length > 0;
const offHex = (o) => (o >>> 0).toString(16).toUpperCase();
const chainText = (base, offsets) => `[${hex(base)}]` + offsets.map((o) => ` +${offHex(o)}`).join('');

async function syncFreezes() {
  const active = new Set();
  const frameIds = [...new Set(state.targets.map((x) => x.frameId))];
  await Promise.all(
    frameIds.map(async (frameId) => {
      try {
        for (const f of await send(frameId, 'listFreezes')) active.add(f.key);
      } catch {
        /* ignore */
      }
    }),
  );
  for (const c of state.cheats) c.frozen = active.has(c.id);
  renderCheats();
}

function renderCheats() {
  const tb = $('#cheats tbody');
  state.cheatRows.clear();
  const rows = state.cheats.map((c) => {
    const freeze = el('input', {
      type: 'checkbox',
      checked: c.frozen,
      title: t('freezeTitle'),
      onchange: (e) => setFrozen(c, e.target.checked),
    });
    const desc = el('input', {
      class: 'desc',
      type: 'text',
      value: c.desc,
      spellcheck: false,
      onchange: (e) => {
        c.desc = e.target.value;
        saveCheats();
      },
    });
    const addr = el('span', {
      class: isPtr(c) ? 'addr ptr' : 'addr',
      text: isPtr(c) ? `P→${shortHex(c.resolved ?? 0)}` : shortHex(c.addr),
      title: isPtr(c) ? t('ptrEntryTitle', chainText(c.addr, c.offsets)) : t('viewInMemory'),
      onclick: () => openHex(isPtr(c) ? c.resolved ?? 0 : c.addr),
    });
    const type = el(
      'select',
      {
        class: 'type',
        title: isStr(c.type) ? t('textLen', c.len) : '',
        onchange: async (e) => {
          c.type = e.target.value;
          c.len = isStr(c.type) ? c.len || DEFAULT_STR_LEN : undefined;
          e.target.title = isStr(c.type) ? t('textLen', c.len) : '';
          saveCheats();
          if (c.frozen) await setFrozen(c, true);
        },
      },
      CONCRETE_TYPES.map((v) => el('option', { value: v, text: t(`short_${v}`), selected: v === c.type })),
    );
    const val = el('input', {
      class: 'val',
      type: 'text',
      value: showValue(c.type, c.value) ?? '',
      spellcheck: false,
      onkeydown: (e) => {
        if (e.key === 'Enter') e.target.blur();
        if (e.key === 'Escape') {
          e.target.value = showValue(c.type, c.value) ?? '';
          e.target.blur();
        }
      },
      onchange: (e) => writeCheat(c, e.target.value),
    });
    const ms = el('input', {
      class: 'ms',
      type: 'text',
      value: String(c.interval),
      title: t('msTitle'),
      onchange: async (e) => {
        const n = Math.max(0, parseInt(e.target.value, 10) || 0);
        c.interval = n;
        e.target.value = String(n);
        saveCheats();
        if (c.frozen) await setFrozen(c, true);
      },
    });
    const del = el('button', { text: '✕', title: t('remove'), onclick: () => removeCheat(c) });
    const pscan = el('button', { text: '⌖', title: t('ptrScanThis'), onclick: () => openPtrScan(c) });
    const tr = el('tr', { class: c.frozen ? 'frozen' : '' }, [
      el('td', {}, freeze),
      el('td', {}, desc),
      el('td', {}, addr),
      el('td', {}, type),
      el('td', {}, val),
      el('td', {}, ms),
      el('td', { class: 'actions' }, [pscan, del]),
    ]);
    state.cheatRows.set(c.id, { tr, val, freeze, addr });
    return tr;
  });
  tb.replaceChildren(...rows);
  $('#cheatsEmpty').hidden = state.cheats.length > 0;
}

async function setFrozen(c, on) {
  const frameId = frameForUrl(c.frameUrl);
  try {
    if (on) {
      const r = await send(frameId, 'freeze', { key: c.id, ...cheatArgs(c), interval: c.interval });
      c.value = r.value;
    } else {
      await send(frameId, 'unfreeze', { key: c.id });
    }
    c.frozen = on;
  } catch (e) {
    c.frozen = false;
    showErr(e);
  }
  const row = state.cheatRows.get(c.id);
  if (row) {
    row.freeze.checked = c.frozen;
    row.tr.classList.toggle('frozen', c.frozen);
  }
}

async function writeCheat(c, value) {
  const frameId = frameForUrl(c.frameUrl);
  try {
    if (c.frozen) {
      const r = await send(frameId, 'freeze', { key: c.id, ...cheatArgs(c), value, interval: c.interval });
      c.value = r.value;
    } else {
      c.value = await send(frameId, 'write', { ...cheatArgs(c), value });
    }
  } catch (e) {
    showErr(e);
  }
  const row = state.cheatRows.get(c.id);
  if (row && document.activeElement !== row.val) row.val.value = showValue(c.type, c.value) ?? '';
}

async function removeCheat(c) {
  if (c.frozen) {
    try {
      await send(frameForUrl(c.frameUrl), 'unfreeze', { key: c.id });
    } catch {
      /* ignore */
    }
  }
  state.cheats = state.cheats.filter((x) => x !== c);
  renderCheats();
  saveCheats();
}

async function pollCheats() {
  if (!state.cheats.length) return;
  const byFrame = new Map();
  for (const c of state.cheats) {
    const fid = frameForUrl(c.frameUrl);
    if (!byFrame.has(fid)) byFrame.set(fid, []);
    byFrame.get(fid).push(c);
  }
  await Promise.all(
    [...byFrame].map(async ([frameId, list]) => {
      let values;
      try {
        values = await send(frameId, 'readMany', { items: list.map(cheatArgs) });
      } catch {
        values = list.map(() => null);
      }
      const ptrs = list.filter(isPtr);
      if (ptrs.length) {
        try {
          const res = await send(frameId, 'resolveMany', { items: ptrs.map(cheatArgs) });
          ptrs.forEach((c, i) => {
            c.resolved = res[i];
            const row = state.cheatRows.get(c.id);
            if (row) row.addr.textContent = `P→${c.resolved == null ? '??' : shortHex(c.resolved)}`;
          });
        } catch {
          /* ignore */
        }
      }
      list.forEach((c, i) => {
        c.value = values[i];
        const row = state.cheatRows.get(c.id);
        if (row && document.activeElement !== row.val) row.val.value = showValue(c.type, c.value) ?? '??';
      });
    }),
  );
}

function exportTable() {
  const data = {
    format: 'wasm-cheat-engine',
    version: 2,
    origin: state.origin,
    entries: state.cheats.map(({ desc, addr, type, len, offsets, memId, frameUrl, interval }) => ({
      desc,
      addr: hex(addr),
      offsets: offsets && offsets.map(offHex),
      type,
      len,
      memId,
      frameUrl,
      interval,
    })),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  let host = 'table';
  try {
    host = new URL(state.origin).host || host;
  } catch {
    /* ignore */
  }
  const a = el('a', { href: URL.createObjectURL(blob), download: `wasm-ce-${host}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importTable(file) {
  try {
    const data = JSON.parse(await file.text());
    const entries = Array.isArray(data) ? data : data.entries;
    if (!Array.isArray(entries)) throw new Error(t('invalidFile'));
    let n = 0;
    for (const e of entries) {
      const addr = typeof e.addr === 'number' ? e.addr : parseAddr(e.addr);
      if (!Number.isFinite(addr) || !CONCRETE_TYPES.includes(e.type)) continue;
      state.cheats.push({
        id: crypto.randomUUID(),
        desc: String(e.desc ?? ''),
        addr,
        offsets: Array.isArray(e.offsets) && e.offsets.length ? e.offsets.map((o) => (typeof o === 'number' ? o : parseAddr(o) | 0)) : undefined,
        resolved: null,
        type: e.type,
        len: isStr(e.type) ? Math.max(1, parseInt(e.len, 10) || DEFAULT_STR_LEN) : undefined,
        memId: memIdOf(e.memId ?? '0.0'),
        frameUrl: e.frameUrl ?? state.target?.frameUrl,
        interval: Math.max(0, parseInt(e.interval, 10) || 100),
        frozen: false,
        value: null,
      });
      n++;
    }
    renderCheats();
    saveCheats();
    setMsg(t('imported', n));
  } catch (e) {
    setMsg(t('importFailed', e.message), 'err');
  }
}

// ---------------------------------------------------------------------------
// Busca de ponteiros
// ---------------------------------------------------------------------------
const ptrKey = () => `ptrs:${state.origin || 'unknown'}`;

async function loadPtrs() {
  const data = await chrome.storage.local.get(ptrKey());
  const saved = data[ptrKey()];
  state.ptr = saved
    ? { ...saved, memId: memIdOf(saved.memId) }
    : { memId: null, frameUrl: null, type: 'i32', len: undefined, chains: [], truncated: false };
  $('#ptrType').value = state.ptr.type;
  renderPtrResults();
}

const savePtrs = debounce(() => chrome.storage.local.set({ [ptrKey()]: state.ptr }), 300);

// Preenche a região estática quando a memória alvo muda.
function renderPtrStatic() {
  const tg = state.target;
  const key = tg ? `${tg.frameId}|${tg.id}|${tg.static ? tg.static.start : ''}` : null;
  if (key === state.ptrStaticKey) return;
  state.ptrStaticKey = key;
  const st = tg && tg.static;
  $('#ptrStart').value = st ? offHex(st.start) : '400';
  $('#ptrEnd').value = st ? offHex(st.end) : tg ? offHex(Math.min(tg.size, 0x400000)) : '';
  $('#ptrStaticInfo').textContent = t(`ptrStatic_${st ? st.how : 'unknown'}`);
}

function renderPtrControls() {
  $('#ptrScan').disabled = state.ptrBusy || !state.target;
  $('#ptrCancel').hidden = !state.ptrBusy;
  $('#ptrRescan').disabled = state.ptrBusy || !state.ptr.chains.length;
  $('#ptrClear').disabled = state.ptrBusy || !state.ptr.chains.length;
  $('#ptrProgress').hidden = !state.ptrBusy;
  $('#ptrRescanValue').placeholder = $('#ptrRescanMode').value === 'addr' ? t('phManualAddr') : t('phValue');
}

function setPtrProgress(ratio) {
  $('#ptrProgress').hidden = false;
  $('#ptrProgress > div').style.width = `${Math.round(ratio * 100)}%`;
}

function ptrFrameId() {
  const tg = state.targets.find((x) => x.frameUrl === state.ptr.frameUrl && x.id === state.ptr.memId);
  return tg ? tg.frameId : frameForUrl(state.ptr.frameUrl);
}

function openPtrScan(c) {
  const tg = state.targets.find((x) => x.id === c.memId && x.frameUrl === c.frameUrl);
  if (tg && tg !== state.target) {
    state.target = tg;
    $('#target').value = `${tg.frameId}|${tg.id}`;
    renderScanControls();
    renderPtrStatic();
  }
  $('#ptrTarget').value = hex(isPtr(c) ? c.resolved ?? 0 : c.addr);
  $('#ptrType').value = c.type;
  state.ptr.len = c.len;
  $('#ptrSection').open = true;
  $('#ptrSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function doPtrScan() {
  const tg = state.target;
  if (!tg) return setMsg(t('selectMemory'), 'err');
  const target = parseAddr($('#ptrTarget').value);
  if (!Number.isFinite(target)) return setMsg(t('invalidAddr'), 'err');
  const args = {
    memId: tg.id,
    target,
    maxLevel: parseInt($('#ptrLevel').value, 10) || 4,
    maxOffset: parseAddr($('#ptrOffset').value) || 0x1000,
    staticStart: parseAddr($('#ptrStart').value),
    staticEnd: parseAddr($('#ptrEnd').value),
    maxResults: PTR_MAX_RESULTS,
  };
  state.ptrBusy = true;
  setPtrProgress(0);
  renderPtrControls();
  try {
    const r = await send(tg.frameId, 'pointerScan', args);
    const type = $('#ptrType').value;
    state.ptr = {
      memId: tg.id,
      frameUrl: tg.frameUrl,
      type,
      len: isStr(type) ? state.ptr.len || DEFAULT_STR_LEN : undefined,
      chains: r.chains,
      truncated: r.truncated,
    };
    savePtrs();
    setMsg(t('ptrDone', fmtNum(r.count), r.elapsed));
  } catch (e) {
    showErr(e);
  } finally {
    state.ptrBusy = false;
    renderPtrControls();
    renderPtrResults();
    pollPtr();
  }
}

async function doPtrRescan() {
  const chains = state.ptr.chains;
  if (!chains.length) return;
  const mode = $('#ptrRescanMode').value;
  const raw = $('#ptrRescanValue').value;
  const args = { memId: state.ptr.memId, chains, mode, type: state.ptr.type, len: state.ptr.len };
  if (mode === 'addr') {
    args.addr = parseAddr(raw);
    if (!Number.isFinite(args.addr)) return setMsg(t('invalidAddr'), 'err');
  } else {
    args.value = raw;
  }
  state.ptrBusy = true;
  renderPtrControls();
  try {
    const { keep } = await send(ptrFrameId(), 'pointerRescan', args);
    state.ptr.chains = keep.map((i) => chains[i]);
    savePtrs();
    setMsg(t('ptrRescanDone', fmtNum(keep.length), fmtNum(chains.length)));
  } catch (e) {
    showErr(e);
  } finally {
    state.ptrBusy = false;
    renderPtrControls();
    renderPtrResults();
    pollPtr();
  }
}

function renderPtrResults() {
  const { chains, truncated } = state.ptr;
  $('#ptrInfo').textContent = chains.length
    ? [t('ptrInfo', fmtNum(chains.length)), truncated ? t('ptrTruncated') : '', chains.length > PTR_SHOWN ? t('scanShowing', PTR_SHOWN) : '']
        .filter(Boolean)
        .join(' ')
    : '';
  const rows = chains.slice(0, PTR_SHOWN).map((c, i) =>
    el('tr', { dataset: { idx: i } }, [
      el('td', { text: hex(c.base) }),
      el('td', { class: 'offs', text: c.offsets.map(offHex).join(', ') }),
      el('td', { class: 'resolved', text: '' }),
      el('td', { class: 'value', text: '' }),
    ]),
  );
  $('#ptrResults tbody').replaceChildren(...rows);
  renderPtrControls();
}

async function pollPtr() {
  if (!$('#ptrSection').open || state.ptrBusy || !state.ptr.chains.length) return;
  const shown = state.ptr.chains.slice(0, PTR_SHOWN);
  const items = shown.map((c) => ({ memId: state.ptr.memId, addr: c.base, offsets: c.offsets, type: state.ptr.type, len: state.ptr.len }));
  let addrs;
  let values;
  try {
    const fid = ptrFrameId();
    [addrs, values] = await Promise.all([send(fid, 'resolveMany', { items }), send(fid, 'readMany', { items })]);
  } catch {
    return;
  }
  const trs = $('#ptrResults tbody').children;
  for (let i = 0; i < trs.length && i < shown.length; i++) {
    trs[i].querySelector('.resolved').textContent = addrs[i] == null ? '??' : hex(addrs[i]);
    trs[i].querySelector('.value').textContent = showValue(state.ptr.type, values[i]) ?? '??';
  }
}

// ---------------------------------------------------------------------------
// Visualizador de memória
// ---------------------------------------------------------------------------
function openHex(addr) {
  state.hexAddr = Math.max(0, addr - (addr % 16));
  $('#hexAddr').value = hex(state.hexAddr);
  state.hexPrev = null;
  $('#hexSection').open = true;
  pollHex();
  $('#hexSection').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function pollHex() {
  if (!$('#hexSection').open || !state.target) return;
  let r;
  try {
    r = await send(state.target.frameId, 'readBytes', { memId: state.target.id, addr: state.hexAddr, length: HEX_BYTES });
  } catch (e) {
    $('#hex').textContent = errText(e);
    return;
  }
  $('#hexSize').textContent = t('memSize', fmtSize(r.size));
  const prev = state.hexPrev && state.hexPrev.addr === r.addr ? state.hexPrev.bytes : null;
  const lines = [];
  for (let off = 0; off < r.bytes.length; off += 16) {
    const chunk = r.bytes.slice(off, off + 16);
    const bytes = chunk.map((b, i) => {
      const a = r.addr + off + i;
      const cls = ['b'];
      if (b === 0) cls.push('z');
      if (prev && prev[off + i] !== b) cls.push('changed');
      return el('span', {
        class: cls.join(' '),
        text: b.toString(16).toUpperCase().padStart(2, '0'),
        title: hex(a),
        dataset: { addr: a },
      });
    });
    const spaced = [];
    bytes.forEach((b, i) => {
      if (i) spaced.push(i === 8 ? '  ' : ' ');
      spaced.push(b);
    });
    const ascii = chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
    lines.push(
      el('div', { class: 'line' }, [el('span', { class: 'a', text: hex(r.addr + off) }), el('span', {}, spaced), el('span', { class: 's', text: ascii })]),
    );
  }
  $('#hex').replaceChildren(...lines);
  state.hexPrev = { addr: r.addr, bytes: r.bytes };
}

// ---------------------------------------------------------------------------
// Loop de atualização
// ---------------------------------------------------------------------------
async function poll() {
  if (state.polling || document.hidden || state.tabId == null) return;
  state.polling = true;
  try {
    await Promise.all([state.busy ? null : pollResults(), pollCheats(), pollHex(), pollPtr()]);
  } catch {
    /* ignore */
  } finally {
    state.polling = false;
  }
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
function bindUi() {
  $('#type').replaceChildren(
    el('optgroup', { label: t('groupNumeric') }, typeOptions(NUMERIC_TYPES, 'i32')),
    el('optgroup', { label: t('groupText') }, typeOptions(STRING_TYPES)),
    el('optgroup', { label: t('groupMulti') }, typeOptions(GROUP_TYPES)),
  );
  $('#manualType').replaceChildren(...typeOptions(CONCRETE_TYPES, 'i32'));

  $('#target').addEventListener('change', (e) => {
    const [fid, id] = e.target.value.split('|');
    const frameId = Number(fid);
    state.target = state.targets.find((x) => x.frameId === frameId && x.id === id) || null;
    state.hexPrev = null;
    renderScanControls();
    renderPtrStatic();
  });
  $('#refreshTargets').addEventListener('click', () => refreshTargets().catch(showErr));
  $('#type').addEventListener('change', () => renderScanControls());
  $('#mode').addEventListener('change', renderValueInputs);
  $('#firstScan').addEventListener('click', () => doScan(true));
  $('#nextScan').addEventListener('click', () => doScan(false));
  $('#undoScan').addEventListener('click', () => scanCommand('undoScan'));
  $('#resetScan').addEventListener('click', () => scanCommand('resetScan'));
  $('#cancelScan').addEventListener('click', () => {
    const fid = state.scanFrameId ?? state.target?.frameId;
    if (fid != null) send(fid, 'cancel').catch(() => {});
  });

  for (const id of ['#value', '#value2']) {
    $(id).addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || state.busy) return;
      doScan(!state.scan);
    });
  }

  const tb = $('#results tbody');
  tb.addEventListener('click', onResultClick);
  tb.addEventListener('dblclick', (e) => {
    const tr = e.target.closest('tr');
    if (tr) addResultsToTable([tr.dataset.key]);
  });
  $('#addSelected').addEventListener('click', () => {
    addResultsToTable([...state.selected]);
    state.selected.clear();
    renderResults();
  });

  $('#manualAdd').addEventListener('click', () => {
    const addr = parseAddr($('#manualAddr').value);
    if (!Number.isFinite(addr)) return setMsg(t('invalidAddr'), 'err');
    if (!state.target) return setMsg(t('selectMemory'), 'err');
    addCheat({ addr, type: $('#manualType').value, memId: state.target.id, frameUrl: state.target.frameUrl });
    $('#manualAddr').value = '';
  });
  $('#manualAddr').addEventListener('keydown', (e) => e.key === 'Enter' && $('#manualAdd').click());

  $('#exportTable').addEventListener('click', exportTable);
  $('#importTable').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (f) importTable(f);
    e.target.value = '';
  });

  $('#ptrType').replaceChildren(...typeOptions(CONCRETE_TYPES, 'i32'));
  $('#ptrType').addEventListener('change', (e) => {
    state.ptr.type = e.target.value;
    state.ptr.len = isStr(state.ptr.type) ? state.ptr.len || DEFAULT_STR_LEN : undefined;
    savePtrs();
    pollPtr();
  });
  $('#ptrScan').addEventListener('click', doPtrScan);
  $('#ptrCancel').addEventListener('click', () => {
    const fid = state.target?.frameId;
    if (fid != null) send(fid, 'cancel').catch(() => {});
  });
  $('#ptrClear').addEventListener('click', () => {
    state.ptr.chains = [];
    state.ptr.truncated = false;
    savePtrs();
    renderPtrResults();
  });
  $('#ptrRescan').addEventListener('click', doPtrRescan);
  $('#ptrRescanMode').addEventListener('change', renderPtrControls);
  $('#ptrRescanValue').addEventListener('keydown', (e) => e.key === 'Enter' && doPtrRescan());
  $('#ptrSection').addEventListener('toggle', () => pollPtr());
  $('#ptrResults tbody').addEventListener('dblclick', (e) => {
    const tr = e.target.closest('tr');
    if (!tr) return;
    const c = state.ptr.chains[Number(tr.dataset.idx)];
    if (!c) return;
    addCheat({ addr: c.base, offsets: c.offsets, type: state.ptr.type, len: state.ptr.len, memId: state.ptr.memId, frameUrl: state.ptr.frameUrl });
  });

  $('#hexSection').addEventListener('toggle', () => {
    state.hexPrev = null;
    pollHex();
  });
  $('#hexAddr').addEventListener('change', (e) => {
    const a = parseAddr(e.target.value);
    if (Number.isFinite(a)) openHex(a);
  });
  $('#hexPrev').addEventListener('click', () => openHex(Math.max(0, state.hexAddr - HEX_BYTES)));
  $('#hexNext').addEventListener('click', () => openHex(state.hexAddr + HEX_BYTES));
  $('#hex').addEventListener('click', (e) => {
    const b = e.target.closest('.b');
    if (!b) return;
    $('#manualAddr').value = hex(Number(b.dataset.addr));
    $('#manualAddr').focus();
  });
}

function bindChrome() {
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (!msg || msg.type !== 'wasmce-event' || sender.tab?.id !== state.tabId) return;
    const ev = msg.event;
    if (ev.type === 'progress' && state.ptrBusy) setPtrProgress(ev.ratio);
    else if (ev.type === 'progress' && state.busy) setProgress(ev.ratio);
    else if (ev.type === 'memories') refreshTargetsSoon();
  });

  chrome.tabs.onActivated.addListener(({ windowId }) => {
    if (windowId === state.windowId) refreshTargetsSoon();
  });
  chrome.windows.onFocusChanged.addListener((windowId) => {
    if (windowId === state.windowId) refreshTargetsSoon();
  });
  chrome.webNavigation.onCommitted.addListener((d) => {
    if (d.tabId !== state.tabId || d.frameId !== 0) return;
    // Página recarregou: busca e freezes do engine foram perdidos.
    state.scan = null;
    state.scanFrameId = null;
    state.busy = false;
    state.ptrBusy = false;
    renderPtrControls();
    for (const c of state.cheats) c.frozen = false;
    renderScanControls();
    renderCheats();
  });
  chrome.webNavigation.onCompleted.addListener((d) => {
    if (d.tabId === state.tabId) refreshTargetsSoon();
  });
}

async function init() {
  applyI18n();
  bindUi();
  bindChrome();
  state.windowId = (await chrome.windows.getCurrent()).id;
  renderScanControls();
  renderPtrControls();
  await refreshTargets().catch(showErr);
  setInterval(poll, POLL_MS);
}

init();

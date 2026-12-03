// Ponte entre a extensão (chrome.runtime) e o engine no MAIN world.
(() => {
  'use strict';
  if (globalThis.__wasmCEBridge) return;
  globalThis.__wasmCEBridge = true;

  const EV_REQ = '__wasmce_req';
  const EV_RES = '__wasmce_res';
  const EV_EVT = '__wasmce_evt';
  // Buscas podem demorar bastante em memórias grandes: sem timeout.
  const LONG_CMDS = new Set(['firstScan', 'nextScan', 'pointerScan', 'pointerRescan']);
  const TIMEOUT_MS = 10000;

  const prefix = Math.random().toString(36).slice(2);
  const pending = new Map();
  let seq = 0;

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'wasmce') return false;
    const id = `${prefix}-${++seq}`;
    const timer = LONG_CMDS.has(msg.cmd)
      ? null
      : setTimeout(() => {
          pending.delete(id);
          sendResponse({ ok: false, error: 'engineTimeout' });
        }, TIMEOUT_MS);
    pending.set(id, { sendResponse, timer });
    window.dispatchEvent(new CustomEvent(EV_REQ, { detail: JSON.stringify({ id, cmd: msg.cmd, args: msg.args }) }));
    return true;
  });

  window.addEventListener(EV_RES, (e) => {
    let r;
    try {
      r = JSON.parse(e.detail);
    } catch {
      return;
    }
    const p = r && pending.get(r.id);
    if (!p) return;
    pending.delete(r.id);
    if (p.timer) clearTimeout(p.timer);
    p.sendResponse(r);
  });

  window.addEventListener(EV_EVT, (e) => {
    let event;
    try {
      event = JSON.parse(e.detail);
    } catch {
      return;
    }
    chrome.runtime.sendMessage({ type: 'wasmce-event', event }).catch(() => {});
  });
})();

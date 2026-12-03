// Wasm Cheat Engine — engine que roda no MAIN world da página.
// Captura instâncias de WebAssembly.Memory e executa buscas/escritas/freezes.
// Comunicação com o bridge (isolated world) via CustomEvent com payload JSON.
//
// A mesma função roda dentro de Web Workers (cfg.mode === 'worker'): o engine da
// página intercepta `new Worker`, sobe um blob que executa este código e depois o
// script original, e passa a rotear os comandos para o worker via postMessage.
function wasmCEEngine(cfg) {
  'use strict';

  const IS_WORKER = !!(cfg && cfg.mode === 'worker');
  const G = globalThis;
  if (G.__wasmCEInstalled) return;
  try {
    Object.defineProperty(G, '__wasmCEInstalled', { value: true });
  } catch {
    return;
  }

  const WA = G.WebAssembly;
  if (!WA || typeof WA.Memory !== 'function') return;

  const EV_REQ = '__wasmce_req';
  const EV_RES = '__wasmce_res';
  const EV_EVT = '__wasmce_evt';

  // Acima disso os resultados ficam num bitset + snapshot completo da memória.
  const LIST_MAX = 2_000_000;
  const MAX_BYTES_READ = 4096;

  // Guarda referências antes que a página as altere (speedhacks, wrappers etc).
  const OrigMemory = WA.Memory;
  const OrigInstance = WA.Instance;
  const _setInterval = G.setInterval.bind(G);
  const _clearInterval = G.clearInterval.bind(G);
  const _raf = typeof G.requestAnimationFrame === 'function' ? G.requestAnimationFrame.bind(G) : null;
  const _caf = typeof G.cancelAnimationFrame === 'function' ? G.cancelAnimationFrame.bind(G) : null;
  const _now = () => (G.performance ? G.performance.now() : Date.now());
  const CustomEv = G.CustomEvent;
  const _postToParent = IS_WORKER ? G.postMessage.bind(G) : null;

  // ---------------------------------------------------------------------------
  // Eventos
  // ---------------------------------------------------------------------------
  function emit(type, data = {}) {
    try {
      if (IS_WORKER) _postToParent({ __wasmce: 'evt', event: { type, ...data } });
      else G.dispatchEvent(new CustomEv(EV_EVT, { detail: JSON.stringify({ type, ...data }) }));
    } catch {
      /* ignore */
    }
  }

  // ---------------------------------------------------------------------------
  // Registro de memórias
  // ---------------------------------------------------------------------------
  const memories = [];
  const seenMem = new WeakSet();
  const seenObj = new WeakSet();

  const isMemory = (v) => {
    try {
      return v instanceof OrigMemory;
    } catch {
      return false;
    }
  };
  const safeKeys = (o) => {
    try {
      return Object.keys(o);
    } catch {
      return [];
    }
  };
  const safeGet = (o, k) => {
    try {
      return o[k];
    } catch {
      return undefined;
    }
  };

  // ---------------------------------------------------------------------------
  // Leitura do binário wasm: região estática (dados globais) de cada memória.
  // Endereços nessa região são fixos entre execuções: são as "bases" dos ponteiros.
  // ---------------------------------------------------------------------------
  const memStatic = new WeakMap(); // Memory -> { start, end, how }
  const moduleInfo = new WeakMap(); // Module -> info do parse

  function toU8(src) {
    if (!src) return null;
    if (src instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && src instanceof SharedArrayBuffer)) return new Uint8Array(src);
    if (ArrayBuffer.isView(src)) return new Uint8Array(src.buffer, src.byteOffset, src.byteLength);
    return null;
  }

  // Lê só o necessário: imports (para contar globals importados), globals, exports e
  // os cabeçalhos dos segmentos de dados. Nunca lança: em qualquer surpresa, retorna null.
  function parseWasm(src) {
    try {
      const u = toU8(src);
      if (!u || u.length < 8 || u[0] !== 0 || u[1] !== 0x61 || u[2] !== 0x73 || u[3] !== 0x6d) return null;
      let p = 8;
      const u32 = () => {
        let r = 0;
        let m = 1;
        let b;
        do {
          b = u[p++];
          r += (b & 0x7f) * m;
          m *= 128;
        } while (b & 0x80);
        return r;
      };
      const s32 = () => {
        let r = 0;
        let shift = 0;
        let b;
        do {
          b = u[p++];
          r |= (b & 0x7f) << shift;
          shift += 7;
        } while (b & 0x80);
        if (shift < 32 && b & 0x40) r |= -1 << shift;
        return r;
      };
      const skipLeb = () => {
        while (u[p++] & 0x80);
      };
      const skipName = () => {
        const n = u32();
        p += n;
      };
      const name = () => {
        const n = u32();
        const s = new TextDecoder().decode(u.subarray(p, p + n));
        p += n;
        return s;
      };
      const valtype = () => {
        const t = u[p++];
        if (t === 0x63 || t === 0x64) skipLeb(); // (ref null? ht)
        return t;
      };
      const limits = () => {
        const flags = u32();
        skipLeb();
        if (flags & 1) skipLeb();
      };
      const globals = []; // valor inicial (i32) ou null
      // Expressão constante: i32.const / global.get / i32.add|sub|mul (extended-const).
      const constExpr = () => {
        const st = [];
        for (;;) {
          const op = u[p++];
          if (op === 0x0b) return st.length ? st[st.length - 1] : null;
          if (op === 0x41) st.push(s32());
          else if (op === 0x42) (skipLeb(), st.push(null));
          else if (op === 0x43) (p += 4, st.push(null));
          else if (op === 0x44) (p += 8, st.push(null));
          else if (op === 0x23) st.push(globals[u32()] ?? null);
          else if (op === 0xd0) (skipLeb(), st.push(null));
          else if (op === 0xd2) (u32(), st.push(null));
          else if (op === 0x6a || op === 0x6b || op === 0x6c) {
            const y = st.pop();
            const x = st.pop();
            st.push(x == null || y == null ? null : op === 0x6a ? (x + y) | 0 : op === 0x6b ? (x - y) | 0 : Math.imul(x, y));
          } else throw new Error('expr');
        }
      };

      const info = { dataStart: null, dataEnd: null, sp: null, globals: {} };
      const exportedGlobals = {};
      let firstMutI32 = null;
      while (p < u.length) {
        const id = u[p++];
        const size = u32();
        const end = p + size;
        if (id === 2) {
          for (let n = u32(); n > 0; n--) {
            skipName();
            skipName();
            const kind = u[p++];
            if (kind === 0) u32();
            else if (kind === 1) (valtype(), limits());
            else if (kind === 2) limits();
            else if (kind === 3) (valtype(), p++, globals.push(null));
            else if (kind === 4) (p++, u32());
            else throw new Error('import');
          }
        } else if (id === 6) {
          for (let n = u32(); n > 0; n--) {
            const t = valtype();
            const mut = u[p++];
            const v = constExpr();
            if (firstMutI32 === null && mut === 1 && t === 0x7f) firstMutI32 = v;
            globals.push(t === 0x7f ? v : null);
          }
        } else if (id === 7) {
          for (let n = u32(); n > 0; n--) {
            const nm = name();
            const kind = u[p++];
            const idx = u32();
            if (kind === 3) exportedGlobals[nm] = idx;
          }
        } else if (id === 11) {
          for (let n = u32(); n > 0; n--) {
            const flags = u32();
            let off = null;
            let memIdx = 0;
            if (flags === 0) off = constExpr();
            else if (flags === 2) (memIdx = u32(), (off = constExpr()));
            else if (flags !== 1) throw new Error('data');
            const len = u32();
            p += len;
            if (memIdx === 0 && off !== null && len > 0) {
              const o = off >>> 0;
              if (info.dataStart === null || o < info.dataStart) info.dataStart = o;
              if (info.dataEnd === null || o + len > info.dataEnd) info.dataEnd = o + len;
            }
          }
        }
        p = end;
      }
      info.sp = firstMutI32 === null ? null : firstMutI32 >>> 0;
      for (const nm of ['__heap_base', '__data_end', '__stack_pointer', '__global_base']) {
        const v = globals[exportedGlobals[nm]];
        if (v != null) info.globals[nm] = v >>> 0;
      }
      return info;
    } catch {
      return null;
    }
  }

  // Região estática = [início dos dados, fim dos dados + BSS). O fim do BSS não está no
  // binário: usa __heap_base/__data_end (se exportados) ou o topo da pilha quando ela
  // vem depois dos dados (layout padrão do wasm-ld); senão, estima.
  function staticRange(info, exportsObj) {
    if (!info || info.dataStart == null) return null;
    const g = (nm) => {
      try {
        const v = exportsObj && safeGet(exportsObj, nm);
        if (WA.Global && v instanceof WA.Global) return Number(v.value) >>> 0;
      } catch {
        /* ignore */
      }
      return info.globals[nm] ?? null;
    };
    const start = info.dataStart;
    const heapBase = g('__heap_base');
    const dataEndSym = g('__data_end');
    if (heapBase > start) return { start, end: heapBase, how: 'heapBase' };
    if (dataEndSym > start) return { start, end: dataEndSym, how: 'dataEnd' };
    if (info.sp > info.dataEnd) return { start, end: info.sp, how: 'stack' };
    const align = 65536;
    return { start, end: Math.ceil(info.dataEnd / align) * align + 0x100000, how: 'estimated' };
  }

  function attachStatic(mem, info, exportsObj) {
    if (!isMemory(mem) || !info || memStatic.has(mem)) return;
    const r = staticRange(info, exportsObj);
    if (!r) return;
    memStatic.set(mem, r);
    emit('memories');
  }

  // Liga a info do módulo às memórias da instância (exportadas ou importadas).
  function linkInstance(inst, imports, info) {
    if (!info) return;
    let exp = null;
    try {
      exp = inst.exports;
    } catch {
      /* ignore */
    }
    for (const k of safeKeys(exp || {})) {
      const v = safeGet(exp, k);
      if (isMemory(v)) attachStatic(v, info, exp);
    }
    if (imports && typeof imports === 'object') {
      for (const ns of safeKeys(imports)) {
        const o = safeGet(imports, ns);
        for (const k of safeKeys(o || {})) {
          const v = safeGet(o, k);
          if (isMemory(v)) attachStatic(v, info, exp);
        }
      }
    }
  }

  // instantiateStreaming/compileStreaming recebem Response: clona antes do original
  // consumir o corpo e lê o binário em paralelo.
  function teeSource(source, onInfo) {
    return Promise.resolve(source).then((r) => {
      try {
        if (r && typeof r.clone === 'function') {
          r.clone()
            .arrayBuffer()
            .then((buf) => onInfo(parseWasm(buf)))
            .catch(() => onInfo(null));
        } else onInfo(null);
      } catch {
        onInfo(null);
      }
      return r;
    });
  }

  function registerMemory(mem, source) {
    if (!isMemory(mem) || seenMem.has(mem)) return;
    seenMem.add(mem);
    let shared = false;
    try {
      shared = typeof SharedArrayBuffer !== 'undefined' && mem.buffer instanceof SharedArrayBuffer;
    } catch {
      /* ignore */
    }
    memories.push({ id: memories.length, ref: new WeakRef(mem), source, shared });
    emit('memories');
  }

  function scanObject(obj, source) {
    if (!obj || (typeof obj !== 'object' && typeof obj !== 'function')) return;
    if (isMemory(obj)) return registerMemory(obj, source);
    if (seenObj.has(obj)) return;
    seenObj.add(obj);
    for (const k of safeKeys(obj)) {
      const v = safeGet(obj, k);
      if (isMemory(v)) registerMemory(v, `${source}.${k}`);
    }
  }

  function scanImports(imports) {
    if (!imports || typeof imports !== 'object') return;
    for (const ns of safeKeys(imports)) scanObject(safeGet(imports, ns), `import ${ns}`);
  }

  function scanInstance(inst, source) {
    try {
      scanObject(inst.exports, `${source} exports`);
    } catch {
      /* ignore */
    }
  }

  function handleInstantiateResult(r, source) {
    if (!r) return;
    if (r instanceof OrigInstance) scanInstance(r, source);
    else if (r.instance instanceof OrigInstance) scanInstance(r.instance, source);
  }

  function installHooks() {
    const OrigModule = WA.Module;

    WA.Memory = new Proxy(OrigMemory, {
      construct(target, args, newTarget) {
        const m = Reflect.construct(target, args, newTarget);
        registerMemory(m, 'new WebAssembly.Memory');
        return m;
      },
    });

    if (typeof OrigModule === 'function') {
      WA.Module = new Proxy(OrigModule, {
        construct(target, args, newTarget) {
          const info = parseWasm(args[0]);
          const m = Reflect.construct(target, args, newTarget);
          if (info) moduleInfo.set(m, info);
          return m;
        },
      });
    }

    WA.Instance = new Proxy(OrigInstance, {
      construct(target, args, newTarget) {
        scanImports(args[1]);
        const inst = Reflect.construct(target, args, newTarget);
        scanInstance(inst, 'new WebAssembly.Instance');
        linkInstance(inst, args[1], moduleInfo.get(args[0]));
        return inst;
      },
    });

    const wrapAsync = (name, fn) => {
      const orig = WA[name];
      if (typeof orig !== 'function') return;
      WA[name] = new Proxy(orig, {
        apply(target, thisArg, args) {
          return fn((a) => Reflect.apply(target, thisArg, a), args);
        },
      });
    };
    const then = (p, f) => (p && typeof p.then === 'function' ? p.then((r) => (f(r), r)) : p);

    wrapAsync('compile', (call, args) => {
      const info = parseWasm(args[0]);
      return then(call(args), (m) => info && moduleInfo.set(m, info));
    });

    wrapAsync('compileStreaming', (call, args) => {
      let resolveInfo;
      const infoP = new Promise((r) => (resolveInfo = r));
      const a = [teeSource(args[0], resolveInfo), ...args.slice(1)];
      return then(call(a), (m) => infoP.then((info) => info && moduleInfo.set(m, info)));
    });

    wrapAsync('instantiate', (call, args) => {
      scanImports(args[1]);
      const isModule = typeof OrigModule === 'function' && args[0] instanceof OrigModule;
      const info = isModule ? moduleInfo.get(args[0]) : parseWasm(args[0]);
      return then(call(args), (r) => {
        handleInstantiateResult(r, 'instantiate');
        if (r && r.module && info) moduleInfo.set(r.module, info);
        linkInstance(r instanceof OrigInstance ? r : r && r.instance, args[1], info);
      });
    });

    wrapAsync('instantiateStreaming', (call, args) => {
      scanImports(args[1]);
      let resolveInfo;
      const infoP = new Promise((r) => (resolveInfo = r));
      const a = [teeSource(args[0], resolveInfo), ...args.slice(1)];
      return then(call(a), (r) => {
        handleInstantiateResult(r, 'instantiateStreaming');
        infoP.then((info) => {
          if (r && r.module && info) moduleInfo.set(r.module, info);
          linkInstance(r && r.instance, args[1], info);
        });
      });
    });

    // Fallback: qualquer acesso a instance.exports registra memórias exportadas.
    const d = Object.getOwnPropertyDescriptor(OrigInstance.prototype, 'exports');
    if (d && typeof d.get === 'function') {
      Object.defineProperty(OrigInstance.prototype, 'exports', {
        ...d,
        get: new Proxy(d.get, {
          apply(target, thisArg, args) {
            const e = Reflect.apply(target, thisArg, args);
            scanObject(e, 'exports');
            return e;
          },
        }),
      });
    }
  }

  // Procura memórias em globais conhecidos (Emscripten, Unity, Godot...), útil
  // quando a extensão foi instalada depois que a página já tinha carregado o wasm.
  function probe(obj, path, depth, budget) {
    if (!obj || typeof obj !== 'object' || budget.n <= 0) return;
    if (ArrayBuffer.isView(obj) || obj instanceof ArrayBuffer) return;
    for (const k of safeKeys(obj).slice(0, 400)) {
      if (--budget.n <= 0) return;
      const v = safeGet(obj, k);
      if (isMemory(v)) registerMemory(v, `${path}.${k}`);
      else if (depth > 0 && v && typeof v === 'object') probe(v, `${path}.${k}`, depth - 1, budget);
    }
  }

  function discoverGlobals() {
    for (const k of safeKeys(G)) {
      const v = safeGet(G, k);
      if (isMemory(v)) registerMemory(v, `window.${k}`);
    }
    const names = ['Module', 'unityInstance', 'gameInstance', 'wasmExports', 'asm', 'wasmMemory', 'Godot', 'engine', 'game'];
    for (const n of names) {
      const v = safeGet(G, n);
      if (isMemory(v)) registerMemory(v, `window.${n}`);
      else probe(v, `window.${n}`, 2, { n: 5000 });
    }
  }

  // Erros viajam como "código|param1|param2": o painel traduz (aqui não existe chrome.i18n).
  function fail(code, ...params) {
    throw new Error([code, ...params].join('|'));
  }
  const isCancel = (e) => !!e && e.message === 'cancelled';

  function getMemory(memId) {
    const entry = memories[memId];
    const mem = entry && entry.ref.deref();
    if (!mem) fail('memGone', memId);
    return mem;
  }

  // ---------------------------------------------------------------------------
  // Tipos
  // ---------------------------------------------------------------------------
  const TYPES = {
    i8: { size: 1, Arr: Int8Array, signed: true },
    u8: { size: 1, Arr: Uint8Array, signed: false },
    i16: { size: 2, Arr: Int16Array, signed: true },
    u16: { size: 2, Arr: Uint16Array, signed: false },
    i32: { size: 4, Arr: Int32Array, signed: true },
    u32: { size: 4, Arr: Uint32Array, signed: false },
    i64: { size: 8, Arr: BigInt64Array, signed: true, big: true },
    u64: { size: 8, Arr: BigUint64Array, signed: false, big: true },
    f32: { size: 4, Arr: Float32Array, float: true },
    f64: { size: 8, Arr: Float64Array, float: true },
    str8: { size: 1, str: true, enc: 'utf-8' },
    str16: { size: 2, str: true, enc: 'utf-16le' },
  };

  // Grupos de tipos buscados ao mesmo tempo. Na busca exata, inteiros comparam o
  // padrão de bits (40000 em Int16 casa com -25536), então os sem sinal são redundantes.
  const GROUPS = {
    num: ['u8', 'i16', 'i32', 'i64', 'f32', 'f64'],
    all: ['u8', 'i16', 'i32', 'i64', 'f32', 'f64', 'str8', 'str16'],
  };
  const STR_MODES = new Set(['exact', 'changed', 'unchanged']);

  // wasm é sempre little-endian.
  const DV_GET = {
    i8: (dv, a) => dv.getInt8(a),
    u8: (dv, a) => dv.getUint8(a),
    i16: (dv, a) => dv.getInt16(a, true),
    u16: (dv, a) => dv.getUint16(a, true),
    i32: (dv, a) => dv.getInt32(a, true),
    u32: (dv, a) => dv.getUint32(a, true),
    i64: (dv, a) => dv.getBigInt64(a, true),
    u64: (dv, a) => dv.getBigUint64(a, true),
    f32: (dv, a) => dv.getFloat32(a, true),
    f64: (dv, a) => dv.getFloat64(a, true),
  };
  const DV_SET = {
    i8: (dv, a, v) => dv.setInt8(a, v),
    u8: (dv, a, v) => dv.setUint8(a, v),
    i16: (dv, a, v) => dv.setInt16(a, v, true),
    u16: (dv, a, v) => dv.setUint16(a, v, true),
    i32: (dv, a, v) => dv.setInt32(a, v, true),
    u32: (dv, a, v) => dv.setUint32(a, v, true),
    i64: (dv, a, v) => dv.setBigInt64(a, v, true),
    u64: (dv, a, v) => dv.setBigUint64(a, v, true),
    f32: (dv, a, v) => dv.setFloat32(a, v, true),
    f64: (dv, a, v) => dv.setFloat64(a, v, true),
  };

  function getType(type) {
    const t = TYPES[type];
    if (!t) fail('badType', type);
    return t;
  }

  // Retorna { v, tol }. Inteiros: v é Number (ou BigInt para 64 bits), sem wrap.
  // Floats: tolerância "arredondada" conforme as casas decimais digitadas
  // ("100" casa com 99.5..100.5, "1.25" com 1.245..1.255).
  function parseValue(type, input) {
    const t = getType(type);
    const s = String(input ?? '').trim().replace(/[_\s]/g, '').replace(',', '.');
    if (!s) fail('emptyValue');
    if (t.float) {
      const v = Number(s);
      if (Number.isNaN(v)) fail('badValue', input);
      const m = /\.(\d+)/.exec(s);
      const dec = m && !/e/i.test(s) ? m[1].length : 0;
      return { v, tol: 0.5 * 10 ** -dec };
    }
    let body = s;
    let neg = false;
    if (body[0] === '-' || body[0] === '+') {
      neg = body[0] === '-';
      body = body.slice(1);
    }
    if (!/^(0x[0-9a-f]+|\d+)$/i.test(body)) fail('badValue', input);
    let b = BigInt(body);
    if (neg) b = -b;
    return { v: t.big ? b : Number(b), tol: 0 };
  }

  // Ajusta para o range do tipo (ex.: -1 em u8 vira 255).
  function wrapInt(type, v) {
    const t = getType(type);
    const bits = t.size * 8;
    const b = BigInt.asUintN(bits, BigInt(v));
    const r = t.signed ? BigInt.asIntN(bits, b) : b;
    return t.big ? r : Number(r);
  }

  // Strings
  const textEncoder = new TextEncoder();
  const textDecoders = {};
  function decodeStr(type, bytes) {
    const d = textDecoders[type] || (textDecoders[type] = new TextDecoder(TYPES[type].enc));
    return d.decode(bytes);
  }
  function encodeStr(type, s) {
    s = String(s ?? '');
    if (type === 'str8') return textEncoder.encode(s);
    const out = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      out[i * 2] = c & 0xff;
      out[i * 2 + 1] = c >>> 8;
    }
    return out;
  }
  const lowerB = (b) => (b >= 65 && b <= 90 ? b | 32 : b);
  // Em UTF-16 só o byte baixo (offset par) é letra ASCII.
  const foldAt = (type, k) => type === 'str8' || (k & 1) === 0;

  function strPattern(type, text, ci) {
    const pat = encodeStr(type, text);
    if (!pat.length) fail('emptyValue');
    if (ci) for (let k = 0; k < pat.length; k++) if (foldAt(type, k)) pat[k] = lowerB(pat[k]);
    return pat;
  }

  function matchAt(m, i, pat, ci, type) {
    if (i + pat.length > m.length) return false;
    for (let k = 0; k < pat.length; k++) {
      let b = m[i + k];
      if (ci && foldAt(type, k)) b = lowerB(b);
      if (b !== pat[k]) return false;
    }
    return true;
  }

  // Valor pronto para escrever: número/BigInt, ou bytes (strings, com tamanho fixo `len`).
  function toWritable(type, input, len) {
    const t = getType(type);
    if (t.str) {
      const enc = encodeStr(type, input);
      const n = len > 0 ? len : enc.length;
      const out = new Uint8Array(n);
      out.set(enc.subarray(0, n));
      return out;
    }
    const { v } = parseValue(type, input);
    return t.float ? v : wrapInt(type, v);
  }

  function fmt(type, v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'bigint') return v.toString();
    if (v instanceof Uint8Array) return decodeStr(type, v);
    if (type === 'f32' && Number.isFinite(v)) return String(+v.toPrecision(7));
    return String(v);
  }

  // ---------------------------------------------------------------------------
  // Predicados de busca numérica
  // ---------------------------------------------------------------------------
  const NEEDS_PREV = new Set(['increased', 'decreased', 'changed', 'unchanged', 'increasedBy', 'decreasedBy']);
  const NEEDS_VALUE = new Set(['exact', 'bigger', 'smaller', 'between', 'increasedBy', 'decreasedBy']);
  const ALL_MODES = new Set([...NEEDS_PREV, ...NEEDS_VALUE, 'unknown']);

  // Cabe em `size` bytes como inteiro com ou sem sinal?
  function fitsInt(type, v) {
    const bits = BigInt(TYPES[type].size * 8);
    const b = BigInt(v);
    return b >= -(1n << (bits - 1n)) && b < 1n << bits;
  }

  // strict: em buscas de vários tipos, valor que não cabe no tipo descarta o tipo
  // (em vez de dar a volta no range, o que geraria ruído).
  function buildPredicate(type, mode, value, value2, strict = false) {
    const t = getType(type);
    if (!ALL_MODES.has(mode)) fail('badMode', mode);
    const A = NEEDS_VALUE.has(mode) ? parseValue(type, value) : null;
    const B = mode === 'between' ? parseValue(type, value2) : null;
    const isNaNv = (x) => x !== x; // eslint-disable-line no-self-compare

    switch (mode) {
      case 'unknown':
        return () => true;
      case 'exact': {
        if (t.float) {
          const lo = A.v - A.tol;
          const hi = A.v + A.tol;
          return A.tol ? (c) => c >= lo && c < hi : (c) => c === A.v;
        }
        if (strict && !fitsInt(type, A.v)) fail('badValue', value);
        const x = wrapInt(type, A.v);
        return (c) => c === x;
      }
      case 'bigger': {
        const x = A.v;
        return (c) => c > x;
      }
      case 'smaller': {
        const x = A.v;
        return (c) => c < x;
      }
      case 'between': {
        let lo = A.v;
        let hi = B.v;
        if (lo > hi) [lo, hi] = [hi, lo];
        if (t.float) {
          lo -= A.tol;
          hi += B.tol;
        }
        return (c) => c >= lo && c <= hi;
      }
      case 'increased':
        return (c, p) => c > p;
      case 'decreased':
        return (c, p) => c < p;
      case 'changed':
        return t.float ? (c, p) => c !== p && !(isNaNv(c) && isNaNv(p)) : (c, p) => c !== p;
      case 'unchanged':
        return t.float ? (c, p) => c === p || (isNaNv(c) && isNaNv(p)) : (c, p) => c === p;
      case 'increasedBy': {
        const x = A.v;
        if (t.float) {
          const tol = A.tol;
          return (c, p) => c - p - x >= -tol && c - p - x < tol;
        }
        return (c, p) => c - p === x;
      }
      case 'decreasedBy': {
        const x = A.v;
        if (t.float) {
          const tol = A.tol;
          return (c, p) => p - c - x >= -tol && p - c - x < tol;
        }
        return (c, p) => p - c === x;
      }
      default:
        return fail('badMode', mode);
    }
  }

  // ---------------------------------------------------------------------------
  // Leitores
  // ---------------------------------------------------------------------------
  function copyBuffer(buf) {
    const out = new ArrayBuffer(buf.byteLength);
    new Uint8Array(out).set(new Uint8Array(buf));
    return out;
  }

  function positionsFor(byteLength, t, step) {
    return byteLength >= t.size ? Math.floor((byteLength - t.size) / step) + 1 : 0;
  }

  // Leitor por índice de posição (endereço = i * step).
  function makeIndexReader(buffer, type, step) {
    const t = TYPES[type];
    if (step === t.size) {
      const arr = new t.Arr(buffer, 0, Math.floor(buffer.byteLength / t.size));
      return (i) => arr[i];
    }
    const dv = new DataView(buffer);
    const get = DV_GET[type];
    return (i) => get(dv, i * step);
  }

  // Leitor por endereço.
  function makeAddrReader(buffer, type) {
    const t = TYPES[type];
    const dv = new DataView(buffer);
    const get = DV_GET[type];
    if (t.size === 1) return (a) => get(dv, a);
    const arr = new t.Arr(buffer, 0, Math.floor(buffer.byteLength / t.size));
    const shift = Math.log2(t.size);
    const mask = t.size - 1;
    return (a) => ((a & mask) === 0 ? arr[a >>> shift] : get(dv, a));
  }

  // ---------------------------------------------------------------------------
  // Controle de execução (yield/progresso/cancelamento)
  // ---------------------------------------------------------------------------
  const chan = new MessageChannel();
  const tickQueue = [];
  chan.port1.onmessage = () => {
    const r = tickQueue.shift();
    if (r) r();
  };
  const tick = () =>
    new Promise((r) => {
      tickQueue.push(r);
      chan.port2.postMessage(0);
    });

  let busy = false;
  let cancelRequested = false;

  class Ticker {
    constructor(total) {
      this.total = Math.max(1, total);
      this.last = _now();
      this.base = 0;
    }

    async step(done) {
      const now = _now();
      if (now - this.last < 30) return;
      this.last = now;
      if (cancelRequested) fail('cancelled');
      emit('progress', { ratio: Math.min(1, (this.base + done) / this.total) });
      await tick();
      if (cancelRequested) fail('cancelled');
    }
  }

  async function runExclusive(fn) {
    if (busy) fail('busy');
    busy = true;
    cancelRequested = false;
    const t0 = _now();
    try {
      const result = await fn();
      emit('progress', { ratio: 1 });
      return { ...result, busy: false, elapsed: Math.round(_now() - t0) };
    } finally {
      busy = false;
      cancelRequested = false;
    }
  }

  // Acumula índices numa lista; vira bitset se passar de LIST_MAX.
  class Collector {
    constructor(positions) {
      this.positions = positions;
      this.list = new Uint32Array(Math.min(1024, Math.max(1, positions)));
      this.n = 0;
      this.bits = null;
    }

    add(i) {
      if (this.bits) {
        this.bits[i >>> 5] |= 1 << (i & 31);
        this.n++;
        return;
      }
      if (this.n === this.list.length) {
        if (this.list.length >= LIST_MAX) {
          this.toBits();
          this.add(i);
          return;
        }
        const grown = new Uint32Array(Math.min(this.list.length * 2, LIST_MAX));
        grown.set(this.list);
        this.list = grown;
      }
      this.list[this.n++] = i;
    }

    toBits() {
      const bits = new Uint32Array(Math.ceil(this.positions / 32));
      for (let k = 0; k < this.n; k++) {
        const i = this.list[k];
        bits[i >>> 5] |= 1 << (i & 31);
      }
      this.bits = bits;
      this.list = null;
    }
  }

  function popcount(x) {
    x -= (x >>> 1) & 0x55555555;
    x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
    return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  }

  // ---------------------------------------------------------------------------
  // Sub-buscas: uma por tipo. Estados são imutáveis (cada busca gera novos), o que
  // deixa o "desfazer" barato. Tipos de estado:
  //   list: addrs (Uint32Array) + prev (TypedArray do tipo)
  //   bits: bits (1 bit por posição) + snap (cópia da memória, compartilhada entre subs)
  //   str:  addrs + prevBytes (len bytes por resultado)
  // ---------------------------------------------------------------------------
  function emptySub(type) {
    const t = TYPES[type];
    if (t.str) return { type, kind: 'str', len: 0, ci: false, addrs: new Uint32Array(0), prevBytes: new Uint8Array(0), count: 0 };
    return { type, kind: 'list', step: t.size, positions: 0, addrs: new Uint32Array(0), prev: new t.Arr(0), count: 0 };
  }

  function firstWork(type, byteLength, aligned) {
    const t = TYPES[type];
    return t.str ? byteLength : positionsFor(byteLength, t, aligned ? t.size : 1);
  }

  async function numFirst(snap, type, aligned, mode, value, value2, ticker, strict) {
    const t = TYPES[type];
    const step = aligned ? t.size : 1;
    const positions = positionsFor(snap.byteLength, t, step);
    if (positions > 0xffffffff) fail('tooLarge');
    const base = { type, step, positions };

    if (mode === 'unknown') {
      const bits = new Uint32Array(Math.ceil(positions / 32)).fill(0xffffffff);
      const rem = positions & 31;
      if (rem) bits[bits.length - 1] = 2 ** rem - 1;
      return { ...base, kind: 'bits', bits, snap, count: positions };
    }

    const pred = buildPredicate(type, mode, value, value2, strict);
    const read = makeIndexReader(snap, type, step);
    const col = new Collector(positions);
    for (let i = 0; i < positions; i++) {
      if ((i & 0xffff) === 0 && i) await ticker.step(i);
      if (pred(read(i))) col.add(i);
    }

    if (col.bits) return { ...base, kind: 'bits', bits: col.bits, snap, count: col.n };
    const n = col.n;
    const addrs = new Uint32Array(n);
    const prev = new t.Arr(n);
    for (let k = 0; k < n; k++) {
      const i = col.list[k];
      addrs[k] = i * step;
      prev[k] = read(i);
    }
    return { ...base, kind: 'list', addrs, prev, count: n };
  }

  function listFromBits(bits, positions, read, step, type, expected) {
    const t = TYPES[type];
    const addrs = new Uint32Array(expected);
    const prev = new t.Arr(expected);
    let n = 0;
    for (let w = 0; w < bits.length; w++) {
      let word = bits[w];
      const base = w * 32;
      while (word) {
        const b = 31 - Math.clz32(word & -word);
        word &= word - 1;
        const i = base + b;
        if (i >= positions || n >= expected) continue;
        addrs[n] = i * step;
        prev[n] = read(i);
        n++;
      }
    }
    return { addrs: n === expected ? addrs : addrs.slice(0, n), prev: n === expected ? prev : prev.slice(0, n), count: n };
  }

  async function numNext(old, mode, value, value2, mem, cur, ticker, strict) {
    const t = TYPES[old.type];
    const pred = buildPredicate(old.type, mode, value, value2, strict);
    const base = { type: old.type, step: old.step, positions: old.positions };

    if (old.kind === 'list') {
      const n = old.count;
      const addrs = new Uint32Array(n);
      const prev = new t.Arr(n);
      let w = 0;
      let buf = mem.buffer;
      let read = makeAddrReader(buf, old.type);
      let len = buf.byteLength;
      for (let k = 0; k < n; k++) {
        if ((k & 0xffff) === 0 && k) {
          await ticker.step(k);
          // A memória pode ter crescido (buffer antigo fica detached).
          buf = mem.buffer;
          read = makeAddrReader(buf, old.type);
          len = buf.byteLength;
        }
        const a = old.addrs[k];
        if (a + t.size > len) continue;
        const c = read(a);
        if (pred(c, old.prev[k])) {
          addrs[w] = a;
          prev[w] = c;
          w++;
        }
      }
      return { ...base, kind: 'list', addrs: addrs.slice(0, w), prev: prev.slice(0, w), count: w };
    }

    const rPrev = makeIndexReader(old.snap, old.type, old.step);
    const rCur = makeIndexReader(cur, old.type, old.step);
    const maxPos = Math.min(old.positions, positionsFor(cur.byteLength, t, old.step));
    const bits = new Uint32Array(old.bits.length);
    let count = 0;
    for (let w = 0; w < old.bits.length; w++) {
      if ((w & 0x3fff) === 0 && w) await ticker.step(w);
      let word = old.bits[w];
      if (!word) continue;
      let out = 0;
      const wb = w * 32;
      while (word) {
        const b = 31 - Math.clz32(word & -word);
        word &= word - 1;
        const i = wb + b;
        if (i < maxPos && pred(rCur(i), rPrev(i))) {
          out |= 1 << b;
          count++;
        }
      }
      bits[w] = out;
    }
    if (count <= LIST_MAX) return { ...base, kind: 'list', ...listFromBits(bits, maxPos, rCur, old.step, old.type, count) };
    return { ...base, kind: 'bits', bits, snap: cur, count };
  }

  function strFinish(type, len, ci, addrsList, n, bytes) {
    const addrs = addrsList.slice(0, n);
    const prevBytes = new Uint8Array(n * len);
    for (let k = 0; k < n; k++) prevBytes.set(bytes.subarray(addrs[k], addrs[k] + len), k * len);
    return { type, kind: 'str', len, ci, addrs, prevBytes, count: n };
  }

  async function strFirst(snap, type, mode, value, ci, ticker) {
    if (mode !== 'exact') fail('strMode');
    const pat = strPattern(type, value, ci);
    const m = new Uint8Array(snap);
    const end = m.length - pat.length + 1;
    const first = pat[0];
    let addrs = new Uint32Array(256);
    let n = 0;
    let truncated = false;
    for (let i = 0; i < end; i++) {
      if ((i & 0xffff) === 0 && i) await ticker.step(i);
      if ((ci ? lowerB(m[i]) : m[i]) !== first || !matchAt(m, i, pat, ci, type)) continue;
      if (n === addrs.length) {
        if (n >= LIST_MAX) {
          truncated = true;
          break;
        }
        const g = new Uint32Array(Math.min(n * 2, LIST_MAX));
        g.set(addrs);
        addrs = g;
      }
      addrs[n++] = i;
    }
    return { ...strFinish(type, pat.length, ci, addrs, n, m), truncated };
  }

  async function strNext(old, mode, value, mem, ticker) {
    if (!STR_MODES.has(mode)) fail('strMode');
    const live = new Uint8Array(mem.buffer);
    const pat = mode === 'exact' ? strPattern(old.type, value, old.ci) : null;
    const len = pat ? pat.length : old.len;
    const keep = new Uint32Array(old.count);
    let n = 0;
    for (let k = 0; k < old.count; k++) {
      if ((k & 0xffff) === 0 && k) await ticker.step(k);
      const a = old.addrs[k];
      if (a + len > live.length) continue;
      let ok;
      if (pat) {
        ok = matchAt(live, a, pat, old.ci, old.type);
      } else {
        let same = true;
        const p = k * old.len;
        for (let j = 0; j < old.len; j++) {
          if (live[a + j] !== old.prevBytes[p + j]) {
            same = false;
            break;
          }
        }
        ok = mode === 'unchanged' ? same : !same;
      }
      if (ok) keep[n++] = a;
    }
    return strFinish(old.type, len, old.ci, keep, n, live);
  }

  // ---------------------------------------------------------------------------
  // Busca (orquestra as sub-buscas)
  // ---------------------------------------------------------------------------
  let scan = null;

  const typesFor = (type) => GROUPS[type] || [getType(type) && type];

  function validateSingle(type, mode, value, value2, ci) {
    if (TYPES[type].str) {
      if (!STR_MODES.has(mode)) fail('strMode');
      if (mode === 'exact') strPattern(type, value, ci);
    } else {
      buildPredicate(type, mode, value, value2);
    }
  }

  function scanInfo(s = scan) {
    if (!s) return null;
    return {
      memId: s.memId,
      type: s.type,
      multi: s.multi,
      aligned: s.aligned,
      caseInsensitive: s.ci,
      kind: s.subs.length === 1 ? s.subs[0].kind : 'multi',
      count: s.subs.reduce((n, x) => n + x.count, 0),
      perType: s.multi ? Object.fromEntries(s.subs.map((x) => [x.type, x.count])) : null,
      truncated: s.subs.some((x) => x.truncated),
      scanNo: s.scanNo,
      lastMode: s.lastMode,
      canUndo: !!s.previous,
    };
  }

  function status() {
    return { scan: scanInfo(), busy };
  }

  async function firstScan({ memId, type, mode, value, value2, aligned = true, caseInsensitive = false }) {
    const types = typesFor(type);
    const multi = types.length > 1;
    const ci = !!caseInsensitive;
    if (NEEDS_PREV.has(mode)) fail('nextOnly');
    if (!ALL_MODES.has(mode)) fail('badMode', mode);
    if (!multi) validateSingle(type, mode, value, value2, ci);
    const mem = getMemory(memId);

    return runExclusive(async () => {
      scan = null;
      // Um snapshot só, compartilhado por todas as sub-buscas.
      const snap = copyBuffer(mem.buffer);
      const works = types.map((ty) => firstWork(ty, snap.byteLength, aligned));
      const ticker = new Ticker(works.reduce((a, b) => a + b, 0));
      const subs = [];
      for (let k = 0; k < types.length; k++) {
        const ty = types[k];
        ticker.base = works.slice(0, k).reduce((a, b) => a + b, 0);
        try {
          subs.push(
            TYPES[ty].str
              ? await strFirst(snap, ty, mode, value, ci, ticker)
              : await numFirst(snap, ty, aligned, mode, value, value2, ticker, multi),
          );
        } catch (e) {
          // Em "todos os tipos", valor inválido para um tipo só zera aquele tipo.
          if (!multi || isCancel(e)) throw e;
          subs.push(emptySub(ty));
        }
      }
      scan = { memId, type, multi, aligned, ci, subs, scanNo: 1, lastMode: mode, previous: null };
      return status();
    });
  }

  async function nextScan({ mode, value, value2 }) {
    if (!scan) fail('noScan');
    if (mode === 'unknown') fail('firstOnly');
    if (!ALL_MODES.has(mode)) fail('badMode', mode);
    const old = scan;
    if (!old.multi) validateSingle(old.type, mode, value, value2, old.ci);
    const mem = getMemory(old.memId);

    return runExclusive(async () => {
      const cur = old.subs.some((s) => s.kind === 'bits') ? copyBuffer(mem.buffer) : null;
      const works = old.subs.map((s) => (s.kind === 'bits' ? s.bits.length : s.count));
      const ticker = new Ticker(works.reduce((a, b) => a + b, 0));
      const subs = [];
      for (let k = 0; k < old.subs.length; k++) {
        const s = old.subs[k];
        ticker.base = works.slice(0, k).reduce((a, b) => a + b, 0);
        if (s.count === 0) {
          subs.push(s);
          continue;
        }
        try {
          subs.push(
            s.kind === 'str'
              ? await strNext(s, mode, value, mem, ticker)
              : await numNext(s, mode, value, value2, mem, cur, ticker, old.multi),
          );
        } catch (e) {
          if (!old.multi || isCancel(e)) throw e;
          subs.push(emptySub(s.type));
        }
      }
      // Desfazer só quando o estado anterior é barato (sem bitset + snapshot).
      const cheap = old.subs.every((s) => s.kind !== 'bits');
      scan = { ...old, subs, scanNo: old.scanNo + 1, lastMode: mode, previous: cheap ? { ...old, previous: null } : null };
      return status();
    });
  }

  function undoScan() {
    if (busy) fail('busy');
    if (!scan || !scan.previous) fail('noUndo');
    scan = scan.previous;
    return status();
  }

  function resetScan() {
    if (busy) cancelRequested = true;
    scan = null;
    return status();
  }

  function cancel() {
    if (busy) cancelRequested = true;
    return status();
  }

  function subRows(s, skip, limit, buf, rows) {
    const t = TYPES[s.type];
    const len = buf.byteLength;

    if (s.kind === 'str') {
      const live = new Uint8Array(buf);
      const end = Math.min(s.count, skip + limit);
      for (let k = skip; k < end; k++) {
        const a = s.addrs[k];
        rows.push({
          addr: a,
          type: s.type,
          len: s.len,
          value: a + s.len <= len ? decodeStr(s.type, live.slice(a, a + s.len)) : null,
          prev: decodeStr(s.type, s.prevBytes.subarray(k * s.len, (k + 1) * s.len)),
        });
      }
      return;
    }

    const readCur = makeAddrReader(buf, s.type);
    if (s.kind === 'list') {
      const end = Math.min(s.count, skip + limit);
      for (let k = skip; k < end; k++) {
        const a = s.addrs[k];
        rows.push({
          addr: a,
          type: s.type,
          value: a + t.size <= len ? fmt(s.type, readCur(a)) : null,
          prev: fmt(s.type, s.prev[k]),
        });
      }
      return;
    }

    const readPrev = makeIndexReader(s.snap, s.type, s.step);
    const target = rows.length + limit;
    for (let w = 0; w < s.bits.length && rows.length < target; w++) {
      let word = s.bits[w];
      if (!word) continue;
      const pc = popcount(word);
      if (skip >= pc) {
        skip -= pc;
        continue;
      }
      while (word && rows.length < target) {
        const b = 31 - Math.clz32(word & -word);
        word &= word - 1;
        if (skip > 0) {
          skip--;
          continue;
        }
        const i = w * 32 + b;
        const a = i * s.step;
        rows.push({
          addr: a,
          type: s.type,
          value: a + t.size <= len ? fmt(s.type, readCur(a)) : null,
          prev: fmt(s.type, readPrev(i)),
        });
      }
    }
  }

  function getResults({ offset = 0, limit = 200 } = {}) {
    if (!scan) return { count: 0, rows: [] };
    const s = scan;
    const buf = getMemory(s.memId).buffer;
    limit = Math.max(0, Math.min(1000, limit | 0));
    const rows = [];
    let skip = Math.max(0, offset | 0);
    for (const sub of s.subs) {
      if (rows.length >= limit) break;
      if (skip >= sub.count) {
        skip -= sub.count;
        continue;
      }
      subRows(sub, skip, limit - rows.length, buf, rows);
      skip = 0;
    }
    return { count: scanInfo(s).count, rows };
  }

  // ---------------------------------------------------------------------------
  // Leitura / escrita / freeze
  // ---------------------------------------------------------------------------
  const sizeOf = (type, len) => (TYPES[type].str ? len | 0 : TYPES[type].size);

  // Segue uma cadeia de ponteiros: p = base; para cada offset, p = u32[p] + offset.
  function resolveAddr(mem, addr, offsets) {
    if (!offsets || !offsets.length) return addr;
    const buf = mem.buffer;
    const dv = new DataView(buf);
    let p = addr >>> 0;
    for (const off of offsets) {
      if (p + 4 > buf.byteLength) return null;
      p = (dv.getUint32(p, true) + (off | 0)) >>> 0;
    }
    return p;
  }

  // Número/BigInt, ou cópia dos bytes para strings.
  function readRaw(mem, addr, type, len) {
    const n = sizeOf(type, len);
    const buf = mem.buffer;
    if (!(addr >= 0) || n <= 0 || addr + n > buf.byteLength) return null;
    if (TYPES[type].str) return new Uint8Array(buf, addr, n).slice();
    return DV_GET[type](new DataView(buf), addr);
  }

  function writeRaw(mem, addr, type, raw) {
    const buf = mem.buffer;
    const n = TYPES[type].str ? raw.length : TYPES[type].size;
    if (!(addr >= 0) || addr + n > buf.byteLength) return false;
    if (TYPES[type].str) new Uint8Array(buf, addr, n).set(raw);
    else DV_SET[type](new DataView(buf), addr, raw);
    return true;
  }

  function read({ memId, addr, type, len, offsets }) {
    getType(type);
    const mem = getMemory(memId);
    const a = resolveAddr(mem, addr, offsets);
    return a === null ? null : fmt(type, readRaw(mem, a, type, len));
  }

  function resolveMany({ items = [] }) {
    return items.map((it) => {
      try {
        return resolveAddr(getMemory(it.memId), it.addr, it.offsets);
      } catch {
        return null;
      }
    });
  }

  function readMany({ items = [] }) {
    return items.map((it) => {
      try {
        return read(it);
      } catch {
        return null;
      }
    });
  }

  function write({ memId, addr, type, value, len, offsets }) {
    const mem = getMemory(memId);
    const raw = toWritable(type, value, len);
    const a = resolveAddr(mem, addr, offsets);
    if (a === null || !writeRaw(mem, a, type, raw)) fail('outOfRange');
    return fmt(type, readRaw(mem, a, type, TYPES[type].str ? raw.length : len));
  }

  function readBytes({ memId, addr, length = 256 }) {
    const buf = getMemory(memId).buffer;
    const start = Math.max(0, Math.min(addr | 0, buf.byteLength));
    const n = Math.max(0, Math.min(length | 0, MAX_BYTES_READ, buf.byteLength - start));
    return { addr: start, size: buf.byteLength, bytes: Array.from(new Uint8Array(buf, start, n)) };
  }

  const freezes = new Map();

  function stopFreeze(f) {
    if (f.timer != null) _clearInterval(f.timer);
    if (f.raf != null && _caf) _caf(f.raf);
    f.stopped = true;
  }

  // interval > 0: setInterval(ms). interval <= 0: a cada frame (requestAnimationFrame).
  // Com offsets, a cadeia é resolvida de novo a cada aplicação (o objeto pode mudar de lugar).
  function freeze({ key, memId, addr, type, value, interval = 100, len, offsets }) {
    if (!key) fail('noKey');
    getType(type);
    const mem = getMemory(memId);
    const a0 = resolveAddr(mem, addr, offsets);
    const raw =
      value === undefined || value === null || value === ''
        ? a0 === null
          ? null
          : readRaw(mem, a0, type, len)
        : toWritable(type, value, len);
    if (raw === null) fail('outOfRange');

    const old = freezes.get(key);
    if (old) stopFreeze(old);

    const f = { key, memId, addr, type, raw, interval: Number(interval) || 0, timer: null, raf: null, stopped: false };
    const apply = () => {
      try {
        const a = resolveAddr(mem, addr, offsets);
        if (a !== null) writeRaw(mem, a, type, f.raw);
      } catch {
        /* ignore */
      }
    };
    apply();
    if (f.interval > 0 || !_raf) {
      f.timer = _setInterval(apply, Math.max(1, f.interval || 16));
    } else {
      const loop = () => {
        if (f.stopped) return;
        apply();
        f.raf = _raf(loop);
      };
      f.raf = _raf(loop);
    }
    freezes.set(key, f);
    return { key, value: fmt(type, raw) };
  }

  function unfreeze({ key }) {
    const f = freezes.get(key);
    if (f) {
      stopFreeze(f);
      freezes.delete(key);
    }
    return true;
  }

  function unfreezeAll() {
    for (const f of freezes.values()) stopFreeze(f);
    freezes.clear();
    return true;
  }

  function listFreezes() {
    return [...freezes.values()].map((f) => ({ key: f.key, value: fmt(f.type, f.raw), interval: f.interval }));
  }

  // ---------------------------------------------------------------------------
  // Busca de ponteiros (pointer scan), no estilo do Cheat Engine:
  //  1. mapa reverso: todo u32 alinhado cujo valor parece um ponteiro -> (valor, endereço),
  //     ordenado por valor (radix sort);
  //  2. busca em largura de trás pra frente a partir do alvo: para cada endereço X, acha
  //     os slots cujo valor está em [X - maxOffset, X]; slot na região estática = base
  //     encontrada; senão, vira alvo do próximo nível.
  // ---------------------------------------------------------------------------
  const PTR_MAX_CANDIDATES = 48_000_000;
  const PTR_MAX_NODES = 4_000_000;

  async function sortPairs(vals, addrs, ticker, base) {
    const n = vals.length;
    let tv = new Uint32Array(n);
    let ta = new Uint32Array(n);
    const count = new Uint32Array(65537);
    for (const shift of [0, 16]) {
      count.fill(0);
      for (let i = 0; i < n; i++) count[((vals[i] >>> shift) & 0xffff) + 1]++;
      for (let k = 0; k < 65536; k++) count[k + 1] += count[k];
      for (let i = 0; i < n; i++) {
        if ((i & 0xfffff) === 0 && i) await ticker.step(base + (shift ? n : 0) + i);
        const d = (vals[i] >>> shift) & 0xffff;
        const j = count[d]++;
        tv[j] = vals[i];
        ta[j] = addrs[i];
      }
      [vals, tv] = [tv, vals];
      [addrs, ta] = [ta, addrs];
    }
    return [vals, addrs];
  }

  function lowerBound(arr, x) {
    let lo = 0;
    let hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  async function pointerScan({ memId, target, maxLevel = 4, maxOffset = 0x1000, staticStart, staticEnd, maxResults = 10000 }) {
    const mem = getMemory(memId);
    target = Number(target) >>> 0;
    maxLevel = Math.max(1, Math.min(10, maxLevel | 0));
    maxOffset = Math.max(0, Math.min(0x100000, maxOffset | 0));
    maxResults = Math.max(1, Math.min(200000, maxResults | 0));
    staticStart = Number(staticStart) >>> 0;
    staticEnd = Number(staticEnd) >>> 0;
    if (!(staticEnd > staticStart)) fail('badRange');

    return runExclusive(async () => {
      const buf = copyBuffer(mem.buffer);
      const size = buf.byteLength;
      if (target >= size) fail('outOfRange');
      const words = new Uint32Array(buf, 0, size >>> 2);
      const n = words.length;
      // Ponteiros apontam para dados ou heap (>= início da região estática) e são alinhados.
      const minPtr = Math.max(4, Math.min(staticStart, 1024));
      const ticker = new Ticker(n * 4);

      let cnt = 0;
      for (let i = 0; i < n; i++) {
        if ((i & 0xfffff) === 0 && i) await ticker.step(i);
        const v = words[i];
        if (v >= minPtr && v < size && (v & 3) === 0) cnt++;
      }
      if (cnt > PTR_MAX_CANDIDATES) fail('tooManyPointers', cnt);
      let vals = new Uint32Array(cnt);
      let addrs = new Uint32Array(cnt);
      for (let i = 0, k = 0; i < n; i++) {
        if ((i & 0xfffff) === 0 && i) await ticker.step(n + i);
        const v = words[i];
        if (v >= minPtr && v < size && (v & 3) === 0) {
          vals[k] = v;
          addrs[k] = i << 2;
          k++;
        }
      }
      [vals, addrs] = await sortPairs(vals, addrs, ticker, 2 * n);

      // Árvore de nós: cada nó é um slot (endereço) + offset até o endereço do nó pai.
      let cap = 1 << 16;
      let nodeAddr = new Uint32Array(cap);
      let nodeOff = new Uint32Array(cap);
      let nodeParent = new Int32Array(cap);
      let nodes = 1;
      nodeAddr[0] = target;
      nodeParent[0] = -1;
      const addNode = (a, off, parent) => {
        if (nodes === cap) {
          cap *= 2;
          const na = new Uint32Array(cap);
          na.set(nodeAddr);
          nodeAddr = na;
          const no = new Uint32Array(cap);
          no.set(nodeOff);
          nodeOff = no;
          const np = new Int32Array(cap);
          np.set(nodeParent);
          nodeParent = np;
        }
        nodeAddr[nodes] = a;
        nodeOff[nodes] = off;
        nodeParent[nodes] = parent;
        return nodes++;
      };

      const visited = new Uint32Array(Math.ceil(n / 32));
      const results = [];
      let truncated = false;
      let frontier = [0];
      for (let level = 1; level <= maxLevel && frontier.length && !truncated; level++) {
        const next = [];
        ticker.total = Math.max(1, frontier.length);
        ticker.base = 0;
        for (let f = 0; f < frontier.length && !truncated; f++) {
          if ((f & 0xfff) === 0 && f) await ticker.step(f);
          const node = frontier[f];
          const X = nodeAddr[node];
          const lo = X >= maxOffset ? X - maxOffset : 0;
          for (let k = lowerBound(vals, lo); k < vals.length && vals[k] <= X; k++) {
            const a = addrs[k];
            if (a >= staticStart && a < staticEnd) {
              results.push(addNode(a, X - vals[k], node));
              if (results.length >= maxResults) {
                truncated = true;
                break;
              }
            } else if (level < maxLevel) {
              const slot = a >>> 2;
              const bit = 1 << (slot & 31);
              if (visited[slot >>> 5] & bit) continue;
              visited[slot >>> 5] |= bit;
              next.push(addNode(a, X - vals[k], node));
            }
            if (nodes >= PTR_MAX_NODES) {
              truncated = true;
              break;
            }
          }
        }
        frontier = next;
      }

      const chains = results.map((id) => {
        const offsets = [];
        for (let c = id; c !== 0; c = nodeParent[c]) offsets.push(nodeOff[c]);
        return { base: nodeAddr[id], offsets };
      });
      return { count: chains.length, truncated, chains };
    });
  }

  // Filtra cadeias: mode 'addr' = ainda resolve para `addr`; 'value' = o valor no fim é `value`.
  function pointerRescan({ memId, chains = [], mode, addr, type, value, len }) {
    const mem = getMemory(memId);
    let test;
    if (mode === 'addr') {
      const want = Number(addr) >>> 0;
      test = (a) => a === want;
    } else {
      const t = getType(type);
      if (t.str) {
        const want = String(value ?? '');
        test = (a) => {
          const v = fmt(type, readRaw(mem, a, type, len));
          return v !== null && v.replace(/\0+$/, '') === want;
        };
      } else {
        const pred = buildPredicate(type, 'exact', value);
        test = (a) => {
          const v = readRaw(mem, a, type);
          return v !== null && pred(v);
        };
      }
    }
    const keep = [];
    chains.forEach((c, i) => {
      const a = resolveAddr(mem, c.base, c.offsets);
      if (a !== null && test(a)) keep.push(i);
    });
    return { keep };
  }

  function listMemories() {
    discoverGlobals();
    const out = [];
    for (const m of memories) {
      const mem = m.ref.deref();
      if (!mem) continue;
      let size = 0;
      try {
        size = mem.buffer.byteLength;
      } catch {
        /* ignore */
      }
      out.push({ id: m.id, size, source: m.source, shared: m.shared, static: memStatic.get(mem) || null });
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // Dispatcher local
  // ---------------------------------------------------------------------------
  const handlers = {
    ping: () => ({ url: String(G.location && G.location.href) }),
    listMemories,
    status,
    firstScan,
    nextScan,
    undoScan,
    resetScan,
    cancel,
    getResults,
    read,
    readMany,
    write,
    readBytes,
    resolveMany,
    pointerScan,
    pointerRescan,
    freeze,
    unfreeze,
    unfreezeAll,
    listFreezes,
  };

  async function localCall(cmd, args) {
    const h = Object.prototype.hasOwnProperty.call(handlers, cmd) ? handlers[cmd] : null;
    if (!h) fail('unknownCmd', cmd);
    return h(args || {});
  }

  // ---------------------------------------------------------------------------
  // Modo worker: responde ao engine da página via postMessage
  // ---------------------------------------------------------------------------
  function setupWorker(origUrl) {
    const resolve = (u) => {
      try {
        return new URL(u, origUrl).href;
      } catch {
        return u;
      }
    };

    // O script roda a partir de um blob: corrige tudo que resolve URL relativa.
    const loc = new URL(origUrl);
    try {
      Object.defineProperty(G, 'location', { get: () => loc, configurable: true });
    } catch {
      /* ignore */
    }
    if (typeof G.fetch === 'function') {
      const origFetch = G.fetch;
      G.fetch = function (input, init) {
        if (typeof input === 'string' || input instanceof URL) input = resolve(String(input));
        return origFetch.call(this, input, init);
      };
    }
    if (typeof G.importScripts === 'function') {
      const origImport = G.importScripts;
      G.importScripts = function (...urls) {
        return origImport.apply(this, urls.map((u) => resolve(String(u))));
      };
    }
    if (G.XMLHttpRequest) {
      const origOpen = G.XMLHttpRequest.prototype.open;
      G.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
        return origOpen.call(this, method, resolve(String(url)), ...rest);
      };
    }
    if (typeof G.Worker === 'function') {
      G.Worker = new Proxy(G.Worker, {
        construct(target, args, newTarget) {
          if (typeof args[0] === 'string' || args[0] instanceof URL) args[0] = resolve(String(args[0]));
          return Reflect.construct(target, args, newTarget);
        },
      });
    }

    // Registrado antes do script do jogo: consegue barrar as mensagens do engine.
    G.addEventListener('message', async (e) => {
      const d = e.data;
      if (!d || d.__wasmce !== 'req') return;
      e.stopImmediatePropagation();
      let res;
      try {
        res = { __wasmce: 'res', id: d.id, ok: true, result: await localCall(d.cmd, d.args) };
      } catch (err) {
        res = { __wasmce: 'res', id: d.id, ok: false, error: String((err && err.message) || err) };
      }
      try {
        _postToParent(res);
      } catch {
        /* ignore */
      }
    });
    _postToParent({ __wasmce: 'ready' });
  }

  // ---------------------------------------------------------------------------
  // Modo página: roteia comandos entre o contexto local (0) e os workers (1..n).
  // IDs de memória expostos ao painel: "<ctx>.<id local>".
  // ---------------------------------------------------------------------------
  function setupWindow() {
    const contexts = new Map();
    contexts.set(0, { label: null, call: (cmd, args) => localCall(cmd, args), alive: true });
    let nextCtx = 1;
    let scanCtx = null;
    const freezeCtx = new Map();
    const LONG_CMDS = new Set(['firstScan', 'nextScan', 'pointerScan', 'pointerRescan']);
    const WORKER_TIMEOUT = 6000;

    const gid = (ctx, local) => `${ctx}.${local}`;
    const parseGid = (memId) => {
      const s = String(memId);
      const i = s.indexOf('.');
      if (i < 0) return { ctx: 0, local: Number(s) };
      return { ctx: Number(s.slice(0, i)), local: Number(s.slice(i + 1)) };
    };
    const getCtx = (ctx) => {
      const c = contexts.get(ctx);
      if (!c || !c.alive) fail('workerGone');
      return c;
    };
    const mapStatus = (st, ctx) => {
      if (st && st.scan) st.scan.memId = gid(ctx, st.scan.memId);
      return st;
    };
    const callMem = (memId, cmd, args) => {
      const { ctx, local } = parseGid(memId);
      return { ctx, p: getCtx(ctx).call(cmd, { ...args, memId: local }) };
    };
    const callScan = async (cmd, args) => {
      if (scanCtx === null) return localCall(cmd, args);
      return mapStatus(await getCtx(scanCtx).call(cmd, args), scanCtx);
    };

    function attachWorker(worker, url, onReady) {
      const ctxId = nextCtx++;
      const pending = new Map();
      let seq = 0;
      const ctx = {
        label: (() => {
          try {
            return new URL(url).pathname.split('/').pop() || url;
          } catch {
            return String(url);
          }
        })(),
        alive: true,
        call(cmd, args) {
          return new Promise((resolve, reject) => {
            const id = ++seq;
            const timer = LONG_CMDS.has(cmd)
              ? null
              : setTimeout(() => {
                  pending.delete(id);
                  reject(new Error('workerTimeout'));
                }, WORKER_TIMEOUT);
            pending.set(id, { resolve, reject, timer });
            try {
              workerPost.call(worker, { __wasmce: 'req', id, cmd, args });
            } catch (err) {
              pending.delete(id);
              if (timer) clearTimeout(timer);
              reject(err);
            }
          });
        },
      };
      worker.addEventListener('message', (e) => {
        const d = e.data;
        if (!d || (d.__wasmce !== 'res' && d.__wasmce !== 'evt' && d.__wasmce !== 'ready')) return;
        e.stopImmediatePropagation();
        if (d.__wasmce === 'ready') {
          onReady();
          return;
        }
        if (d.__wasmce === 'evt') {
          if (d.event && d.event.type) emit(d.event.type, d.event);
          return;
        }
        const p = pending.get(d.id);
        if (!p) return;
        pending.delete(d.id);
        if (p.timer) clearTimeout(p.timer);
        if (d.ok) p.resolve(d.result);
        else p.reject(new Error(d.error));
      });
      workerCtx.set(worker, ctxId);
      contexts.set(ctxId, ctx);
      return ctx;
    }

    const workerCtx = new WeakMap();
    const pendingWorkers = new Set();
    let blobBlocked = false;
    const cloneWorkerEvent = (e) => {
      if (e.type !== 'error') return new MessageEvent(e.type, { data: e.data, ports: e.ports ? [...e.ports] : [] });
      if (G.ErrorEvent && e instanceof G.ErrorEvent) {
        const { message, filename, lineno, colno, error } = e;
        return new ErrorEvent('error', { message, filename, lineno, colno, error, cancelable: true });
      }
      return new Event('error', { cancelable: true });
    };
    const OrigWorker = G.Worker;
    const workerPost = typeof OrigWorker === 'function' ? OrigWorker.prototype.postMessage : null;
    if (typeof OrigWorker === 'function' && typeof Blob === 'function' && G.URL && URL.createObjectURL) {
      const origTerminate = OrigWorker.prototype.terminate;
      const engineSrc = `(${wasmCEEngine.toString()})`;
      const makeBlobUrl = (src, type) => URL.createObjectURL(new Blob([src], { type }));

      G.Worker = new Proxy(OrigWorker, {
        construct(target, args, newTarget) {
          const [url, opts] = args;
          let abs = null;
          try {
            abs = new URL(String(url), G.location.href).href;
          } catch {
            /* ignore */
          }
          // data:/blob: e afins não dá para reembrulhar com segurança; e se o CSP da
          // página já bloqueou um worker blob:, nem tenta de novo.
          if (!abs || !/^https?:/i.test(abs) || blobBlocked) return Reflect.construct(target, args, newTarget);

          const conf = JSON.stringify({ mode: 'worker', origUrl: abs });
          let wrapped;
          if (opts && opts.type === 'module') {
            const engUrl = makeBlobUrl(`${engineSrc}(${conf});`, 'text/javascript');
            wrapped = makeBlobUrl(`import ${JSON.stringify(engUrl)};\nimport ${JSON.stringify(abs)};\n`, 'text/javascript');
          } else {
            wrapped = makeBlobUrl(`${engineSrc}(${conf});\nimportScripts(${JSON.stringify(abs)});\n`, 'text/javascript');
          }

          let w;
          try {
            w = Reflect.construct(target, [wrapped, ...args.slice(1)], newTarget);
          } catch {
            blobBlocked = true;
            return Reflect.construct(target, args, newTarget);
          }

          // O CSP (worker-src sem blob:) não lança exceção: o worker só falha depois,
          // de forma assíncrona. Até o engine do worker avisar "ready", as mensagens
          // da página ficam num buffer. Se o carregamento falhar, cria o worker
          // original sem instrumentação, atrás do mesmo objeto que a página recebeu.
          const queue = [];
          let mode = 'pending';
          let plain = null;
          const ctx = attachWorker(w, abs, () => settle('ready'));
          const settle = (m) => {
            if (mode !== 'pending') return;
            mode = m;
            pendingWorkers.delete(settle);
            if (m === 'ready') {
              delete w.postMessage;
              for (const a of queue) workerPost.apply(w, a);
            } else {
              blobBlocked = true;
              ctx.alive = false;
              try {
                origTerminate.call(w);
              } catch {
                /* ignore */
              }
              plain = Reflect.construct(target, args, target);
              for (const type of ['message', 'messageerror', 'error']) {
                plain.addEventListener(type, (e) => w.dispatchEvent(cloneWorkerEvent(e)));
              }
              w.postMessage = (...a) => plain.postMessage(...a);
              w.terminate = () => plain.terminate();
              for (const a of queue) plain.postMessage(...a);
              emit('memories');
            }
            queue.length = 0;
          };
          pendingWorkers.add(settle);
          w.postMessage = function (...a) {
            if (mode === 'pending') queue.push(a);
            else if (plain) plain.postMessage(...a);
            else workerPost.apply(w, a);
          };
          // Erro nativo (isTrusted) antes do "ready" = o worker blob não carregou. Depois do
          // fallback, erros nativos ainda vêm do worker blob morto; os do worker original
          // são reenviados como eventos sintéticos e passam direto.
          w.addEventListener('error', (e) => {
            if (mode === 'ready' || !e.isTrusted) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            settle('fallback');
          });
          return w;
        },
      });

      G.addEventListener(
        'securitypolicyviolation',
        (e) => {
          if (!/^blob/i.test(String(e.blockedURI || ''))) return;
          if (!/worker-src|script-src|child-src|default-src/.test(String(e.effectiveDirective || e.violatedDirective || ''))) return;
          blobBlocked = true;
          for (const settle of [...pendingWorkers]) settle('fallback');
        },
        true,
      );

      OrigWorker.prototype.terminate = function (...a) {
        const id = workerCtx.get(this);
        if (id != null) {
          const c = contexts.get(id);
          if (c) c.alive = false;
          if (scanCtx === id) scanCtx = null;
          emit('memories');
        }
        return origTerminate.apply(this, a);
      };
    }

    const router = {
      ping: () => localCall('ping'),
      async listMemories() {
        const out = [];
        await Promise.all(
          [...contexts].map(async ([ctxId, c]) => {
            if (!c.alive) return;
            let list = [];
            try {
              list = await c.call('listMemories', {});
            } catch {
              return;
            }
            for (const m of list) {
              out.push({ ...m, id: gid(ctxId, m.id), source: c.label ? `worker ${c.label}: ${m.source}` : m.source });
            }
          }),
        );
        const key = (m) => String(m.id).split('.').map(Number);
        return out.sort((a, b) => {
          const [ca, la] = key(a);
          const [cb, lb] = key(b);
          return ca - cb || la - lb;
        });
      },
      async status() {
        if (scanCtx === null) return localCall('status');
        try {
          return mapStatus(await getCtx(scanCtx).call('status', {}), scanCtx);
        } catch {
          scanCtx = null;
          return localCall('status');
        }
      },
      async firstScan(args) {
        const { ctx } = parseGid(args.memId);
        getCtx(ctx);
        if (scanCtx !== null && scanCtx !== ctx) {
          try {
            await getCtx(scanCtx).call('resetScan', {});
          } catch {
            /* ignore */
          }
        }
        scanCtx = ctx;
        const r = callMem(args.memId, 'firstScan', args);
        return mapStatus(await r.p, ctx);
      },
      nextScan: (a) => callScan('nextScan', a),
      undoScan: (a) => callScan('undoScan', a),
      // Cancela em todos os contextos: pode ser uma busca de valores ou de ponteiros.
      async cancel(a) {
        await Promise.all([...contexts.values()].filter((c) => c.alive).map((c) => c.call('cancel', a).catch(() => {})));
        return router.status();
      },
      pointerScan: (a) => callMem(a.memId, 'pointerScan', a).p,
      pointerRescan: (a) => callMem(a.memId, 'pointerRescan', a).p,
      resolveMany: (a) => groupedByCtx('resolveMany', a),
      getResults: (a) => (scanCtx === null ? localCall('getResults', a) : getCtx(scanCtx).call('getResults', a)),
      async resetScan(a) {
        const st = await callScan('resetScan', a);
        scanCtx = null;
        return st;
      },
      read: (a) => callMem(a.memId, 'read', a).p,
      write: (a) => callMem(a.memId, 'write', a).p,
      readBytes: (a) => callMem(a.memId, 'readBytes', a).p,
      readMany: (a) => groupedByCtx('readMany', a),
      async freeze(a) {
        const r = callMem(a.memId, 'freeze', a);
        const prev = freezeCtx.get(a.key);
        if (prev != null && prev !== r.ctx) {
          try {
            await getCtx(prev).call('unfreeze', { key: a.key });
          } catch {
            /* ignore */
          }
        }
        const res = await r.p;
        freezeCtx.set(a.key, r.ctx);
        return res;
      },
      async unfreeze(a) {
        const ctx = freezeCtx.get(a.key);
        freezeCtx.delete(a.key);
        if (ctx == null) return true;
        try {
          return await getCtx(ctx).call('unfreeze', a);
        } catch {
          return true;
        }
      },
      async unfreezeAll() {
        freezeCtx.clear();
        await Promise.all([...contexts.values()].filter((c) => c.alive).map((c) => c.call('unfreezeAll', {}).catch(() => {})));
        return true;
      },
      async listFreezes() {
        const all = await Promise.all(
          [...contexts.values()].filter((c) => c.alive).map((c) => c.call('listFreezes', {}).catch(() => [])),
        );
        return all.flat();
      },
    };

    // Comandos com lista de itens de memórias diferentes: separa por contexto.
    async function groupedByCtx(cmd, { items = [] }) {
      const out = new Array(items.length).fill(null);
      const groups = new Map();
      items.forEach((it, i) => {
        const { ctx, local } = parseGid(it.memId);
        if (!groups.has(ctx)) groups.set(ctx, { idx: [], items: [] });
        const g = groups.get(ctx);
        g.idx.push(i);
        g.items.push({ ...it, memId: local });
      });
      await Promise.all(
        [...groups].map(async ([ctx, g]) => {
          try {
            const vals = await getCtx(ctx).call(cmd, { items: g.items });
            g.idx.forEach((i, k) => (out[i] = vals[k]));
          } catch {
            /* ignore */
          }
        }),
      );
      return out;
    }

    G.addEventListener(EV_REQ, async (e) => {
      let msg;
      try {
        msg = JSON.parse(e.detail);
      } catch {
        return;
      }
      if (!msg || msg.id == null) return;
      let res;
      try {
        const h = Object.prototype.hasOwnProperty.call(router, msg.cmd) ? router[msg.cmd] : null;
        if (!h) fail('unknownCmd', msg.cmd);
        res = { id: msg.id, ok: true, result: await h(msg.args || {}) };
      } catch (err) {
        res = { id: msg.id, ok: false, error: String((err && err.message) || err) };
      }
      try {
        G.dispatchEvent(new CustomEv(EV_RES, { detail: JSON.stringify(res) }));
      } catch {
        /* ignore */
      }
    });
  }

  if (IS_WORKER) setupWorker(cfg.origUrl);
  else setupWindow();
  installHooks();
}

if (typeof window !== 'undefined' || typeof globalThis.dispatchEvent === 'function') {
  wasmCEEngine({ mode: 'window' });
}

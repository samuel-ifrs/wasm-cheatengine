// Testes do engine rodando em Node (simula o window com um EventTarget).
// Uso: NODE_OPTIONS=--max-old-space-size=2048 node test/engine.test.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const et = new EventTarget();
globalThis.addEventListener = et.addEventListener.bind(et);
globalThis.removeEventListener = et.removeEventListener.bind(et);
globalThis.dispatchEvent = et.dispatchEvent.bind(et);
globalThis.location = { href: 'node://test' };

vm.runInThisContext(readFileSync(new URL('../src/inject/engine.js', import.meta.url), 'utf8'));

let seq = 0;
function call(cmd, args = {}) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const onRes = (e) => {
      const r = JSON.parse(e.detail);
      if (r.id !== id) return;
      globalThis.removeEventListener('__wasmce_res', onRes);
      r.ok ? resolve(r.result) : reject(new Error(r.error));
    };
    globalThis.addEventListener('__wasmce_res', onRes);
    globalThis.dispatchEvent(new CustomEvent('__wasmce_req', { detail: JSON.stringify({ id, cmd, args }) }));
  });
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

// (module (memory (export "mem") 1))
const WASM_EXPORT_MEM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x05, 0x03, 0x01, 0x00, 0x01, 0x07, 0x07, 0x01, 0x03, 0x6d, 0x65,
  0x6d, 0x02, 0x00,
]);

test('captura new Memory, instantiate e Instance', async () => {
  const before = (await call('listMemories')).length;
  const m = new WebAssembly.Memory({ initial: 1 });
  assert.ok(m instanceof WebAssembly.Memory);
  const { instance } = await WebAssembly.instantiate(WASM_EXPORT_MEM);
  assert.ok(instance.exports.mem instanceof WebAssembly.Memory);
  const inst2 = new WebAssembly.Instance(new WebAssembly.Module(WASM_EXPORT_MEM));
  void inst2;
  const list = await call('listMemories');
  assert.equal(list.length, before + 3);
  assert.equal(list.at(-1).size, 65536);
});

async function freshMemory(pages = 1) {
  const mem = new WebAssembly.Memory({ initial: pages, maximum: pages + 100 });
  const list = await call('listMemories');
  return { mem, memId: list.at(-1).id };
}

test('busca exata i32 + próxima busca (aumentou em)', async () => {
  const { mem, memId } = await freshMemory();
  const i32 = new Int32Array(mem.buffer);
  i32[100] = 1234;
  i32[200] = 1234;
  i32[300] = 1234;
  let st = await call('firstScan', { memId, type: 'i32', mode: 'exact', value: '1234' });
  assert.equal(st.scan.count, 3);
  assert.equal(st.scan.kind, 'list');
  i32[200] = 1244;
  i32[300] = 1300;
  st = await call('nextScan', { mode: 'increasedBy', value: '10' });
  assert.equal(st.scan.count, 1);
  const res = await call('getResults');
  assert.deepEqual(res.rows, [{ addr: 800, type: 'i32', value: '1244', prev: '1244' }]);
  st = await call('undoScan');
  assert.equal(st.scan.count, 3);
});

test('valor desconhecido (bitset) -> diminuiu -> não mudou', async () => {
  const { mem, memId } = await freshMemory(4);
  const f32 = new Float32Array(mem.buffer);
  f32.fill(5);
  let st = await call('firstScan', { memId, type: 'f32', mode: 'unknown' });
  assert.equal(st.scan.count, (4 * 65536) / 4);
  assert.equal(st.scan.kind, 'bits');
  const r0 = await call('getResults', { offset: 10, limit: 2 });
  assert.deepEqual(r0.rows.map((r) => r.addr), [40, 44]);
  f32[1000] = 4.5;
  f32[2000] = 3;
  f32[3000] = 9;
  st = await call('nextScan', { mode: 'decreased' });
  assert.equal(st.scan.count, 2);
  assert.equal(st.scan.kind, 'list');
  f32[2000] = 1;
  st = await call('nextScan', { mode: 'unchanged' });
  assert.equal(st.scan.count, 1);
  assert.equal((await call('getResults')).rows[0].addr, 4000);
});

test('float exato arredondado e entre', async () => {
  const { mem, memId } = await freshMemory();
  const f64 = new Float64Array(mem.buffer);
  f64[10] = 99.7;
  f64[11] = 100.4;
  f64[12] = 100.6;
  let st = await call('firstScan', { memId, type: 'f64', mode: 'exact', value: '100' });
  assert.equal(st.scan.count, 2);
  st = await call('firstScan', { memId, type: 'f64', mode: 'exact', value: '100.4' });
  assert.equal(st.scan.count, 1);
  st = await call('firstScan', { memId, type: 'f64', mode: 'between', value: '99', value2: '101' });
  assert.equal(st.scan.count, 3);
});

test('i64, u8 com wrap e busca não alinhada', async () => {
  const { mem, memId } = await freshMemory();
  const dv = new DataView(mem.buffer);
  dv.setBigInt64(16, -5n, true);
  let st = await call('firstScan', { memId, type: 'i64', mode: 'exact', value: '-5' });
  assert.equal(st.scan.count, 1);
  st = await call('firstScan', { memId, type: 'u8', mode: 'exact', value: '-5' });
  assert.ok(st.scan.count >= 1); // -5 => 251
  dv.setInt32(3, 777777, true); // endereço desalinhado
  st = await call('firstScan', { memId, type: 'i32', mode: 'exact', value: '777777' });
  assert.equal(st.scan.count, 0);
  st = await call('firstScan', { memId, type: 'i32', mode: 'exact', value: '777777', aligned: false });
  assert.equal(st.scan.count, 1);
  assert.equal((await call('getResults')).rows[0].addr, 3);
});

test('muitos resultados viram bitset e voltam para lista', async () => {
  const { mem, memId } = await freshMemory(160); // ~10MB => 2.6M posições i32 com valor 0
  let st = await call('firstScan', { memId, type: 'i32', mode: 'exact', value: '0' });
  assert.equal(st.scan.kind, 'bits');
  assert.equal(st.scan.count, (160 * 65536) / 4);
  const i32 = new Int32Array(mem.buffer);
  i32[123456] = 7;
  st = await call('nextScan', { mode: 'changed' });
  assert.equal(st.scan.kind, 'list');
  assert.equal(st.scan.count, 1);
  assert.equal((await call('getResults')).rows[0].addr, 123456 * 4);
});

test('memória que cresce durante a sessão', async () => {
  const { mem, memId } = await freshMemory();
  new Int32Array(mem.buffer)[5] = 42;
  await call('firstScan', { memId, type: 'i32', mode: 'exact', value: '42' });
  mem.grow(2);
  new Int32Array(mem.buffer)[5] = 43;
  const st = await call('nextScan', { mode: 'increased' });
  assert.equal(st.scan.count, 1);
});

test('write, read, readBytes e freeze', async () => {
  const { mem, memId } = await freshMemory();
  const v = await call('write', { memId, addr: 64, type: 'f32', value: '3.14' });
  assert.equal(v, '3.14');
  assert.equal(await call('read', { memId, addr: 64, type: 'f32' }), '3.14');
  await call('write', { memId, addr: 0, type: 'u16', value: '0xBEEF' });
  const rb = await call('readBytes', { memId, addr: 0, length: 4 });
  assert.deepEqual(rb.bytes, [0xef, 0xbe, 0, 0]);

  const i32 = new Int32Array(mem.buffer);
  i32[50] = 10;
  await call('freeze', { key: 'gold', memId, addr: 200, type: 'i32', value: '999', interval: 5 });
  assert.equal(i32[50], 999);
  i32[50] = 1;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(i32[50], 999);
  assert.deepEqual(await call('listFreezes'), [{ key: 'gold', value: '999', interval: 5 }]);
  await call('unfreeze', { key: 'gold' });
  i32[50] = 1;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(i32[50], 1);
  await assert.rejects(call('write', { memId, addr: 65536, type: 'i32', value: '1' }), /outOfRange/);
});

test('cancelar busca', async () => {
  const { memId } = await freshMemory(1000); // ~65MB
  const onEvt = (e) => {
    if (JSON.parse(e.detail).type !== 'progress') return;
    globalThis.removeEventListener('__wasmce_evt', onEvt);
    call('cancel');
  };
  globalThis.addEventListener('__wasmce_evt', onEvt);
  const p = call('firstScan', { memId, type: 'u8', mode: 'exact', value: '1', aligned: false });
  await assert.rejects(p, /cancelled/);
  assert.equal((await call('status')).busy, false);
});

test('todos os tipos numéricos: acha o mesmo valor em tipos diferentes', async () => {
  const { mem, memId } = await freshMemory();
  const dv = new DataView(mem.buffer);
  dv.setInt32(0x100, 777, true);
  dv.setFloat32(0x200, 777.25, true);
  dv.setFloat64(0x300, 777, true);
  dv.setInt16(0x402, 777, true);
  dv.setUint16(0x480, 40000, true);
  let st = await call('firstScan', { memId, type: 'num', mode: 'exact', value: '777' });
  assert.equal(st.scan.multi, true);
  const res = await call('getResults');
  const found = res.rows.map((r) => `${r.type}@${r.addr.toString(16)}`);
  for (const f of ['i32@100', 'i16@100', 'f32@200', 'f64@300', 'i16@402']) assert.ok(found.includes(f), `${f} em ${found}`);
  assert.ok(res.rows.every((r) => r.type));
  assert.ok(!res.rows.some((r) => r.type === 'u8'), 'u8 não deve casar com 777 (fora do range)');
  await call('firstScan', { memId, type: 'num', mode: 'exact', value: '40000' });
  assert.ok((await call('getResults')).rows.some((r) => r.type === 'i16' && r.addr === 0x480));
  // 1.5 é inválido para inteiros: só zera esses tipos, sem erro
  st = await call('firstScan', { memId, type: 'num', mode: 'exact', value: '777.25' });
  assert.ok((await call('getResults')).rows.some((r) => r.type === 'f32' && r.addr === 0x200));
  dv.setFloat32(0x200, 780, true);
  st = await call('nextScan', { mode: 'increased' });
  assert.ok((await call('getResults')).rows.some((r) => r.type === 'f32' && r.addr === 0x200));
  st = await call('undoScan');
  assert.equal(st.scan.scanNo, 1);
});

test('todos os tipos numéricos com valor desconhecido compartilha o snapshot', async () => {
  const { mem, memId } = await freshMemory(4);
  let st = await call('firstScan', { memId, type: 'num', mode: 'unknown' });
  assert.equal(st.scan.perType.u8, 4 * 65536);
  new DataView(mem.buffer).setInt32(0x1000, 5, true);
  st = await call('nextScan', { mode: 'increased' });
  const rows = (await call('getResults')).rows;
  assert.ok(rows.some((r) => r.type === 'i32' && r.addr === 0x1000));
  assert.ok(rows.some((r) => r.type === 'u8' && r.addr === 0x1000));
});

test('string UTF-8 e UTF-16, ignorando maiúsculas', async () => {
  const { mem, memId } = await freshMemory();
  const u8 = new Uint8Array(mem.buffer);
  u8.set(new TextEncoder().encode('Hello Player1'), 0x500);
  const u16 = 'HELLO';
  for (let i = 0; i < u16.length; i++) u8[0x800 + i * 2] = u16.charCodeAt(i);
  let st = await call('firstScan', { memId, type: 'str8', mode: 'exact', value: 'Player1' });
  assert.equal(st.scan.count, 1);
  let rows = (await call('getResults')).rows;
  assert.deepEqual(rows[0], { addr: 0x506, type: 'str8', len: 7, value: 'Player1', prev: 'Player1' });
  u8.set(new TextEncoder().encode('Player2'), 0x506);
  st = await call('nextScan', { mode: 'changed' });
  assert.equal(st.scan.count, 1);
  st = await call('nextScan', { mode: 'exact', value: 'player2' });
  assert.equal(st.scan.count, 0); // case-sensitive

  st = await call('firstScan', { memId, type: 'str16', mode: 'exact', value: 'hello', caseInsensitive: true });
  assert.equal(st.scan.count, 1);
  assert.equal((await call('getResults')).rows[0].addr, 0x800);
  await assert.rejects(call('firstScan', { memId, type: 'str8', mode: 'bigger', value: 'a' }), /strMode/);
});

test('todos os tipos inclui strings', async () => {
  const { mem, memId } = await freshMemory();
  const u8 = new Uint8Array(mem.buffer);
  u8.set(new TextEncoder().encode('gold=4242'), 0x600);
  new DataView(mem.buffer).setInt32(0x700, 4242, true);
  await call('firstScan', { memId, type: 'all', mode: 'exact', value: '4242' });
  const rows = (await call('getResults')).rows;
  assert.ok(rows.some((r) => r.type === 'str8' && r.addr === 0x605));
  assert.ok(rows.some((r) => r.type === 'i32' && r.addr === 0x700));
  // modo numérico em "todos os tipos": strings só ficam sem resultado
  const st = await call('nextScan', { mode: 'unchanged' });
  assert.ok(st.scan.perType.str8 >= 1);
  const st2 = await call('nextScan', { mode: 'bigger', value: '1' });
  assert.equal(st2.scan.perType.str8, 0);
});

test('write e freeze de string com tamanho fixo', async () => {
  const { mem, memId } = await freshMemory();
  const u8 = new Uint8Array(mem.buffer);
  u8.set(new TextEncoder().encode('Knight'), 0x900);
  assert.equal(await call('read', { memId, addr: 0x900, type: 'str8', len: 6 }), 'Knight');
  assert.equal(await call('write', { memId, addr: 0x900, type: 'str8', len: 6, value: 'Mage' }), 'Mage\0\0');
  assert.equal(await call('write', { memId, addr: 0x900, type: 'str8', len: 6, value: 'Barbarian' }), 'Barbar');
  assert.equal(u8[0x906], 0);
  await call('freeze', { key: 's', memId, addr: 0x900, type: 'str8', len: 6, value: 'Rogue' });
  u8[0x900] = 88;
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(await call('read', { memId, addr: 0x900, type: 'str8', len: 5 }), 'Rogue');
  await call('unfreeze', { key: 's' });
});

// Monta um módulo wasm: memória exportada, segmento de dados em 0x400,
// __stack_pointer (global mutável) e __heap_base exportado (opcional).
function buildModule({ dataOffset = 0x400, heapBase = 0x2000, sp = 0x1800, exportHeapBase = true } = {}) {
  const uleb = (n) => { const o = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; o.push(b); } while (n); return o; };
  const sleb = (n) => { const o = []; for (;;) { const b = n & 0x7f; n >>= 7; if ((n === 0 && !(b & 0x40)) || (n === -1 && b & 0x40)) { o.push(b); return o; } o.push(b | 0x80); } };
  const str = (t) => [...uleb(t.length), ...new TextEncoder().encode(t)];
  const sec = (id, body) => [id, ...uleb(body.length), ...body];
  const mem = sec(5, [1, 0, 1]);
  const glob = sec(6, [2, 0x7f, 1, 0x41, ...sleb(sp), 0x0b, 0x7f, 0, 0x41, ...sleb(heapBase), 0x0b]);
  const exps = [[...str('mem'), 2, 0]];
  if (exportHeapBase) exps.push([...str('__heap_base'), 3, 1]);
  const exp = sec(7, [...uleb(exps.length), ...exps.flat()]);
  const data = sec(11, [1, 0, 0x41, ...sleb(dataOffset), 0x0b, ...uleb(4), 65, 66, 67, 68]);
  return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, ...mem, ...glob, ...exp, ...data]);
}

const lastMem = async () => (await call('listMemories')).at(-1);

test('região estática lida do binário (instantiate, Module+Instance, instantiateStreaming)', async () => {
  await WebAssembly.instantiate(buildModule());
  assert.deepEqual((await lastMem()).static, { start: 0x400, end: 0x2000, how: 'heapBase' });

  new WebAssembly.Instance(new WebAssembly.Module(buildModule({ exportHeapBase: false, sp: 0x9000 })));
  assert.deepEqual((await lastMem()).static, { start: 0x400, end: 0x9000, how: 'stack' });

  if (typeof Response === 'function' && WebAssembly.instantiateStreaming) {
    const res = new Response(buildModule({ heapBase: 0x3000 }), { headers: { 'content-type': 'application/wasm' } });
    const { instance } = await WebAssembly.instantiateStreaming(res);
    assert.ok(instance.exports.mem instanceof WebAssembly.Memory);
    await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual((await lastMem()).static, { start: 0x400, end: 0x3000, how: 'heapBase' });
  }

  // stack-first sem __heap_base: estimado
  new WebAssembly.Instance(new WebAssembly.Module(buildModule({ exportHeapBase: false, sp: 0x100, dataOffset: 0x800 })));
  const st = (await lastMem()).static;
  assert.equal(st.how, 'estimated');
  assert.equal(st.start, 0x800);
  assert.ok(st.end > 0x804);
});

test('pointer scan acha cadeias de 1 e 2 níveis e o rescan filtra', async () => {
  const { mem, memId } = await freshMemory(8);
  const dv = new DataView(mem.buffer);
  const put = (a, v) => dv.setUint32(a, v, true);
  // objeto do jogador em 0x10000, HP (f32) em +0x18
  dv.setFloat32(0x10018, 100, true);
  put(0x500, 0x10000); // estático -> jogador
  put(0x20008, 0x10000); // mundo->jogador
  put(0x600, 0x20000); // estático -> mundo
  put(0x700, 0x10010); // estático -> jogador+0x10 (offset 8)

  const r = await call('pointerScan', { memId, target: 0x10018, maxLevel: 3, maxOffset: 0x100, staticStart: 0x400, staticEnd: 0x2000 });
  const key = (c) => `${c.base.toString(16)}:${c.offsets.map((o) => o.toString(16)).join(',')}`;
  const found = r.chains.map(key);
  for (const k of ['500:18', '700:8', '600:8,18']) assert.ok(found.includes(k), `${k} em ${found}`);

  // a tabela consegue ler/escrever/congelar por ponteiro
  assert.equal(await call('read', { memId, addr: 0x600, offsets: [8, 0x18], type: 'f32' }), '100');
  assert.deepEqual(await call('resolveMany', { items: [{ memId, addr: 0x600, offsets: [8, 0x18] }] }), [0x10018]);

  // o jogo "reinicia": o jogador vai para 0x30000
  dv.setFloat32(0x30018, 55, true);
  put(0x500, 0x30000);
  put(0x20008, 0x30000);
  put(0x700, 0);
  let rs = await call('pointerRescan', { memId, chains: r.chains, mode: 'addr', addr: 0x30018 });
  assert.deepEqual(rs.keep.map((i) => key(r.chains[i])).sort(), ['500:18', '600:8,18']);
  rs = await call('pointerRescan', { memId, chains: r.chains, mode: 'value', type: 'f32', value: '55' });
  assert.equal(rs.keep.length, 2);

  // freeze segue o ponteiro mesmo que o objeto mude de lugar
  await call('freeze', { key: 'php', memId, addr: 0x500, offsets: [0x18], type: 'f32', value: '999', interval: 5 });
  assert.equal(dv.getFloat32(0x30018, true), 999);
  dv.setFloat32(0x40018, 1, true);
  put(0x500, 0x40000);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(dv.getFloat32(0x40018, true), 999);
  await call('unfreeze', { key: 'php' });
  await assert.rejects(call('pointerScan', { memId, target: 0x10018, staticStart: 10, staticEnd: 5 }), /badRange/);
});

let failed = 0;
for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${e.stack}`);
  }
}
console.log(failed ? `\n${failed} falha(s)` : `\n${tests.length} testes ok`);
process.exit(failed ? 1 : 0);

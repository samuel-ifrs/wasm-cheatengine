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
  assert.deepEqual(res.rows, [{ addr: 800, value: '1244', prev: '1244' }]);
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
  await assert.rejects(call('write', { memId, addr: 65536, type: 'i32', value: '1' }), /fora da memória/);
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
  await assert.rejects(p, /cancelada/);
  assert.equal((await call('status')).busy, false);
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

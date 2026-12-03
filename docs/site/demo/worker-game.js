// "Jogo" que roda inteiro dentro de um Web Worker (classic ou module).
// Usa self.location e fetch relativo, como o Emscripten faz.
const wasmUrl = new URL('game.wasm', self.location.href).href;
let mem = null;

self.onmessage = (e) => {
  if (e.data === 'ping') return self.postMessage({ pong: true });
  if (!mem) return;
  const dv = new DataView(mem.buffer);
  if (e.data === 'earn') dv.setInt32(0x100, dv.getInt32(0x100, true) + 10, true);
  if (e.data === 'hit') dv.setFloat32(0x200, dv.getFloat32(0x200, true) - 12.5, true);
};

WebAssembly.instantiateStreaming(fetch(wasmUrl)).then(({ instance }) => {
  mem = instance.exports.mem;
  const dv = () => new DataView(mem.buffer);
  dv().setInt32(0x100, 150, true);
  dv().setFloat32(0x200, 100, true);
  setInterval(() => {
    dv().setFloat32(0x200, Math.max(0, dv().getFloat32(0x200, true) - 1.25), true);
  }, 1000);
  setInterval(() => {
    self.postMessage({ gold: dv().getInt32(0x100, true), hp: dv().getFloat32(0x200, true) });
  }, 100);
});

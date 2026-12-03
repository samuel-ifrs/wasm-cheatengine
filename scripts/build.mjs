// Empacota a extensão em dist/:
//   wasm-cheat-engine-<versão>.zip  -> para descompactar e "Carregar sem compactação"
//   wasm-cheat-engine-<versão>.crx  -> pacote CRX3 assinado
//
// Sem dependências: zip e CRX3 (protobuf + assinatura RSA-SHA256) escritos à mão.
// Chave de assinatura: $CRX_KEY ou ~/.wasm-cheat-engine/key.pem (fora do projeto: o Chrome
// reclama de chaves .pem dentro da pasta da extensão). Se não existir, é gerada uma nova.
// Guarde a key.pem: o ID da extensão é derivado dela.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import './i18n.mjs'; // gera _locales/ antes de empacotar

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const INCLUDE = ['manifest.json', '_locales', 'src', 'icons'];
const EXCLUDE = [/\.svg$/i, /(^|\/)\./];

const manifest = JSON.parse(readFileSync(join(ROOT, 'manifest.json'), 'utf8'));
const baseName = `wasm-cheat-engine-${manifest.version}`;

// ---------------------------------------------------------------------------
// Arquivos
// ---------------------------------------------------------------------------
function walk(p) {
  const abs = join(ROOT, p);
  if (statSync(abs).isDirectory()) return readdirSync(abs).sort().flatMap((f) => walk(join(p, f)));
  return [p];
}

const files = INCLUDE.flatMap(walk)
  .map((p) => relative(ROOT, join(ROOT, p)).split('\\').join('/'))
  .filter((p) => !EXCLUDE.some((re) => re.test(p)));

// ---------------------------------------------------------------------------
// ZIP
// ---------------------------------------------------------------------------
function makeZip(entries) {
  // 2026-01-01 00:00 em formato DOS (build reprodutível).
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < data.length;
    const body = useDeflate ? deflated : data;
    const crc = crc32(data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versão necessária
    local.writeUInt16LE(0x0800, 6); // flag UTF-8
    local.writeUInt16LE(useDeflate ? 8 : 0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // feito por: unix, v2.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(useDeflate ? 8 : 0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30); // extra
    central.writeUInt16LE(0, 32); // comentário
    central.writeUInt16LE(0, 34); // disco
    central.writeUInt16LE(0, 36); // atributos internos
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38); // atributos externos (rw-r--r--)
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }

  const centralBuf = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBuf, end]);
}

// ---------------------------------------------------------------------------
// CRX3
// ---------------------------------------------------------------------------
function varint(n) {
  const out = [];
  while (n > 0x7f) {
    out.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  out.push(n);
  return Buffer.from(out);
}

// Campo protobuf do tipo "length-delimited" (wire type 2).
const pbBytes = (field, buf) => Buffer.concat([varint(field * 8 + 2), varint(buf.length), buf]);

function loadKey() {
  const keyPath = process.env.CRX_KEY ? resolve(process.env.CRX_KEY) : join(homedir(), '.wasm-cheat-engine', 'key.pem');
  if (keyPath.startsWith(ROOT + sep)) {
    console.error(`x A chave ${keyPath} está dentro da pasta da extensão. Mova para fora do projeto.`);
    process.exit(1);
  }
  if (!existsSync(keyPath)) {
    mkdirSync(dirname(keyPath), { recursive: true });
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    console.warn(`! Chave nova gerada em ${keyPath}. Guarde-a: o ID da extensão depende dela.`);
  }
  return createPrivateKey(readFileSync(keyPath));
}

function extensionId(publicDer) {
  // ID = primeiros 16 bytes do SHA-256 da chave pública, em hex mapeado para a-p.
  return [...createHash('sha256').update(publicDer).digest().subarray(0, 16).toString('hex')]
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join('');
}

function makeCrx(zip, privateKey) {
  const publicDer = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const crxId = createHash('sha256').update(publicDer).digest().subarray(0, 16);
  const signedData = pbBytes(1, crxId); // SignedData { bytes crx_id = 1; }

  const lenLE = Buffer.alloc(4);
  lenLE.writeUInt32LE(signedData.length);
  const toSign = Buffer.concat([Buffer.from('CRX3 SignedData\x00', 'binary'), lenLE, signedData, zip]);
  const signature = sign('sha256', toSign, privateKey);

  // CrxFileHeader { repeated AsymmetricKeyProof sha256_with_rsa = 2; bytes signed_header_data = 10000; }
  const proof = Buffer.concat([pbBytes(1, publicDer), pbBytes(2, signature)]);
  const header = Buffer.concat([pbBytes(2, proof), pbBytes(10000, signedData)]);

  const prefix = Buffer.alloc(12);
  prefix.write('Cr24', 0, 'binary');
  prefix.writeUInt32LE(3, 4);
  prefix.writeUInt32LE(header.length, 8);
  return { crx: Buffer.concat([prefix, header, zip]), id: extensionId(publicDer) };
}

// ---------------------------------------------------------------------------
mkdirSync(DIST, { recursive: true });
const zip = makeZip(files.map((name) => ({ name, data: readFileSync(join(ROOT, name)) })));
const zipPath = join(DIST, `${baseName}.zip`);
writeFileSync(zipPath, zip);

const { crx, id } = makeCrx(zip, loadKey());
const crxPath = join(DIST, `${baseName}.crx`);
writeFileSync(crxPath, crx);

const kb = (b) => `${(b.length / 1024).toFixed(1)} KB`;
console.log(`${files.length} arquivos`);
console.log(`zip  ${relative(ROOT, zipPath)}  (${kb(zip)})`);
console.log(`crx  ${relative(ROOT, crxPath)}  (${kb(crx)})`);
console.log(`ID   ${id}`);

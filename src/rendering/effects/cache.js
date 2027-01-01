// Store expensive results in IndexedDB for later visits. This module works on the page and in a worker.
//
//   const value = await guardado(chaveDe('noise', [makeNoise, random], seed, quality), () => makeNoise(seed));
//
// Entries support numbers, strings, arrays, objects, ArrayBuffers, and typed arrays. Unavailable storage, full disks,
// and corrupt entries fall back to recomputation. Only errors from the compute callback reach the caller.
//
// Keys have the form name/version/inputs. The version comes from the supplied source text. Include every dependency
// in sources, since a function's text omits its callees. Writing a new version evicts older entries of the same name.
// Inputs include the seed, quality, and scene arrays. Change FORMAT_VERSION when the storage layout changes.
const DB_NAME = 'editor-efeitos',
  FORMAT_VERSION = 1,
  MAX_BYTES = 96 * 2 ** 20,
  TIMEOUT_MS = 1500; // Maximum total size in bytes. The least recently used entries are evicted first.

// A 64-bit fingerprint for values, stable across machines running the same browser.
export function resumo(...parts) {
  let a = 0x9e3779b9,
    b = 0x85ebca6b; // Mix each word into two independent accumulators.
  const n = (v) => {
      a = Math.imul(a ^ v, 2654435761);
      a ^= a >>> 15;
      b = Math.imul((b + v) | 0, 3266489917);
      b ^= b >>> 13;
    },
    mixText = (s) => {
      n(s.length);
      for (let i = 0; i < s.length; i++) n(s.charCodeAt(i));
    };
  const number = new Float64Array(1),
    bits = new Int32Array(number.buffer),
    bytes = (buf, ini, tam) => {
      n(tam);
      const q = tam >> 2,
        l = ini % 4 ? new Int32Array(buf.slice(ini, ini + q * 4)) : new Int32Array(buf, ini, q);
      let c = a,
        d = b;
      for (let i = 0; i < q; i++) {
        const v = l[i];
        c = (Math.imul(c ^ v, 2654435761) + (c >>> 15)) | 0;
        d = Math.imul((d + v) | 0, 3266489917) ^ (d >>> 13);
      }
      a = c;
      b = d;
      for (const x of new Uint8Array(buf, ini + q * 4, tam & 3)) n(x);
    };
  const mix = (v) => {
    if (typeof v === 'number') {
      number[0] = v;
      n(1);
      n(bits[0]);
      n(bits[1]);
    } else if (typeof v === 'string') {
      n(2);
      mixText(v);
    } else if (typeof v === 'function') {
      n(3);
      mixText(String(v));
    } else if (ArrayBuffer.isView(v)) {
      n(4);
      mixText(v.constructor.name);
      bytes(v.buffer, v.byteOffset, v.byteLength);
    } else if (v instanceof ArrayBuffer) {
      n(5);
      bytes(v, 0, v.byteLength);
    } else if (Array.isArray(v)) {
      n(6);
      n(v.length);
      v.forEach(mix);
    } else if (v && typeof v === 'object') {
      n(7);
      for (const k of Object.keys(v).sort()) {
        mixText(k);
        mix(v[k]);
      }
    } else {
      n(8);
      mixText(String(v));
    }
  };
  parts.forEach(mix);
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export const chaveDe = (name, sources, ...inputs) =>
  `${name}/${FORMAT_VERSION}${resumo(sources)}/${resumo(inputs)}`;
const estimateBytes = (v) =>
  ArrayBuffer.isView(v) || v instanceof ArrayBuffer
    ? v.byteLength
    : typeof v === 'string'
      ? v.length * 2
      : v && typeof v === 'object'
        ? Object.values(v).reduce((t, x) => t + estimateBytes(x), 16)
        : 8;

// Put a deadline on requests so an unresponsive database cannot block the page.
const withTimeout = (p) => {
  let t;
  return Promise.race([
    p,
    new Promise((_, r) => {
      t = setTimeout(() => r(Error('o IndexedDB não respondeu')), TIMEOUT_MS);
    }),
  ]).finally(() => clearTimeout(t));
};
const requestResult = (q) =>
  new Promise((f, r) => {
    q.onsuccess = () => f(q.result);
    q.onerror = (e) => {
      e.preventDefault?.();
      r(q.error);
    };
  });
const transactionDone = (t) =>
  new Promise((f, r) => {
    t.oncomplete = () => f();
    t.onabort = t.onerror = () => r(t.error || Error('transação desfeita'));
  });
let database = null;
const openDatabase = () =>
  (database ||= withTimeout(
    new Promise((f, r) => {
      const q = indexedDB.open(DB_NAME, FORMAT_VERSION);
      q.onupgradeneeded = () => {
        const d = q.result;
        for (const n of [...d.objectStoreNames]) d.deleteObjectStore(n);
        d.createObjectStore('dados');
        d.createObjectStore('fichas');
      };
      q.onsuccess = () => {
        const d = q.result;
        d.onversionchange = () => {
          d.close();
          database = null;
        };
        d.onclose = () => {
          database = null;
        };
        f(d);
      };
      q.onerror = () => r(q.error);
      q.onblocked = () => r(Error('banco ocupado por outra aba'));
    }),
  ).catch((x) => {
    database = null;
    throw x;
  }));

async function readEntry(key) {
  const d = await openDatabase(),
    t = d.transaction(['dados', 'fichas'], 'readonly'),
    [value, metadata] = await withTimeout(
      Promise.all([
        requestResult(t.objectStore('dados').get(key)),
        requestResult(t.objectStore('fichas').get(key)),
      ]),
    );
  if (!metadata || value === undefined) return;
  if (estimateBytes(value) !== metadata.bytes || resumo(value) !== metadata.soma) {
    deleteEntries([key]).catch(() => {});
    return;
  }
  try {
    d
      .transaction('fichas', 'readwrite')
      .objectStore('fichas')
      .put({ ...metadata, uso: Date.now() }, key).onerror = (e) => e.preventDefault();
  } catch {}
  return { value };
}
async function deleteEntries(keys) {
  if (!keys.length) return;
  const t = (await openDatabase()).transaction(['dados', 'fichas'], 'readwrite');
  for (const c of keys) {
    t.objectStore('dados').delete(c);
    t.objectStore('fichas').delete(c);
  }
  return transactionDone(t);
}
// Evict old versions of the same entry first, then the least recently used entries.
async function makeRoom(key, bytes, teto) {
  const o = (await openDatabase()).transaction('fichas', 'readonly').objectStore('fichas'),
    [keys, entries] = await withTimeout(
      Promise.all([requestResult(o.getAllKeys()), requestResult(o.getAll())]),
    ),
    [name, version] = key.split('/'),
    evictions = [];
  let l = keys
      .map((c, i) => ({ c, ...entries[i] }))
      .filter((f) => {
        const [n, v] = f.c.split('/'),
          stale = (n === name && v !== version) || f.c === key;
        if (stale) evictions.push(f.c);
        return !stale;
      })
      .sort((a, b) => a.uso - b.uso),
    total = l.reduce((t, f) => t + f.bytes, bytes);
  while (total > teto && l.length) {
    const f = l.shift();
    total -= f.bytes;
    evictions.push(f.c);
  }
  await deleteEntries(evictions);
}
// Return once the browser has copied the value so the caller can use or transfer the arrays.
async function writeEntry(key, value, teto) {
  const bytes = estimateBytes(value),
    metadata = { bytes, soma: resumo(value), uso: Date.now() };
  if (bytes > teto) return;
  await makeRoom(key, bytes, teto);
  const putEntry = async () => {
    const t = (await openDatabase()).transaction(['dados', 'fichas'], 'readwrite');
    t.objectStore('dados').put(value, key);
    t.objectStore('fichas').put(metadata, key);
    return transactionDone(t);
  };
  const copy = putEntry();
  copy.catch((x) => (x?.name === 'QuotaExceededError' ? makeRoom(key, 0, 0) : 0)).catch(() => {}); // If the disk is full, evict the cache and let a later visit repopulate it.
}
export async function guardado(key, compute, { teto = MAX_BYTES } = {}) {
  let cached;
  try {
    cached = await readEntry(key);
  } catch {}
  if (cached) return cached.value;
  const value = await compute();
  try {
    await writeEntry(key, value, teto);
  } catch {}
  return value;
}

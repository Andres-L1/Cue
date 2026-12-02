// Sobre cifrado de la copia en la nube: PBKDF2-SHA-256 + AES-256-GCM, solo WebCrypto.
// Copia CommonJS de chedex-profesores/src/shared/cloud-crypto.js: misma lógica; cambia solo el export.
const subtle = globalThis.crypto.subtle;
const MAX_ITER = 10000000; // evita que un sobre manipulado bloquee el dispositivo

function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function toB64url(bytes) {
  let bin = '';
  // por trozos: String.fromCharCode con 10 MB de argumentos desborda la pila
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(password, salt, iter) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function seal(plainText, password, { iter = 600000 } = {}) {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, iter);
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plainText)));
  return JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter, salt: toB64url(salt), iv: toB64url(iv), ct: toB64url(ct) });
}

async function open(envelopeText, password) {
  let o;
  try { o = JSON.parse(envelopeText); } catch { o = null; }
  const salt = o && fromB64url(o.salt);
  const iv = o && fromB64url(o.iv);
  const ct = o && fromB64url(o.ct);
  if (!o || o.v !== 1 || o.kdf !== 'PBKDF2-SHA256' || !Number.isInteger(o.iter) || o.iter < 1 || o.iter > MAX_ITER
    || salt?.length !== 16 || iv?.length !== 12 || !ct || ct.length < 16) {
    throw fail('BAD_ENVELOPE', 'La copia no tiene un formato válido');
  }
  const key = await deriveKey(password, salt, o.iter);
  let plain;
  try {
    plain = await subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  } catch {
    throw fail('WRONG_PASSWORD', 'Contraseña incorrecta');
  }
  return new TextDecoder().decode(plain);
}

module.exports = { seal, open };

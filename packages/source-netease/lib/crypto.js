import { createCipheriv, createHash, randomInt } from "node:crypto";

const IV = "0102030405060708";
const PRESET_KEY = "0CoJUm6Qyw8W8jud";
const EAPI_KEY = "e82ckenh8dichen8";
const BASE62 = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
const RSA_EXPONENT = 0x010001n;
const RSA_MODULUS = BigInt(
  "0x00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7",
);

/**
 * @param {string} text
 * @param {string} key
 * @returns {string} base64
 */
export function aesCbcBase64(text, key) {
  const cipher = createCipheriv("aes-128-cbc", Buffer.from(key, "utf8"), Buffer.from(IV, "utf8"));
  return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("base64");
}

/**
 * @param {string} text
 * @param {string} key
 * @returns {string} uppercase hex
 */
export function aesEcbHex(text, key) {
  const cipher = createCipheriv("aes-128-ecb", Buffer.from(key, "utf8"), null);
  return Buffer.concat([cipher.update(text, "utf8"), cipher.final()]).toString("hex").toUpperCase();
}

/**
 * @param {bigint} base
 * @param {bigint} exponent
 * @param {bigint} modulus
 */
function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = base % modulus;
  let e = exponent;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
    e >>= 1n;
  }
  return result;
}

/**
 * Textbook RSA without padding, as the NetEase web client does it: the
 * plaintext bytes are read as one big-endian integer.
 * @param {string} text
 */
export function rsaNoPadding(text) {
  const m = BigInt("0x" + Buffer.from(text, "utf8").toString("hex"));
  return modPow(m, RSA_EXPONENT, RSA_MODULUS).toString(16).padStart(256, "0");
}

export function randomSecret() {
  let secret = "";
  for (let i = 0; i < 16; i++) secret += BASE62[randomInt(BASE62.length)];
  return secret;
}

/**
 * @param {unknown} payload
 * @param {string} [secret] 16 characters; random when omitted
 * @returns {{ params: string, encSecKey: string }}
 */
export function weapi(payload, secret = randomSecret()) {
  const text = JSON.stringify(payload);
  return {
    params: aesCbcBase64(aesCbcBase64(text, PRESET_KEY), secret),
    encSecKey: rsaNoPadding([...secret].reverse().join("")),
  };
}

/**
 * @param {string} url API path such as `/api/login/qrcode/unikey`
 * @param {unknown} payload
 * @returns {{ params: string }}
 */
export function eapi(url, payload) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  const digest = createHash("md5").update(`nobody${url}use${text}md5forencrypt`).digest("hex");
  return { params: aesEcbHex(`${url}-36cd479b6b5-${text}-36cd479b6b5-${digest}`, EAPI_KEY) };
}

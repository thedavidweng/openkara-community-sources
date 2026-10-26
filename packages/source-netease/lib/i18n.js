const ALIASES = /** @type {Record<string, string>} */ ({
  zh: "zh-CN",
  "zh-SG": "zh-CN",
  "zh-Hans": "zh-CN",
  "zh-HK": "zh-TW",
  "zh-MO": "zh-TW",
  "zh-Hant": "zh-TW",
});

/**
 * Normalizes `zh_cn`, `zh-hant-hk`, and similar tags to the keys used in
 * message tables.
 * @param {unknown} locale
 */
function normalize(locale) {
  const parts = String(locale ?? "").trim().replace(/_/g, "-").split("-").filter(Boolean);
  if (parts.length === 0) return "";
  const [language, ...rest] = parts;
  const subtags = rest.map((part) => (part.length === 4 ? part[0].toUpperCase() + part.slice(1).toLowerCase() : part.toUpperCase()));
  if (language.toLowerCase() === "zh" && subtags.includes("Hant")) return "zh-Hant";
  if (language.toLowerCase() === "zh" && subtags.includes("Hans")) return "zh-Hans";
  return [language.toLowerCase(), ...subtags.filter((part) => part.length !== 4)].join("-");
}

/**
 * Picks a value: exact locale, then alias, then base language, then `en`,
 * then the first value.
 * @template T
 * @param {Record<string, T>} table
 * @param {unknown} locale
 * @returns {T}
 */
export function pick(table, locale) {
  const tag = normalize(locale);
  const base = tag.split("-")[0];
  for (const key of [tag, ALIASES[tag], base, ALIASES[base], "en"]) {
    if (key && Object.hasOwn(table, key)) return table[key];
  }
  return Object.values(table)[0];
}

/**
 * @template {string} K
 * @param {Record<string, Partial<Record<K, string>>>} messages keyed by locale, then message key
 * @returns {(locale: unknown, key: K, values?: Record<string, string | number>) => string}
 */
export function createTranslator(messages) {
  return (locale, key, values = {}) => {
    const table = pick(messages, locale);
    const text = table[key] ?? messages.en?.[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in values ? String(values[name]) : match));
  };
}

// Try the full BCP 47 tag first, then its parents (e.g. zh-Hans-CN → zh-Hans → zh).
export function matchLanguage(languages, preferences) {
  const keys = new Map(Object.keys(languages).map(key => [key.toLowerCase(), key]));
  for (const preference of preferences) {
    if (!preference) continue;
    let tag = preference.toLowerCase().replaceAll('_', '-');
    while (tag) {
      if (keys.has(tag)) return keys.get(tag);
      const end = tag.lastIndexOf('-');
      if (end < 0) break;
      tag = tag.slice(0, end);
    }
  }
  return '';
}

export function interpolate(template, values) {
  return template.replace(/\{(\w+)\}/g, (token, key) => values?.[key] ?? token);
}

export function translator(catalog, language) {
  const primary = catalog.languages[language].messages;
  const fallback = catalog.languages[catalog.default].messages;
  return (key, values) => interpolate(primary[key] ?? fallback[key] ?? key, values);
}

// Resolve only explicit @references, keeping IDs and training parameters stable.
export function localize(data, translate) {
  if (Array.isArray(data)) return data.map(value => localize(value, translate));
  if (data !== null && typeof data === 'object') {
    return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, localize(value, translate)]));
  }
  return typeof data === 'string' && data.startsWith('@') ? translate(data.slice(1)) : data;
}

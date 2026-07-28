const formulaPrefix = /^[\t\r\n ]*[=+\-@]/;

export function csvValue(value: unknown) {
  const text = value == null ? "" : String(value);
  const safe = formulaPrefix.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

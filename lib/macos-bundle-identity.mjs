export function normalizeBundleExecutableName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!name || name === '.' || name === '..' || name.startsWith('.')
    || Buffer.byteLength(name, 'utf8') > 255
    || /[\/\\\0\r\n\u0000-\u001f\u007f]/u.test(name)) return null;
  return name;
}

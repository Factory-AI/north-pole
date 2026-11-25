/**
 * Keeps the first item of every id and reports the later ones as errors.
 * Ids are compared exactly (case-sensitive).
 *
 * @param {import('./manifest.js').ManifestItem[]} items
 * @returns {{ unique: import('./manifest.js').ManifestItem[], errors: import('./manifest.js').ManifestError[] }}
 */
export function dedupeById(items) {
  const seen = new Set();
  const unique = [];
  const errors = [];
  for (const item of items) {
    if (seen.has(item.id)) {
      errors.push({
        line: item.line,
        code: 'duplicate-id',
        column: 'id',
        message: `id "${item.id}" appears more than once; only the first row is used`,
      });
    } else {
      seen.add(item.id);
      unique.push(item);
    }
  }
  return { unique, errors };
}

/**
 * Wraps a whole order: parse, dedupe, pick boxes, size paper and ribbon, count rolls and spools.
 *
 * @param {string} manifestText Raw manifest CSV.
 * @param {{
 *   boxTypes: import('./packer.js').BoxType[],
 *   roll: { width: number, length: number },
 *   spool: { length: number, cutWaste: number },
 *   bow?: boolean,
 * }} config `bow` defaults to true.
 * @returns {{
 *   gifts: { id: string, recipient: string, box: string, sheet: import('./paper.js').Sheet, ribbon: number }[],
 *   rejected: { id: string, reason: 'too-large'|'needs-reinforced' }[],
 *   errors: import('./manifest.js').ManifestError[],
 *   totals: { gifts: number, rolls: number, spools: number, ribbonMm: number },
 * }}
 * @throws {RangeError} If a sheet cannot be cut from the roll or a ribbon piece from a spool.
 */
export function wrapOrder(manifestText, config) {
  throw new Error('not implemented');
}

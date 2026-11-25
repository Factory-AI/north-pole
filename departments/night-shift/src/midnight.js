const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const formatters = new Map();

function offsetFormatter(zone) {
  let formatter = formatters.get(zone);
  if (!formatter) {
    try {
      formatter = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
    } catch (cause) {
      throw new RangeError(`unknown time zone: ${zone}`, { cause });
    }
    formatters.set(zone, formatter);
  }
  return formatter;
}

/** Midnight of `date` read as if it were UTC; the "wall clock" value that a zone's local midnight must match. */
function wallClockMs(date) {
  const match = DATE_PATTERN.exec(date);
  if (match) {
    const wall = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (new Date(wall).toISOString().slice(0, 10) === date) return wall;
  }
  throw new RangeError(`invalid date: ${date}`);
}

function nextDate(date) {
  return new Date(wallClockMs(date) + DAY).toISOString().slice(0, 10);
}

/**
 * UTC offset of a zone at an instant.
 *
 * @param {string} zone IANA zone name, e.g. `Asia/Kolkata`.
 * @param {number} instantMs Milliseconds since the Unix epoch.
 * @returns {number} Minutes east of UTC (negative to the west), e.g. 330 for Kolkata.
 * @throws {RangeError} For an unknown zone or a non-finite instant.
 */
export function zoneOffsetMinutes(zone, instantMs) {
  const label = offsetFormatter(zone)
    .formatToParts(instantMs)
    .find((part) => part.type === 'timeZoneName').value;
  if (label === 'GMT') return 0;
  const match = /^GMT([+-]\d{2})/.exec(label);
  if (!match) throw new RangeError(`unsupported offset ${label} in ${zone}`);
  return Number(match[1]) * 60;
}

/**
 * The instant at which a calendar day begins in a zone.
 *
 * If DST skips local midnight, the day begins at the transition instant (the
 * first instant of that date that exists). If local midnight happens twice, the
 * earlier instant is returned.
 *
 * @param {string} zone IANA zone name.
 * @param {string} date Calendar date, `YYYY-MM-DD`.
 * @returns {number} Milliseconds since the Unix epoch.
 * @throws {RangeError} For an unknown zone or a date that does not exist.
 */
export function utcInstantOfLocalMidnight(zone, date) {
  const wall = wallClockMs(date);
  return wall - zoneOffsetMinutes(zone, wall) * MINUTE;
}

/**
 * The calendar date that a zone's clocks show at an instant.
 *
 * @param {string} zone IANA zone name.
 * @param {number} instantMs Milliseconds since the Unix epoch.
 * @returns {string} Date as `YYYY-MM-DD`.
 * @throws {RangeError} For an unknown zone or a non-finite instant.
 */
export function localDateOf(zone, instantMs) {
  const local = new Date(instantMs + zoneOffsetMinutes(zone, instantMs) * MINUTE);
  const month = String(local.getMonth() + 1).padStart(2, '0');
  const day = String(local.getDate()).padStart(2, '0');
  return `${local.getFullYear()}-${month}-${day}`;
}

/**
 * Length of a local calendar day, which is not always 24 hours.
 *
 * @param {string} zone IANA zone name.
 * @param {string} date Calendar date, `YYYY-MM-DD`.
 * @returns {number} Minutes from the start of `date` to the start of the next date.
 * @throws {RangeError} For an unknown zone or a date that does not exist.
 */
export function dayLengthMinutes(zone, date) {
  return (utcInstantOfLocalMidnight(zone, nextDate(date)) - utcInstantOfLocalMidnight(zone, date)) / MINUTE;
}

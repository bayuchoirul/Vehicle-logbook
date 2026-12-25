export const MONTHS_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des"
];

const MONTHS_FULL_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember"
];

const ISO_DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86400000;

/**
 * Returns today's local calendar date in YYYY-MM-DD format.
 *
 * @returns {string}
 */
export function getLocalTodayIso() {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

/**
 * Extracts a leading YYYY-MM-DD date string or returns null when invalid.
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function extractIsoDate(value) {
  const match = ISO_DATE_PREFIX_RE.exec(String(value || "").trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

/**
 * Adds a whole number of calendar months to an ISO date string (YYYY-MM-DD),
 * clamping to the last day of the target month to prevent overflow.
 *
 * @param {string} isoDate
 * @param {number} months
 * @returns {string}
 */
export function addMonthsToIsoDate(isoDate, months) {
  const match = ISO_DATE_PREFIX_RE.exec(String(isoDate || ""));
  if (!match) return getLocalTodayIso();

  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);

  const totalMonths = monthIndex + Math.round(months);
  const targetYear = year + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDay);

  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(
    2,
    "0"
  )}`;
}

/**
 * Adds a whole number of calendar years to an ISO date string (YYYY-MM-DD).
 *
 * @param {string} isoDate
 * @param {number} years
 * @returns {string}
 */
export function addYearsToIsoDate(isoDate, years) {
  return addMonthsToIsoDate(isoDate, Math.round(years) * 12);
}

/**
 * Adds a whole number of calendar days to an ISO date string (YYYY-MM-DD).
 *
 * @param {string} isoDate
 * @param {number} days
 * @returns {string}
 */
export function addDaysToIsoDate(isoDate, days) {
  const match = ISO_DATE_PREFIX_RE.exec(String(isoDate || ""));
  if (!match) return getLocalTodayIso();

  const utc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const shifted = new Date(utc + Math.round(days) * MS_PER_DAY);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Calculates calendar days between two YYYY-MM-DD dates (positive when toIso > fromIso).
 *
 * @param {string} fromIso
 * @param {string} toIso
 * @returns {number}
 */
export function diffCalendarDaysIso(fromIso, toIso) {
  const m1 = ISO_DATE_PREFIX_RE.exec(String(fromIso || ""));
  const m2 = ISO_DATE_PREFIX_RE.exec(String(toIso || ""));
  if (!m1 || !m2) return 0;

  const utc1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const utc2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((utc2 - utc1) / MS_PER_DAY);
}

/**
 * Checks whether an ISO date falls inside an inclusive `[from, to]` range.
 *
 * An empty bound means "unbounded" on that side. A missing date only passes when
 * no range is set at all, so undated rows never leak into a filtered view.
 *
 * @param {string} date
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
export function isWithinDateRange(date, from, to) {
  if (!date) return !from && !to;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/**
 * Formats an ISO date string into compact Indonesian format (e.g. "29 Nov 2026").
 *
 * @param {string | null | undefined} isoDate
 * @returns {string}
 */
export function formatDateID(isoDate) {
  const match = ISO_DATE_PREFIX_RE.exec(String(isoDate || ""));
  if (!match) return String(isoDate || "—");
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = match[3];
  const monthLabel = MONTHS_SHORT_ID[monthIdx] || match[2];
  return `${day} ${monthLabel} ${year}`;
}

/**
 * Formats a YYYY-MM month key into Indonesian long format (e.g. "November 2026").
 *
 * @param {string} monthKey
 * @returns {string}
 */
export function formatMonthYearID(monthKey) {
  const match = /^(\d{4})-(\d{2})/.exec(String(monthKey || ""));
  if (!match) return String(monthKey || "—");
  const monthIdx = Number(match[2]) - 1;
  return `${MONTHS_FULL_ID[monthIdx] || match[2]} ${match[1]}`;
}

/**
 * Formats a positive day count into compact Indonesian months/days (e.g. "5 bln 12 hr", "18 hari").
 *
 * @param {number} totalDays
 * @returns {string}
 */
export function formatDurationDaysID(totalDays) {
  const absDays = Math.max(0, Math.round(totalDays));
  if (absDays === 0) return "0 hari";

  const months = Math.floor(absDays / 30);
  const days = absDays % 30;

  if (months > 0 && days > 0) return `${months} bln ${days} hr`;
  if (months > 0) return `${months} bln`;
  return `${days} hari`;
}

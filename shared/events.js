'use strict';

// Shared between weekly-announcement-bot and admin-api, so both compute the
// same "next message" content from the same rows. Takes RRule as a
// parameter rather than requiring it directly - Node's module resolution
// for a bare `require('rrule')` from this file would only look in
// shared/node_modules and its ancestors, not in a sibling package's
// node_modules, so each consumer brings its own rrule dependency instead.

const BYDAY_TO_LABEL = {
  MO: 'Mondays', TU: 'Tuesdays', WE: 'Wednesdays',
  TH: 'Thursdays', FR: 'Fridays', SA: 'Saturdays', SU: 'Sundays',
};

const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/**
 * Parses a date string in M/D/YYYY format to a Date object (local midnight).
 * Returns null if invalid.
 *
 * @param {string} dateStr
 * @returns {Date|null}
 */
function parseDate(dateStr) {
  if (!dateStr) return null;
  const [m, d, y] = dateStr.split('/').map(Number);
  if (!m || !d || !y) return null;
  const date = new Date(y, m - 1, d);
  if (isNaN(date.getTime())) return null;
  return date;
}

/**
 * Returns a Date set to local midnight today.
 */
function today() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Returns a Date set to local midnight N days from today.
 */
function daysFromToday(n) {
  const d = today();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/**
 * Formats a date range label for a single or multi-day event.
 * Examples: "Mar 27", "Mar 27-29", "Mar 30-Apr 1"
 *
 * @param {Date} start
 * @param {Date} end
 * @returns {string}
 */
function formatDateRange(start, end) {
  const sm = MONTH_ABBR[start.getMonth()];
  const sd = start.getDate();

  if (!end || start.getTime() === end.getTime()) {
    return `${sm} ${sd}`;
  }

  const em = MONTH_ABBR[end.getMonth()];
  const ed = end.getDate();

  if (start.getMonth() === end.getMonth()) {
    return `${sm} ${sd}-${ed}`;
  }
  return `${sm} ${sd}-${em} ${ed}`;
}

/**
 * Extracts the BYDAY value from a RRULE string.
 * Example: "RRULE:FREQ=WEEKLY;BYDAY=TU" → "TU"
 * Returns null if not a supported weekly rule.
 *
 * @param {string} rruleStr
 * @returns {string|null}
 */
function extractByday(rruleStr) {
  if (!rruleStr) return null;
  if (!rruleStr.includes('FREQ=WEEKLY')) return null;
  const match = rruleStr.match(/BYDAY=([A-Z,]+)/);
  if (!match) return null;
  // Only support single day (e.g. TU), not multi-day (TU,TH)
  const days = match[1].split(',');
  return days.length === 1 ? days[0] : null;
}

/**
 * The start time to show for a row, as "7:30 PM". Empty for all-day events and
 * for cells that are blank or not a time. Accepts the sheet's "7:30:00 PM" and
 * a hand-typed 24-hour "19:30".
 *
 * @param {Object} row
 * @returns {string}
 */
function formatStartTime(row) {
  if (String(row.all_day || '').trim().toUpperCase() === 'TRUE') return '';
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?$/i.exec(String(row.start_time || '').trim());
  if (!match) return '';
  const [, hourText, minutes, period] = match;
  const hour = Number(hourText);
  if (period) return `${hour}:${minutes} ${period.toUpperCase()}`;
  return `${hour % 12 || 12}:${minutes} ${hour >= 12 ? 'PM' : 'AM'}`;
}

/**
 * The title with its church named, as the `church` column says: "NCC" for ncc,
 * "Orangevale" otherwise. Nothing is added when the title already names that
 * church.
 *
 * @param {Object} row
 * @returns {string}
 */
function labelTitle(row) {
  const { title } = row;
  const isNcc = String(row.church || '').trim().toLowerCase() === 'ncc';
  const [mentioned, label] = isNcc ? [/\bNCC\b/, 'NCC'] : [/orangevale/i, 'Orangevale'];
  return mentioned.test(title) ? title : `${title} (${label})`;
}

function createEventsModule(RRule) {
  /**
   * Filters and formats sheet rows into event entries for the window [today, today+windowDays].
   * Returns an array of { sortKey: Date, dateLabel: string, time: string, title: string }
   * objects, sorted by sortKey.
   *
   * @param {Object[]} rows - Raw rows from sheets.js
   * @param {number} [windowDays=45] - how many days ahead to include
   * @returns {{ sortKey: Date, dateLabel: string, time: string, title: string }[]}
   */
  function buildEventEntries(rows, windowDays = 45) {
    const windowStart = today();
    const windowEnd   = daysFromToday(windowDays);
    const entries = [];

    for (const row of rows) {
      const { title, start_date, end_date, recurrence_rule, status, exclude_weekly } = row;

      // Skip events without title or start_date
      if (!title || !start_date) continue;

      // Skip non-confirmed events (if status column exists)
      if (status !== undefined && status !== '' && status.trim().toLowerCase() !== 'confirmed') continue;

      // Skip events excluded from weekly announcement
      if (exclude_weekly && exclude_weekly.trim().toLowerCase() === 'yes') continue;

      const startDt = parseDate(start_date);
      if (!startDt) continue;

      const byday = extractByday(recurrence_rule);

      if (byday) {
        // Recurring weekly event — expand by month in window
        processRecurringEvent(row, startDt, byday, windowStart, windowEnd, entries);
      } else {
        // Single or range event
        const endDt = parseDate(end_date) || startDt;
        if (startDt <= windowEnd && endDt >= windowStart) {
          entries.push({
            sortKey: startDt,
            dateLabel: formatDateRange(startDt, endDt),
            time: formatStartTime(row),
            title: labelTitle(row),
          });
        }
      }
    }

    entries.sort((a, b) => a.sortKey - b.sortKey);
    return entries;
  }

  /**
   * Expands a recurring weekly event into one entry per month within the window.
   */
  function processRecurringEvent(row, startDt, byday, windowStart, windowEnd, entries) {
    const { recurrence_rule } = row;
    const dayLabel = BYDAY_TO_LABEL[byday] ?? byday;

    let rrule;
    try {
      const dtstart = new Date(Date.UTC(startDt.getFullYear(), startDt.getMonth(), startDt.getDate()));
      rrule = RRule.fromString(recurrence_rule.replace(/^RRULE:/, ''));
      rrule = new RRule({ ...rrule.origOptions, dtstart });
    } catch {
      return; // unsupported RRULE, skip silently
    }

    // Get all occurrences within the window (UTC dates from rrule)
    const occurrences = rrule.between(
      new Date(Date.UTC(windowStart.getFullYear(), windowStart.getMonth(), windowStart.getDate())),
      new Date(Date.UTC(windowEnd.getFullYear(), windowEnd.getMonth(), windowEnd.getDate())),
      true
    );

    // Group by month — one entry per month
    const seenMonths = new Set();
    for (const occ of occurrences) {
      const monthKey = `${occ.getUTCFullYear()}-${occ.getUTCMonth()}`;
      if (seenMonths.has(monthKey)) continue;
      seenMonths.add(monthKey);

      const monthLabel = MONTH_ABBR[occ.getUTCMonth()];
      const sortDate = new Date(occ.getUTCFullYear(), occ.getUTCMonth(), occ.getUTCDate());
      entries.push({
        sortKey: sortDate,
        dateLabel: `${monthLabel} (${dayLabel})`,
        time: formatStartTime(row),
        title: labelTitle(row),
      });
    }
  }

  /**
   * Formats the final WhatsApp message from a list of event entries.
   *
   * @param {{ dateLabel: string, time?: string, title: string }[]} entries
   * @returns {string}
   */
  function formatMessage(entries) {
    // Two lines per event: WhatsApp's font is proportional, so this is what
    // keeps every title aligned, with or without a time.
    const blocks = entries.map((entry) => {
      const when = entry.time ? `${entry.dateLabel} · ${entry.time}` : entry.dateLabel;
      return `*${when}*\n${entry.title}`;
    });
    return ['📅 *Próximos Eventos*', ...blocks].join('\n\n');
  }

  return { buildEventEntries, formatMessage };
}

module.exports = { createEventsModule, parseDate, formatDateRange, extractByday };

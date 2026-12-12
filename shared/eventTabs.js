'use strict';

// The "events_tabs" row of the events spreadsheet's Settings tab says which
// tab holds each year, e.g. "2026:0,2027:123456" (year:gid). admin-api,
// weekly-announcement-bot, church-calendar and events-sync all read it.
const EVENTS_TABS_KEY = 'events_tabs';

/**
 * @param {string} [value]
 * @returns {{year:number, gid:number}[]} sorted by year; [] when not configured
 * @throws when the value is mistyped - dropping a tab silently would make a
 *   whole year of events disappear.
 */
function parseEventTabs(value) {
  const text = String(value ?? '').trim();
  if (!text) return [];

  const tabs = text.split(',').map((item) => {
    const match = /^(\d{4}):(\d+)$/.exec(item.trim());
    if (!match) throw new Error(`${EVENTS_TABS_KEY} inválido: "${item.trim()}" (use ano:gid)`);
    return { year: Number(match[1]), gid: Number(match[2]) };
  });

  for (const field of ['year', 'gid']) {
    if (new Set(tabs.map((t) => t[field])).size !== tabs.length) {
      throw new Error(`${EVENTS_TABS_KEY} inválido: ${field} repetido em "${text}"`);
    }
  }

  return tabs.sort((a, b) => a.year - b.year);
}

/**
 * The events_tabs value among the Settings rows ({key, value}). Two rows with
 * the key are an error: each reader could pick a different one.
 */
function findEventTabsValue(rows) {
  const matches = rows.filter((r) => String(r.key ?? '').trim() === EVENTS_TABS_KEY);
  if (matches.length > 1) {
    throw new Error(`${EVENTS_TABS_KEY} inválido: há ${matches.length} linhas com essa chave em Settings`);
  }
  return matches[0]?.value;
}

/** Year of an "M/D/YYYY" sheet date, or null. */
function yearOfSheetDate(value) {
  const match = /^\d{1,2}\/\d{1,2}\/(\d{4})$/.exec(String(value ?? '').trim());
  return match ? Number(match[1]) : null;
}

module.exports = { EVENTS_TABS_KEY, parseEventTabs, findEventTabsValue, yearOfSheetDate };

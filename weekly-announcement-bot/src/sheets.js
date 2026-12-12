'use strict';

const axios = require('axios');
const { parseEventTabs, findEventTabsValue } = require('../../shared/eventTabs');

// gid of the "Settings" tab in the events spreadsheet (confirmed via
// spreadsheets.get: gid=0 is "Events", gid=1434227925 is "Settings").
const SETTINGS_GID = 1434227925;

/**
 * Fetches and parses one events tab of the public Google Sheets calendar.
 * Uses CSV export — no API key required (sheet must be publicly readable).
 *
 * @param {number} [gid] - which tab
 * @returns {Promise<Object[]>} Array of raw row objects with string values
 */
async function fetchSheetRows(gid = 0) {
  const sheetId = process.env.SHEET_ID;
  if (!sheetId) throw new Error('SHEET_ID must be set in .env');

  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
  const response = await axios.get(url, { timeout: 15000 });
  return parseCSV(response.data);
}

async function fetchSettingsRows() {
  const sheetId = process.env.SHEET_ID;
  if (!sheetId) throw new Error('SHEET_ID must be set in .env');

  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${SETTINGS_GID}`;
  const response = await axios.get(url, { timeout: 15000 });
  return parseCSV(response.data);
}

/**
 * Fetches the "Settings" tab (key/value rows) from the same spreadsheet.
 *
 * @returns {Promise<Record<string,string>>}
 */
async function fetchSettings() {
  const rows = await fetchSettingsRows();
  const settings = {};
  for (const row of rows) {
    if (row.key) settings[row.key.trim()] = (row.value || '').trim();
  }
  return settings;
}

/**
 * The rows of every events tab (one per year, listed in Settings). Rejects if
 * Settings or any tab cannot be read, so a partial message is never sent.
 *
 * @returns {Promise<Object[]>}
 */
async function fetchAllEventRows() {
  const tabs = parseEventTabs(findEventTabsValue(await fetchSettingsRows()));
  const gids = tabs.length > 0 ? tabs.map((t) => t.gid) : [0];
  const rows = await Promise.all(gids.map((gid) => fetchSheetRows(gid)));
  return rows.flat();
}

/**
 * Parses a CSV string into an array of objects keyed by header row.
 *
 * @param {string} csv
 * @returns {Object[]}
 */
function parseCSV(csv) {
  const rows = parseCSVRows(csv);
  if (rows.length < 2) return [];

  const headers = rows[0].map(h => h.trim());

  const result = [];
  for (let i = 1; i < rows.length; i++) {
    const values = rows[i];
    if (values.every(v => v.trim() === '')) continue;

    const row = {};
    headers.forEach((h, idx) => {
      row[h] = (values[idx] ?? '').trim();
    });
    result.push(row);
  }
  return result;
}

/**
 * Parses a full CSV document into rows of cells in a single quote-aware
 * pass, per RFC4180: a comma or newline inside a quoted field is part of
 * the field's value, not a column/row separator, and "" inside a quoted
 * field is an escaped literal quote.
 *
 * Splitting into lines before parsing quotes (the previous approach here)
 * corrupts any row whose cell contains an embedded newline - e.g. a
 * recurrence_rule storing "RRULE:...\nEXDATE:..." on two lines, which
 * Google Sheets' CSV export correctly wraps in quotes. That newline would
 * get treated as ending the row early, silently blanking every column
 * after it for that row and misdirecting the remainder into a bogus
 * extra row.
 *
 * @param {string} csv
 * @returns {string[][]}
 */
function parseCSVRows(csv) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];

    if (inQuotes) {
      if (ch === '"') {
        if (csv[i + 1] === '"') { cell += '"'; i++; }
        else { inQuotes = false; }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      // Skip - a following '\n' (or a lone '\r', unlikely from Sheets)
      // ends the row on its own.
    } else if (ch === '\n') {
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else {
      cell += ch;
    }
  }

  // The document may or may not end with a trailing newline.
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

module.exports = { fetchSheetRows, fetchAllEventRows, fetchSettings, parseCSV, parseCSVRows };

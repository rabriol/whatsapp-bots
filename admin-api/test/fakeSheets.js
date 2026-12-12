'use strict';

// In-memory stand-in for src/sheetsClient, used by the events tests and by
// devServer.js so neither ever touches the real spreadsheet.

/**
 * @param {Record<string, {gid:number, values:string[][]}>} tabs - by tab title,
 *   values including the header row.
 */
function createFakeSheets(tabs) {
  const data = structuredClone(tabs);

  function tab(name) {
    if (!data[name]) throw new Error(`Unable to parse range: ${name}`);
    return data[name];
  }

  const toRow = (headers, rowValues) => headers.map((h) => String(rowValues[h] ?? ''));

  return {
    data,
    async listSheets() {
      return Object.entries(data).map(([title, t]) => ({ gid: t.gid, title }));
    },
    async readSheet(name) {
      const [headers = [], ...body] = tab(name).values;
      const rows = body.map((row, i) => ({
        rowNumber: i + 2,
        values: Object.fromEntries(headers.map((h, col) => [h, String(row[col] ?? '').trim()])),
      }));
      return { headers: [...headers], rows };
    },
    async appendRow(name, headers, rowValues) {
      tab(name).values.push(toRow(headers, rowValues));
    },
    async updateRow(name, rowNumber, headers, rowValues) {
      tab(name).values[rowNumber - 1] = toRow(headers, rowValues);
    },
    async clearRow(name, rowNumber) {
      tab(name).values[rowNumber - 1] = [];
    },
    // Birthdays/announcements are not part of this fixture.
    async readRawRows() { return []; },
    async appendRawRow() {},
    async updateRawRow() {},
  };
}

/** Makes every later require of src/sheetsClient return `fake`. */
function installFakeSheets(fake) {
  const id = require.resolve('../src/sheetsClient');
  require.cache[id] = { id, filename: id, loaded: true, exports: fake };
}

module.exports = { createFakeSheets, installFakeSheets };

'use strict';

const config = require('./config');
const { readSheet, listSheets } = require('./sheetsClient');
const { EVENTS_TABS_KEY, parseEventTabs } = require('../../shared/eventTabs');

/**
 * The events tabs named by the events spreadsheet's Settings tab, resolved
 * from gid to the tab's current title (so renaming a tab is harmless).
 * Without the setting there is a single tab with no year: the original one.
 *
 * @returns {Promise<{year:number|null, gid:number, title:string}[]>}
 */
async function loadEventTabs() {
  const { rows } = await readSheet(config.eventsSettingsSheetName, config.eventsSheetsId);
  const setting = rows.find((r) => r.values.key === EVENTS_TABS_KEY);
  const tabs = parseEventTabs(setting?.values.value);
  if (tabs.length === 0) return [{ year: null, gid: 0, title: config.eventsSheetName }];

  const sheets = await listSheets(config.eventsSheetsId);
  return tabs.map(({ year, gid }) => {
    const sheet = sheets.find((s) => s.gid === gid);
    if (!sheet) throw new Error(`${EVENTS_TABS_KEY}: a aba ${year} (gid ${gid}) não existe na planilha`);
    return { year, gid, title: sheet.title };
  });
}

/** Reads every tab: [{ tab, headers, rows }]. Rejects if any of them fails. */
function readAllTabs(tabs) {
  return Promise.all(tabs.map(async (tab) => ({
    tab,
    ...(await readSheet(tab.title, config.eventsSheetsId)),
  })));
}

module.exports = { loadEventTabs, readAllTabs };

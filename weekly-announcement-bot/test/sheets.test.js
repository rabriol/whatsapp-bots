'use strict';

process.env.SHEET_ID = 'test-events';

const test = require('node:test');
const assert = require('node:assert/strict');
const axios = require('axios');
const { fetchAllEventRows } = require('../src/sheets');

const SETTINGS_GID = '1434227925';
const csvForTab = (title) => `title,start_date\n${title},1/2/2027\n`;

// Answers the CSV export per gid; a gid with no entry fails like a missing tab.
function serve(byGid) {
  const asked = [];
  axios.get = async (url) => {
    const gid = new URL(url).searchParams.get('gid');
    asked.push(gid);
    if (byGid[gid] === undefined) throw new Error(`Request failed: gid ${gid}`);
    return { data: byGid[gid] };
  };
  return asked;
}

const settings = (eventsTabs) => `key,value\nevents_tabs,"${eventsTabs}"\n`;

test('joins the rows of every configured tab', async () => {
  serve({ [SETTINGS_GID]: settings('2026:0,2027:55'), 0: csvForTab('A'), 55: csvForTab('B') });
  const rows = await fetchAllEventRows();
  assert.deepEqual(rows.map((r) => r.title), ['A', 'B']);
});

test('without events_tabs reads only the first tab', async () => {
  const asked = serve({ [SETTINGS_GID]: 'key,value\nevent_window_days,30\n', 0: csvForTab('A') });
  assert.deepEqual((await fetchAllEventRows()).map((r) => r.title), ['A']);
  assert.deepEqual(asked, [SETTINGS_GID, '0']);
});

test('rejects rather than returning part of the events', async () => {
  serve({ [SETTINGS_GID]: settings('2026:0,2027:55'), 0: csvForTab('A') });
  await assert.rejects(fetchAllEventRows(), /gid 55/);
});

test('rejects when Settings cannot be read', async () => {
  serve({ 0: csvForTab('A') });
  await assert.rejects(fetchAllEventRows(), /gid/);
});

test('rejects a mistyped events_tabs', async () => {
  serve({ [SETTINGS_GID]: settings('2027;55'), 0: csvForTab('A') });
  await assert.rejects(fetchAllEventRows(), /events_tabs/);
});

test('rejects two events_tabs rows instead of picking one', async () => {
  serve({
    [SETTINGS_GID]: `${settings('2026:0,2027:55')}events_tabs,"2028:99"\n`,
    0: csvForTab('A'), 55: csvForTab('B'), 99: csvForTab('C'),
  });
  await assert.rejects(fetchAllEventRows(), /events_tabs/);
});

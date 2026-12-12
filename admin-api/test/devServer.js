'use strict';

// Runs the real admin-api on port 3000 against made-up data, so the UI can be
// exercised without touching the church's spreadsheet or slides.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.PORT = '3000';
process.env.GOOGLE_SHEETS_ID = 'fake-main';
process.env.EVENTS_SHEETS_ID = 'fake-events';
process.env.EVENTS_SHEET_NAME = 'Events';
process.env.EVENTS_SETTINGS_SHEET_NAME = 'Settings';
process.env.SLIDES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'slides-fake-'));

const { createFakeSheets, installFakeSheets } = require('./fakeSheets');

const HEADERS = [
  'row_id', 'title', 'start_date', 'start_time', 'end_date', 'end_time', 'timezone',
  'all_day', 'recurrence_rule', 'status', 'sync_action', 'church',
];
const event = (id, title, date, rule = '') => [
  id, title, date, '10:00:00 AM', date, '11:00:00 AM', 'America/Los_Angeles',
  'FALSE', rule, 'confirmed', 'UPSERT', 'orangevale',
];

installFakeSheets(createFakeSheets({
  Events: {
    gid: 0,
    values: [
      HEADERS,
      event('E-0001', 'Exemplo 2026 - Programação de Natal', '12/19/2026'),
      event('E-0002', 'Exemplo 2026 - Culto', '12/26/2026'),
    ],
  },
  'Events 2027': {
    gid: 55,
    values: [HEADERS, event('E-0003', 'Exemplo 2027 - Culto', '1/2/2027', 'RRULE:FREQ=WEEKLY;BYDAY=SA')],
  },
  Settings: { gid: 7, values: [['key', 'value'], ['events_tabs', '2026:0,2027:55']] },
}));

require('../src/index');

'use strict';

process.env.GOOGLE_SHEETS_ID = 'test-main';
process.env.EVENTS_SHEETS_ID = 'test-events';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildPlan, runSteps } = require('../scripts/create-events-2027');

const LAST_DAY = 'RRULE:FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1';

// The nine originals as they look in the sheet (only the fields that matter).
const ORIGINALS = [
  ['E-0016', 'Culto de Sábado (Manhã)', '1/3/2026', '1/3/2026', 'RRULE:FREQ=WEEKLY;BYDAY=SA;UNTIL=20261231T235959Z\nEXDATE:20260801T000000Z'],
  ['E-0028', 'Ensaio Coral Orangevale (Após Culto Divino)', '9/26/2026', '12/31/2026', 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SA;UNTIL=20261231T235959Z\nEXDATE:20261107T123000'],
  ['E-0001', 'Encontro Casais (Depto Família) (Noite)', '1/3/2026', '1/3/2026', 'RRULE:FREQ=MONTHLY;BYDAY=SA;BYSETPOS=1;UNTIL=20261226T235959Z'],
  ['E-0002', 'Liga Jovem (Depto Jovem) (Tarde)', '1/10/2026', '1/10/2026', 'RRULE:FREQ=MONTHLY;BYDAY=SA;BYSETPOS=2;UNTIL=20261212T235959Z'],
  ['E-0004', 'Sábado da Família (Tarde Livre)', '1/24/2026', '1/24/2026', 'RRULE:FREQ=MONTHLY;BYDAY=SA;BYSETPOS=4;UNTIL=20261226T235959Z'],
  ['E-0007', 'Culto de Oração (Zoom) (Noite)', '1/7/2026', '1/7/2026', 'RRULE:FREQ=WEEKLY;BYDAY=WE;UNTIL=20261231T235959Z'],
  ['E-0023', 'Orchestra Practice (NCC)', '1/17/2026', '', 'RRULE:FREQ=MONTHLY;BYDAY=SA;BYSETPOS=3;COUNT=12'],
  ['E-0038', 'Alguel Igreja Orangevale', '3/30/2026', '', LAST_DAY],
  ['E-0038', 'Whispering Pines School Doação', '3/30/2026', '', LAST_DAY],
];

function sheet() {
  const rows = ORIGINALS.map(([row_id, title, start_date, end_date, recurrence_rule], i) => ({
    rowNumber: i + 2,
    values: {
      row_id, title, start_date, end_date, recurrence_rule,
      sync_action: 'UPSERT', event_id: 'old', checksum: 'old', last_synced_at: 'old', last_error: 'old',
      church: 'orangevale', exclude_weekly: 'yes',
    },
  }));
  // Same title as a recurring one, but a one-off: must not be picked.
  rows.push({ rowNumber: 11, values: { row_id: 'E-0076', title: 'Encontro Casais (Depto Família) (Noite)', start_date: '6/20/2026', recurrence_rule: '' } });
  return { sheetTitles: ['Events', 'Settings'], settings: {}, rows };
}

test('copies the nine recurring events with their 2027 start', () => {
  const { copies } = buildPlan(sheet());
  assert.deepEqual(copies.map((c) => [c.row_id, c.start_date, c.end_date]), [
    ['E-0077', '1/2/2027', '1/2/2027'],
    ['E-0078', '1/2/2027', '1/2/2027'],
    ['E-0079', '1/2/2027', '1/2/2027'],
    ['E-0080', '1/9/2027', '1/9/2027'],
    ['E-0081', '1/23/2027', '1/23/2027'],
    ['E-0082', '1/6/2027', '1/6/2027'],
    ['E-0083', '1/16/2027', ''],
    ['E-0084', '1/31/2027', ''],
    ['E-0085', '1/31/2027', ''],
  ]);
  for (const copy of copies) {
    assert.match(copy.recurrence_rule, /^RRULE:FREQ=[^\n]*;UNTIL=20271231T235959Z$/);
    assert.doesNotMatch(copy.recurrence_rule, /EXDATE|COUNT/);
    assert.deepEqual(
      [copy.sync_action, copy.event_id, copy.checksum, copy.last_synced_at, copy.last_error],
      ['UPSERT', '', '', '', ''],
    );
    assert.equal(copy.church, 'orangevale');
    assert.equal(copy.exclude_weekly, 'yes');
  }
  assert.equal(copies[1].recurrence_rule, 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=SA;UNTIL=20271231T235959Z');
});

test('ends only the two originals that had no end date', () => {
  const { caps } = buildPlan(sheet());
  assert.deepEqual(caps.map((c) => [c.rowNumber, c.values.title, c.values.recurrence_rule]), [
    [9, 'Alguel Igreja Orangevale', `${LAST_DAY};UNTIL=20261231T235959Z`],
    [10, 'Whispering Pines School Doação', `${LAST_DAY};UNTIL=20261231T235959Z`],
  ]);
  assert.equal(caps[0].values.event_id, 'old');
});

test('refuses to run twice', () => {
  assert.throws(() => buildPlan({ ...sheet(), sheetTitles: ['Events', 'Events 2027'] }), /Events 2027/);
  assert.throws(() => buildPlan({ ...sheet(), settings: { events_tabs: '2026:0,2027:5' } }), /events_tabs/);
});

test('aborts when a title is missing or ambiguous', () => {
  const missing = sheet();
  missing.rows.shift();
  assert.throws(() => buildPlan(missing), /Culto de Sábado/);
  const twice = sheet();
  twice.rows.push(twice.rows[0]);
  assert.throws(() => buildPlan(twice), /Culto de Sábado/);
});

test('a failed write says which steps are done and which are left', async () => {
  const log = [];
  const ran = [];
  const steps = [
    ['criar a aba', async () => ran.push(1)],
    ['gravar os eventos', async () => { throw new Error('quota'); }],
    ['gravar events_tabs', async () => ran.push(3)],
  ];
  await assert.rejects(runSteps(steps, (line) => log.push(line)), (err) => {
    assert.match(err.message, /quota/);
    assert.match(err.message, /Feito: criar a aba/);
    assert.match(err.message, /Falta: gravar os eventos; gravar events_tabs/);
    return true;
  });
  assert.deepEqual(ran, [1]);
  assert.deepEqual(log, ['ok: criar a aba']);
});

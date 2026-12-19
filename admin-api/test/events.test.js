'use strict';

process.env.GOOGLE_SHEETS_ID = 'test-main';
process.env.EVENTS_SHEETS_ID = 'test-events';
process.env.EVENTS_SHEET_NAME = 'Events';
process.env.EVENTS_SETTINGS_SHEET_NAME = 'Settings';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { createFakeSheets, installFakeSheets } = require('./fakeSheets');

const HEADERS = ['row_id', 'title', 'start_date', 'end_date', 'recurrence_rule', 'status', 'sync_action', 'event_id'];

// The router keeps a reference to the sheetsClient module, so one fake object
// is installed once and its contents swapped per test.
const fake = createFakeSheets({});
installFakeSheets(fake);
const router = require('../src/routes/events');

function reset({ eventsTabs = '2026:0,2027:55', rows2027 = [] } = {}) {
  for (const key of Object.keys(fake.data)) delete fake.data[key];
  fake.data.Events = { gid: 0, values: [HEADERS, ['E-0005', 'Culto', '1/3/2026', '1/3/2026', '', 'confirmed', 'UPSERT', 'abc']] };
  fake.data.Renomeada = { gid: 55, values: [HEADERS, ...rows2027] };
  const settings = [['key', 'value']];
  if (eventsTabs !== null) settings.push(['events_tabs', eventsTabs]);
  fake.data.Settings = { gid: 7, values: settings };
}

let server;
let base;
test.before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/events', router);
  app.use((err, req, res, next) => res.status(500).json({ error: err.message }));
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api/events`;
});
test.after(() => server.close());

async function call(method, path, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

test('lists an empty new tab, found by gid even after a rename', async () => {
  reset();
  const res = await call('GET', '/all?year=2027');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { events: [], years: [2026, 2027], year: 2027 });
});

test('a new event goes to the tab of its start date year, continuing row_id', async () => {
  reset();
  const res = await call('POST', '', { title: 'Ano Novo', startDate: '1/2/2027' });
  assert.equal(res.status, 201);
  assert.equal(res.body.year, 2027);
  assert.equal(res.body.rowId, 'E-0006');
  assert.equal(fake.data.Renomeada.values.length, 2);
  assert.equal(fake.data.Events.values.length, 2);
});

test('refuses a new event for a year with no tab', async () => {
  reset();
  const res = await call('POST', '', { title: 'Longe', startDate: '1/2/2028' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /Não existe aba para o ano 2028/);
});

test('refuses to edit or change status without a year', async () => {
  reset();
  const before = structuredClone(fake.data);
  const edit = await call('PUT', '/2', { title: 'X', startDate: '1/3/2026' });
  const status = await call('PUT', '/2/status', { status: 'cancelled' });
  assert.equal(edit.status, 400);
  assert.equal(status.status, 400);
  assert.match(edit.body.error, /Informe o ano/);
  assert.deepEqual(fake.data, before);
});

test('a row number is looked up only in the tab of that year', async () => {
  reset();
  const res = await call('PUT', '/2?year=2027', { title: 'X', startDate: '1/3/2027' });
  assert.equal(res.status, 404);
  assert.equal(fake.data.Events.values[1][1], 'Culto');
});

test('refuses to move an event to another year', async () => {
  reset();
  const res = await call('PUT', '/2?year=2026', { title: 'Culto', startDate: '1/2/2027' });
  assert.equal(res.status, 400);
  assert.match(res.body.error, /mudar o ano/);
  assert.equal(fake.data.Events.values[1][2], '1/3/2026');
});

test('edits and changes status in the tab of the given year', async () => {
  reset({ rows2027: [['E-0006', 'Novo', '1/2/2027', '1/2/2027', '', 'confirmed', 'UPSERT', '']] });
  const edit = await call('PUT', '/2?year=2027', { title: 'Editado', startDate: '1/9/2027' });
  const status = await call('PUT', '/2/status?year=2027', { status: 'cancelled' });
  assert.equal(edit.status, 200);
  assert.equal(status.status, 200);
  assert.equal(fake.data.Renomeada.values[1][1], 'Editado');
  assert.equal(fake.data.Renomeada.values[1][5], 'cancelled');
  assert.equal(fake.data.Events.values[1][5], 'confirmed');
});

test('the preview joins every tab', async () => {
  reset();
  const soon = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
  const date = `${soon.getMonth() + 1}/${soon.getDate()}/${soon.getFullYear()}`;
  fake.data.Events.values.push(['E-0010', 'Do 2026', date, date, '', 'confirmed', '', '']);
  fake.data.Renomeada.values.push(['E-0011', 'Do 2027', date, date, '', 'confirmed', '', '']);
  const res = await call('GET', '/preview');
  assert.deepEqual(res.body.entries.map((e) => e.title).sort(), ['Do 2026 (Orangevale)', 'Do 2027 (Orangevale)']);
});

test('without events_tabs everything behaves as before', async () => {
  reset({ eventsTabs: null });
  const list = await call('GET', '/all');
  assert.deepEqual(list.body.years, []);
  assert.equal(list.body.year, null);
  const created = await call('POST', '', { title: 'Novo', startDate: '1/2/2027' });
  assert.equal(created.status, 201);
  assert.equal(fake.data.Events.values.length, 3);
  const edit = await call('PUT', '/2', { title: 'Culto', startDate: '1/2/2027' });
  assert.equal(edit.status, 200);
});

test('a mistyped events_tabs is an error, not a missing year', async () => {
  reset({ eventsTabs: '2027;55' });
  const res = await call('GET', '/all');
  assert.equal(res.status, 500);
  assert.match(res.body.error, /events_tabs/);
});

test('two events_tabs rows are an error, not a silently ignored one', async () => {
  reset();
  fake.data.Settings.values.push(['events_tabs', '2028:999']);
  const res = await call('GET', '/all');
  assert.equal(res.status, 500);
  assert.match(res.body.error, /events_tabs/);
});

test('refuses to create in a tab that has no header row', async () => {
  reset();
  fake.data.Renomeada.values = [];
  const res = await call('POST', '', { title: 'Perdido', startDate: '1/2/2027' });
  assert.equal(res.status, 500);
  assert.match(res.body.error, /cabeçalho/);
  assert.deepEqual(fake.data.Renomeada.values, []);
});

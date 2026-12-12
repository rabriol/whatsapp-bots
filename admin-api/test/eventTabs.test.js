'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EVENTS_TABS_KEY, parseEventTabs, yearOfSheetDate } = require('../../shared/eventTabs');

test('parses year:gid pairs sorted by year', () => {
  assert.equal(EVENTS_TABS_KEY, 'events_tabs');
  assert.deepEqual(parseEventTabs(' 2027:55 , 2026:0 '), [{ year: 2026, gid: 0 }, { year: 2027, gid: 55 }]);
});

test('a blank or missing setting means no tabs are configured', () => {
  assert.deepEqual(parseEventTabs(''), []);
  assert.deepEqual(parseEventTabs('   '), []);
  assert.deepEqual(parseEventTabs(undefined), []);
});

test('a mistyped setting throws instead of silently dropping a tab', () => {
  for (const bad of ['2027;5', '2027:', 'x:1', '2027:1,2027:2', '2026:0,2027:0', '2026:0,']) {
    assert.throws(() => parseEventTabs(bad), /events_tabs/, bad);
  }
});

test('yearOfSheetDate reads the year of an M/D/YYYY date', () => {
  assert.equal(yearOfSheetDate('1/2/2027'), 2027);
  assert.equal(yearOfSheetDate(''), null);
  assert.equal(yearOfSheetDate(undefined), null);
});

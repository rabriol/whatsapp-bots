'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { RRule } = require('rrule');
const { createEventsModule } = require('../../shared/events');

const { buildEventEntries, formatMessage } = createEventsModule(RRule);

function inDays(n) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
}

// The two lines of one event: when, then what.
const block = (row) => formatMessage(buildEventEntries([
  { title: 'Culto', start_date: inDays(3), status: 'confirmed', ...row },
], 30)).split('\n').slice(2, 4).join('\n');

test('a timed event shows its start time next to the date, without seconds', () => {
  assert.match(block({ all_day: 'FALSE', start_time: '7:30:00 PM' }), /^\*\w{3} \d{1,2} · 7:30 PM\*\nCulto \(Orangevale\)$/);
});

test('an all-day event shows no time, even if the cell has one', () => {
  assert.match(block({ all_day: 'TRUE', start_time: '10:00:00 AM' }), /^\*\w{3} \d{1,2}\*\nCulto \(Orangevale\)$/);
});

test('an event without a start time shows only the date', () => {
  assert.match(block({ all_day: 'FALSE', start_time: '' }), /^\*\w{3} \d{1,2}\*\nCulto \(Orangevale\)$/);
});

test('a 24-hour time typed in the sheet is shown in the same style', () => {
  assert.match(block({ all_day: 'FALSE', start_time: '19:30' }), / · 7:30 PM\*/);
  assert.match(block({ all_day: 'FALSE', start_time: '00:15' }), / · 12:15 AM\*/);
});

test('text that is not a time is left out', () => {
  assert.match(block({ all_day: 'FALSE', start_time: 'a definir' }), /^\*\w{3} \d{1,2}\*\nCulto \(Orangevale\)$/);
});

test('a weekly event shows the time on its monthly line', () => {
  const row = { all_day: 'FALSE', start_time: '9:30:00 AM', recurrence_rule: 'RRULE:FREQ=WEEKLY;BYDAY=SA', start_date: inDays(0) };
  assert.match(block(row), /^\*\w{3} \(Saturdays\) · 9:30 AM\*\nCulto \(Orangevale\)$/);
});

test('every title starts its own line, with a blank line between events', () => {
  const message = formatMessage([
    { dateLabel: 'Jan 23', time: '1:00 PM', title: 'Sábado da Família' },
    { dateLabel: 'Jan 24', time: '', title: 'Training Day' },
  ]);
  assert.strictEqual(message, [
    '📅 *Próximos Eventos*',
    '',
    '*Jan 23 · 1:00 PM*',
    'Sábado da Família',
    '',
    '*Jan 24*',
    'Training Day',
  ].join('\n'));
});

const title = (row) => buildEventEntries([
  { start_date: inDays(3), status: 'confirmed', ...row },
], 30)[0].title;

test('an event that is not from the NCC is labelled (Orangevale)', () => {
  assert.strictEqual(title({ title: 'Santa Ceia', church: 'orangevale' }), 'Santa Ceia (Orangevale)');
  assert.strictEqual(title({ title: 'Santa Ceia', church: '' }), 'Santa Ceia (Orangevale)');
});

test('a title that already names Orangevale is not labelled twice', () => {
  assert.strictEqual(title({ title: 'Ensaio Coral Orangevale', church: 'orangevale' }), 'Ensaio Coral Orangevale');
});

test('an NCC event keeps one NCC mention', () => {
  assert.strictEqual(title({ title: 'Fall Conference (NCC)', church: 'ncc' }), 'Fall Conference (NCC)');
  assert.strictEqual(title({ title: 'NCC Orchestra Concert', church: 'ncc' }), 'NCC Orchestra Concert');
  assert.strictEqual(title({ title: "Guy's Night", church: 'ncc' }), "Guy's Night (NCC)");
});

test('the church column decides, not the title', () => {
  assert.strictEqual(title({ title: 'Young Adults (NCC)', church: 'orangevale' }), 'Young Adults (NCC) (Orangevale)');
  assert.strictEqual(title({ title: 'Harvest Festival', church: ' NCC ' }), 'Harvest Festival (NCC)');
});

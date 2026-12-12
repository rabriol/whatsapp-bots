'use strict';

// One-off: creates the "Events 2027" tab with the recurring events that run to
// the end of 2026. Run from admin-api/:
//   node scripts/create-events-2027.js           # shows what it would write
//   node scripts/create-events-2027.js --apply   # writes to the real sheet

const config = require('../src/config');
const { readSheet, appendRow, listSheets, getSheets, columnLetter } = require('../src/sheetsClient');
const { EVENTS_TABS_KEY } = require('../../shared/eventTabs');

const NEW_TAB = 'Events 2027';
const UNTIL_2026 = 'UNTIL=20261231T235959Z';
const UNTIL_2027 = 'UNTIL=20271231T235959Z';
const LAST_DAY = 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1';

// Titles exactly as typed in the sheet ("Alguel" included). `endless` rows have
// no end date in 2026, so the original must be ended or it would show twice.
const RECURRING = [
  { title: 'Culto de Sábado (Manhã)', rule: 'FREQ=WEEKLY;BYDAY=SA', start: '1/2/2027' },
  { title: 'Ensaio Coral Orangevale (Após Culto Divino)', rule: 'FREQ=WEEKLY;INTERVAL=2;BYDAY=SA', start: '1/2/2027' },
  { title: 'Encontro Casais (Depto Família) (Noite)', rule: 'FREQ=MONTHLY;BYDAY=SA;BYSETPOS=1', start: '1/2/2027' },
  { title: 'Liga Jovem (Depto Jovem) (Tarde)', rule: 'FREQ=MONTHLY;BYDAY=SA;BYSETPOS=2', start: '1/9/2027' },
  { title: 'Sábado da Família (Tarde Livre)', rule: 'FREQ=MONTHLY;BYDAY=SA;BYSETPOS=4', start: '1/23/2027' },
  { title: 'Culto de Oração (Zoom) (Noite)', rule: 'FREQ=WEEKLY;BYDAY=WE', start: '1/6/2027' },
  { title: 'Orchestra Practice (NCC)', rule: 'FREQ=MONTHLY;BYDAY=SA;BYSETPOS=3', start: '1/16/2027' },
  { title: 'Alguel Igreja Orangevale', rule: LAST_DAY, start: '1/31/2027', endless: true },
  { title: 'Whispering Pines School Doação', rule: LAST_DAY, start: '1/31/2027', endless: true },
];

/** Everything the script would write, computed from what the sheet holds now. */
function buildPlan({ sheetTitles, settings, rows }) {
  if (sheetTitles.includes(NEW_TAB)) throw new Error(`A aba "${NEW_TAB}" já existe.`);
  if (settings[EVENTS_TABS_KEY] !== undefined) throw new Error(`Settings já tem ${EVENTS_TABS_KEY}.`);

  let lastId = Math.max(0, ...rows.map((r) => Number(/^E-(\d+)$/.exec(r.values.row_id || '')?.[1] || 0)));
  const copies = [];
  const caps = [];

  for (const { title, rule, start, endless } of RECURRING) {
    const matches = rows.filter((r) => r.values.title === title && r.values.recurrence_rule);
    if (matches.length !== 1) {
      throw new Error(`"${title}": esperava 1 linha recorrente, encontrei ${matches.length}.`);
    }
    const [source] = matches;

    lastId += 1;
    copies.push({
      ...source.values,
      row_id: `E-${String(lastId).padStart(4, '0')}`,
      start_date: start,
      end_date: source.values.end_date ? start : '',
      recurrence_rule: `RRULE:${rule};${UNTIL_2027}`,
      sync_action: 'UPSERT',
      event_id: '',
      checksum: '',
      last_synced_at: '',
      last_error: '',
    });

    if (endless && !source.values.recurrence_rule.includes('UNTIL=')) {
      const [first, ...exceptions] = source.values.recurrence_rule.split('\n');
      caps.push({
        rowNumber: source.rowNumber,
        values: { ...source.values, recurrence_rule: [`${first};${UNTIL_2026}`, ...exceptions].join('\n') },
      });
    }
  }

  return { copies, caps };
}

/**
 * Runs [name, fn] steps in order. A failure says what was already written and
 * what is left, since a second run refuses to start over a half-done one.
 */
async function runSteps(steps, log = console.log) {
  const done = [];
  for (const [index, [name, run]] of steps.entries()) {
    try {
      await run();
    } catch (err) {
      const left = steps.slice(index).map(([n]) => n).join('; ');
      throw new Error(`${err.message}\nFeito: ${done.join('; ') || 'nada'}\nFalta: ${left}`);
    }
    done.push(name);
    log(`ok: ${name}`);
  }
}

async function main() {
  const apply = process.argv.includes('--apply');
  const spreadsheetId = config.eventsSheetsId;
  if (!spreadsheetId) throw new Error('EVENTS_SHEETS_ID is not configured');

  const [tabs, events, settingsTab] = await Promise.all([
    listSheets(spreadsheetId),
    readSheet(config.eventsSheetName, spreadsheetId),
    readSheet(config.eventsSettingsSheetName, spreadsheetId),
  ]);
  const settings = Object.fromEntries(settingsTab.rows.map((r) => [r.values.key, r.values.value]));
  const { copies, caps } = buildPlan({ sheetTitles: tabs.map((t) => t.title), settings, rows: events.rows });

  console.log(`Aba nova "${NEW_TAB}" com ${copies.length} eventos:`);
  for (const c of copies) console.log(`  ${c.row_id}  ${c.start_date.padEnd(9)}  ${c.title}  |  ${c.recurrence_rule}`);
  console.log(`Linhas de "${config.eventsSheetName}" que ganham data final:`);
  for (const c of caps) console.log(`  linha ${c.rowNumber}  ${c.values.title}  |  ${c.values.recurrence_rule}`);

  if (!apply) {
    console.log('\nSimulação: nada foi gravado. Use --apply para gravar.');
    return;
  }

  const sheets = await getSheets();
  const source = tabs.find((t) => t.title === config.eventsSheetName);
  const column = columnLetter(events.headers.indexOf('recurrence_rule') + 1);
  let gid;

  await runSteps([
    [`criar a aba "${NEW_TAB}"`, async () => {
      const { data } = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [{ duplicateSheet: { sourceSheetId: source.gid, newSheetName: NEW_TAB, insertSheetIndex: 1 } }],
        },
      });
      gid = data.replies[0].duplicateSheet.properties.sheetId;
      console.log(`gid da aba nova: ${gid}`);
    }],
    ['limpar as linhas copiadas', () => sheets.spreadsheets.values.clear({
      spreadsheetId, range: `'${NEW_TAB}'!A2:ZZ`,
    })],
    ['gravar os eventos recorrentes', () => sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${NEW_TAB}'!A2`,
      valueInputOption: 'RAW',
      requestBody: { values: copies.map((c) => events.headers.map((h) => c[h] ?? '')) },
    })],
    // Only now do the readers learn about the tab.
    [`gravar ${EVENTS_TABS_KEY} em Settings`, () => appendRow(
      config.eventsSettingsSheetName,
      ['key', 'value'],
      { key: EVENTS_TABS_KEY, value: `2026:${source.gid},2027:${gid}` },
      spreadsheetId,
    )],
    // One cell each, so the rest of the 2026 row is left exactly as it is.
    ...caps.map((cap) => [`data final na linha ${cap.rowNumber} (coluna ${column}): ${cap.values.title}`, () => (
      sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `'${config.eventsSheetName}'!${column}${cap.rowNumber}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[cap.values.recurrence_rule]] },
      })
    )]),
  ]);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { buildPlan, runSteps };

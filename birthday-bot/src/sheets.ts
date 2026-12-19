import { config } from "./config";
import { parseVerseRows, Verse } from "./verses";

interface Birthday {
  day: number;
  month: number;
  name: string;
}

export interface Schedule {
  hour: number;
  minute: number;
  tz: string;
}

export const SCHEDULE_DEFAULTS: Schedule = { hour: 7, minute: 0, tz: "America/Los_Angeles" };

// Throws when the sheet cannot be read, so the caller can keep the schedule it
// already has. Returning the defaults here would silently move the send time
// whenever Sheets is briefly unreachable.
export async function getSchedule(): Promise<Schedule> {
  const { googleSheetsId, googleApiKey, settingsSheetName } = config;
  const range = encodeURIComponent(settingsSheetName);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${googleSheetsId}/values/${range}?key=${googleApiKey}`;

  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) {
    throw new Error(`Could not read ${settingsSheetName} sheet (${response.status})`);
  }

  const data = (await response.json()) as { values?: string[][] };
  const rows = data.values || [];
  const byKey: Record<string, string> = {};
  for (const row of rows.slice(1)) {
    if (row[0]) byKey[row[0].trim()] = (row[1] || "").trim();
  }

  const hour = parseInt(byKey["birthday_schedule_hour"], 10);
  const minute = parseInt(byKey["birthday_schedule_minute"], 10);
  const tz = byKey["birthday_schedule_tz"];

  return {
    hour: Number.isFinite(hour) ? hour : SCHEDULE_DEFAULTS.hour,
    minute: Number.isFinite(minute) ? minute : SCHEDULE_DEFAULTS.minute,
    tz: tz || SCHEDULE_DEFAULTS.tz,
  };
}

// The container runs in UTC; "today" must be today in the church's own
// timezone, not the server's, or this drifts by a day near midnight UTC.
function getTodayInTz(tz: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return { year: parseInt(map.year, 10), month: parseInt(map.month, 10), day: parseInt(map.day, 10) };
}

/** Today's names, plus the whole list and the date, which decide the verse. */
export async function getTodaysBirthdays(tz: string) {
  const birthdays = await fetchBirthdays();
  const today = getTodayInTz(tz);
  const names = birthdays
    .filter((b) => b.day === today.day && b.month === today.month)
    .map((b) => b.name);

  return { names, birthdays, today };
}

async function fetchRows(sheetName: string): Promise<string[][]> {
  const { googleSheetsId, googleApiKey } = config;
  const range = encodeURIComponent(sheetName);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${googleSheetsId}/values/${range}?key=${googleApiKey}`;

  const response = await fetch(url, { signal: AbortSignal.timeout(10000) });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Google Sheets API error (${response.status}): ${body}`);
  }

  const data = (await response.json()) as { values?: string[][] };
  return data.values || [];
}

export async function getVerses(): Promise<Verse[]> {
  return parseVerseRows(await fetchRows(config.versesSheetName));
}

async function fetchBirthdays(): Promise<Birthday[]> {
  const rows = await fetchRows(config.sheetName);

  // Skip header row
  return rows.slice(1).map((row) => ({
    day: parseInt(row[0], 10),
    month: parseInt(row[1], 10),
    name: (row[2] || "").trim(),
  })).filter((b) => !isNaN(b.day) && !isNaN(b.month) && b.name);
}

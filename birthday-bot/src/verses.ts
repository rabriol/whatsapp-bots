export interface Verse {
  ref: string;
  text: string;
}

export interface DayMonth {
  day: number;
  month: number;
}

/** Sent when the verses tab cannot be read or has nothing in it. */
export const FALLBACK_VERSE: Verse = {
  ref: "Números 6:24-26",
  text:
    "O Senhor te abençoe e te guarde; o Senhor faça resplandecer o seu rosto sobre ti e tenha " +
    "misericórdia de ti; o Senhor sobre ti levante o seu rosto e te dê a paz.",
};

// How far into the list each new year starts, so that a date does not get the
// same verse again. Any list length that is not a divisor of it works.
const YEAR_STRIDE = 61;

const dateKey = ({ day, month }: DayMonth) => month * 100 + day;

/**
 * The verse of one birthday date: dates take consecutive verses in calendar
 * order, so no two share one within a year while there are verses enough.
 * Nothing is stored; the sheet's own birthdays decide the position.
 */
export function pickVerse(
  verses: Verse[],
  birthdays: DayMonth[],
  today: DayMonth & { year: number }
): Verse {
  if (verses.length === 0) return FALLBACK_VERSE;
  const earlier = new Set(birthdays.map(dateKey).filter((key) => key < dateKey(today)));
  return verses[(today.year * YEAR_STRIDE + earlier.size) % verses.length];
}

/** Rows of the verses tab: header, then reference, text and an optional translation name. */
export function parseVerseRows(rows: string[][]): Verse[] {
  return rows.slice(1).flatMap((row) => {
    const [ref, text, version] = [0, 1, 2].map((i) => (row[i] || "").trim());
    if (!ref || !text) return [];
    return [{ ref: version ? `${ref} (${version})` : ref, text }];
  });
}

export function formatBirthdayMessage(names: string[], verse: Verse): string {
  const nameLines = names.map((n) => `🎈 ${n}`).join("\n");
  return (
    `🎂✨ Parabéns pelo seu dia! ✨🎂\n\n` +
    `Hoje comemoramos a vida de:\n\n` +
    `${nameLines}\n\n` +
    `📖 "${verse.text}" — ${verse.ref}\n\n` +
    `A igreja se alegra com esta data! Que o Senhor renove as forças e multiplique as alegrias neste novo ano de vida! ✨`
  );
}

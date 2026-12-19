import test from "node:test";
import assert from "node:assert";
import { pickVerse, parseVerseRows, formatBirthdayMessage, FALLBACK_VERSE } from "../src/verses";

const verses = Array.from({ length: 160 }, (_, i) => ({ ref: `R${i}`, text: `T${i}` }));
// 124 distinct dates, the first one shared by two people.
const dates = Array.from({ length: 124 }, (_, i) => ({ month: 1 + Math.floor(i / 12), day: 1 + (i % 12) }));
dates.push({ ...dates[0] });
const refOn = (year: number, date: { month: number; day: number }, list = dates) =>
  pickVerse(verses, list, { year, ...date }).ref;

test("every birthday date in a year gets its own verse", () => {
  const refs = dates.slice(0, 124).map((d) => refOn(2027, d));
  assert.strictEqual(new Set(refs).size, 124);
});

test("the same date gets another verse the next year", () => {
  for (const d of dates) assert.notStrictEqual(refOn(2027, d), refOn(2028, d));
});

test("adding a birthday later in the year leaves today's verse alone", () => {
  const today = dates[5];
  assert.strictEqual(refOn(2027, today, [...dates, { month: 12, day: 30 }]), refOn(2027, today));
});

test("an empty list falls back to the fixed verse", () => {
  assert.strictEqual(pickVerse([], dates, { year: 2027, month: 1, day: 1 }), FALLBACK_VERSE);
});

test("reads verses from the tab, skipping the header and incomplete rows", () => {
  const rows = [
    ["referencia", "texto", "versao"],
    ["Salmos 23:1", "O SENHOR é meu pastor.", "Bíblia Livre"],
    ["Salmos 1:3", ""],
    [],
    ["Salmos 46:1", " Deus é nosso refúgio. "],
  ];
  assert.deepStrictEqual(parseVerseRows(rows), [
    { ref: "Salmos 23:1 (Bíblia Livre)", text: "O SENHOR é meu pastor." },
    { ref: "Salmos 46:1", text: "Deus é nosso refúgio." },
  ]);
});

test("people who share a day share one verse", () => {
  assert.strictEqual(
    formatBirthdayMessage(["Ana", "Beto"], { ref: "Salmos 23:1", text: "O SENHOR é meu pastor." }),
    "🎂✨ Parabéns pelo seu dia! ✨🎂\n\nHoje comemoramos a vida de:\n\n🎈 Ana\n🎈 Beto\n\n" +
      '📖 "O SENHOR é meu pastor." — Salmos 23:1\n\n' +
      "A igreja se alegra com esta data! Que o Senhor renove as forças e multiplique as alegrias neste novo ano de vida! ✨"
  );
});

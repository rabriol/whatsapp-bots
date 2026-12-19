import test from "node:test";
import assert from "node:assert";

Object.assign(process.env, {
  GOOGLE_SHEETS_ID: "sheet", GOOGLE_API_KEY: "key", WHATSAPP_GROUP_JID: "group",
  GATEWAY_URL: "http://gateway.test", NOTIFICATION_JID: "alerts", SHEET_NAME: "Sheet1",
});

async function run(verseRows: string[][]) {
  const sent: { jid: string; text: string }[] = [];
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "numeric", day: "numeric" }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("http://gateway.test")) {
      sent.push(JSON.parse(String(init!.body)));
      return new Response("{}");
    }
    const values = u.includes("/values/verses?")
      ? verseRows
      : [["day", "month", "name"], [part("day"), part("month"), "Ana"]];
    return new Response(JSON.stringify({ values }));
  }) as typeof fetch;
  const { runCheck } = await import("../src/scheduler");
  await runCheck("America/Los_Angeles");
  return sent;
}

test("sends today's birthdays with a verse from the tab", async () => {
  const sent = await run([["referencia", "texto"], ["Salmos 23:1", "O SENHOR é meu pastor."]]);
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].jid, "group");
  assert.match(sent[0].text, /🎈 Ana\n\n📖 "O SENHOR é meu pastor\." — Salmos 23:1\n/);
});

test("an empty verse tab still sends the message, and says so to the alerts group", async () => {
  const sent = await run([["referencia", "texto"]]);
  assert.deepStrictEqual(sent.map((s) => s.jid), ["alerts", "group"]);
  assert.match(sent[1].text, /Números 6:24-26/);
});

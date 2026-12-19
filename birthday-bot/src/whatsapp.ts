import { config } from "./config";
import { formatBirthdayMessage, Verse } from "./verses";

async function sendText(jid: string, text: string): Promise<void> {
  const response = await fetch(`${config.gatewayUrl}/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jid, text }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gateway error (${response.status}): ${body}`);
  }
}

export async function sendBirthdayMessage(
  groupJid: string,
  names: string[],
  verse: Verse
): Promise<void> {
  await sendText(groupJid, formatBirthdayMessage(names, verse));
  console.log(`Birthday message sent successfully! Verse: ${verse.ref}`);
}

// Never throws: an alert that fails must not replace the error it reports.
export async function sendAlert(text: string): Promise<void> {
  if (!config.notificationJid) {
    console.warn(`NOTIFICATION_JID not set, alert not delivered: ${text}`);
    return;
  }

  try {
    await sendText(config.notificationJid, `⚠️ *birthday-bot*\n\n${text}`);
  } catch (err) {
    console.error("Failed to deliver alert:", (err as Error).message);
  }
}

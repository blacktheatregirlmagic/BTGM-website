// Shared helpers for the Opportunity Board functions.
// Settings come from Netlify environment variables:
//   NOTION_TOKEN               Notion internal integration secret
//   NOTION_OPPORTUNITIES_DB    ID of the "BTGM Opportunity Board" database
//   BTGM_MEMBER_CODE           the code members use to see contact details

const NOTION_VERSION = "2022-06-28";

export function settings() {
  const token = process.env.NOTION_TOKEN;
  const db = process.env.NOTION_OPPORTUNITIES_DB;
  if (!token || !db) throw new Error("Board is not configured yet");
  return { token, db };
}

export async function notion(path, method = "GET", body, retried = false) {
  const { token } = settings();
  const res = await fetch(`https://api.notion.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  // Notion allows about 3 requests a second. When it says "slow down", wait as asked (up to
  // 3 seconds) and try once more.
  if (res.status === 429 && !retried) {
    const wait = Math.min(3, Number(res.headers.get("Retry-After")) || 1) * 1000;
    await new Promise((ok) => setTimeout(ok, wait));
    return notion(path, method, body, true);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Notion ${res.status}: ${data.message || "error"}`);
  return data;
}

export const text = (p) => (p?.rich_text || p?.title || []).map((t) => t.plain_text).join("");
export const select = (p) => p?.select?.name || "";

export function richText(value, max = 1900) {
  const s = String(value || "").trim().slice(0, max);
  return s ? [{ type: "text", text: { content: s } }] : [];
}

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...extra },
  });
}

export function todayISO() {
  // Orlando time, so a posting stays up through its deadline day
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
}

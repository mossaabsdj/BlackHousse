/**
 * One-off cleanup: older versions wrote customer name / phone / address into the
 * public Firestore `orders/{reference}` documents and into the legacy
 * `events/latest_order` / `events/latest_feedback` singletons.
 *
 * This rewrites every orders/{reference} doc with ONLY the public fields
 * (reference, status, statusLabel, fulfillment, createdAt, updatedAt) and deletes
 * the legacy singleton docs.
 *
 *   node --env-file=.env scripts/scrub-firestore-orders.mjs           (dry run: counts only)
 *   node --env-file=.env scripts/scrub-firestore-orders.mjs --apply   (writes)
 */
import crypto from "node:crypto";

const APPLY = process.argv.includes("--apply");
const PUBLIC_FIELDS = ["reference", "status", "statusLabel", "fulfillment", "createdAt", "updatedAt"];
const LEGACY = ["latest_order", "status_change", "latest_feedback", "feedback_status"];

const projectId = process.env.FIREBASE_PROJECT_ID;
const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
const privateKey = (process.env.FIREBASE_PRIVATE_KEY || "").replace(/^"|"$/g, "").replace(/\\n/g, "\n");
if (!projectId || !clientEmail || !privateKey) {
  console.error("Missing FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY");
  process.exit(1);
}

const b64 = (s) => Buffer.from(s).toString("base64url");

async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64(
    JSON.stringify({
      iss: clientEmail,
      sub: clientEmail,
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
      scope: "https://www.googleapis.com/auth/datastore",
    })
  )}`;
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(privateKey, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  const data = await res.json();
  if (!data.access_token) throw new Error(data.error_description || "token exchange failed");
  return data.access_token;
}

const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
const token = await accessToken();
const call = async (method, url, body) => {
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${url}: HTTP ${res.status} ${await res.text()}`);
  return res.status === 404 ? null : res.json();
};

let scanned = 0;
let toScrub = 0;
let pageToken = "";
do {
  const page = await call("GET", `${base}/orders?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ""}`);
  for (const d of page?.documents || []) {
    scanned++;
    const fields = d.fields || {};
    const extra = Object.keys(fields).filter((k) => !PUBLIC_FIELDS.includes(k));
    if (!extra.length) continue;
    toScrub++;
    if (APPLY) {
      const kept = Object.fromEntries(Object.entries(fields).filter(([k]) => PUBLIC_FIELDS.includes(k)));
      // PATCH without updateMask replaces the whole document
      await call("PATCH", `https://firestore.googleapis.com/v1/${d.name}`, { fields: kept });
    }
  }
  pageToken = page?.nextPageToken || "";
} while (pageToken);

for (const id of LEGACY) {
  if (APPLY) await call("DELETE", `${base}/events/${id}`);
}

console.log(
  `${scanned} order docs scanned, ${toScrub} contain personal data` +
    (APPLY ? " -> scrubbed. Legacy event docs deleted." : " (dry run, re-run with --apply to clean).")
);

import { after } from "next/server";

/**
 * Runs background work AFTER the HTTP response is sent, while keeping the
 * serverless function alive until it finishes (Next.js `after`).
 * Outside a request (scripts, tests) it simply runs the task.
 * Never throws.
 */
export function runAfterResponse(label, task) {
  const safe = async () => {
    try {
      await task();
    } catch (err) {
      console.warn(`[after:${label}]`, err?.message ?? err);
    }
  };

  try {
    after(safe);
  } catch {
    void safe();
  }
}

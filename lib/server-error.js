// Only emit static route labels and recognized codes. Never log a request body,
// raw URL, headers or Prisma error text (which may contain customer data).
export function reportServerError(route, error) {
  const code = typeof error?.code === "string" && /^(P\d{4}|ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED)$/.test(error.code)
    ? error.code : "UNEXPECTED";
  console.error(JSON.stringify({
    event: "server_error", timestamp: new Date().toISOString(), route, code,
  }));
}

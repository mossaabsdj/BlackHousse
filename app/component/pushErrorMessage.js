/** Translates a push error code (see PushError in lib/Firebase.js) with the i18n `t`. */
const FALLBACKS = {
  DENIED: "Notifications are blocked. Allow them in your browser settings.",
  DISMISSED: "Notification permission was not granted.",
  UNSUPPORTED: "Notifications are not supported on this browser.",
  NO_TOKEN: "Could not enable notifications on this device.",
  ORDER_NOT_FOUND: "Order not found for this phone number.",
  ORDER_PROOF_REQUIRED: "Order not found for this phone number.",
  UNAUTHORIZED: "Admin session required.",
  RATE_LIMITED: "Too many attempts, please wait a moment.",
  UNKNOWN: "Could not enable notifications.",
};

export function pushErrorMessage(t, code) {
  if (!code) return "";
  const key = FALLBACKS[code] ? code : "UNKNOWN";
  return t(`common.pushErrors.${key}`, null, FALLBACKS[key]);
}

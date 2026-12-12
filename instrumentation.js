import { reportServerError } from "./lib/server-error.js";

export function onRequestError(error, request, context) {
  reportServerError(context.routePath, error);
}

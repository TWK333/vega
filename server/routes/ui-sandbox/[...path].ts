import { defineEventHandler, getRequestURL, send, setHeader, setResponseStatus } from "h3";
import { app } from "../../core/application";

export default defineEventHandler(async (event) => {
  const { engine } = app();
  const pathname = getRequestURL(event).pathname;
  const response = await engine.uiSnapshots.handleServerRoute({
    method: event.method,
    pathname,
  });
  setResponseStatus(event, response.status);
  for (const [key, value] of Object.entries(response.headers)) {
    setHeader(event, key, value);
  }
  return send(event, response.body);
});

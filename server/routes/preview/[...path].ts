import { defineEventHandler, getCookie, getHeader, getRequestURL, send, setHeader, setResponseStatus } from "h3";
import { app } from "../../core/application";
import { COOKIE } from "../../core/http-auth";
import { handlePreviewRequest } from "../../core/previews";

export default defineEventHandler(async (event) => {
  const { store, auth, previewTokens } = app();
  const url = getRequestURL(event);
  const response = await handlePreviewRequest(
    { store, auth, previewTokens },
    {
      method: event.method,
      pathname: url.pathname,
      searchParams: url.searchParams,
      sessionCookie: getCookie(event, COOKIE),
      ifNoneMatch: getHeader(event, "if-none-match"),
    },
  );
  setResponseStatus(event, response.status);
  for (const [key, value] of Object.entries(response.headers)) {
    setHeader(event, key, value);
  }
  if (response.status === 200 && event.method === "GET" && response.body && response.body.byteLength > 0) {
    return response.body;
  }
  return send(event, response.body ?? Buffer.alloc(0));
});

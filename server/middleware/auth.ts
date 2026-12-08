import { defineEventHandler, getRequestURL, setHeader } from "h3";
import { gate, httpError, isHtmlPreviewFormPost } from "../core/http-auth";
import { sendHtmlPreviewFormError } from "../core/previews";
export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname;
  if (!path.startsWith("/api/")) return;
  setHeader(event, "Cache-Control", "no-store");
  try {
    await gate(event, path);
  } catch (error) {
    if (isHtmlPreviewFormPost(event, path)) {
      return sendHtmlPreviewFormError(event, error);
    }
    httpError(error);
  }
});

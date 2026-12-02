import {
  defineEventHandler,
  getQuery,
  setHeader,
  send,
  setResponseStatus,
} from "h3";
import { app } from "../../../../core/application";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function page(title: string, heading: string, body: string) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${escapeHtml(title)}</title><body style="font-family:system-ui,-apple-system,sans-serif;padding:48px;max-width:560px;line-height:1.6"><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(body)}</p></body></html>`;
}

export default defineEventHandler(async (event) => {
  setHeader(event, "Cache-Control", "no-store");
  setHeader(event, "Referrer-Policy", "no-referrer");
  setHeader(event, "Content-Type", "text/html; charset=utf-8");
  setHeader(
    event,
    "Content-Security-Policy",
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  );
  const q = getQuery(event);
  const state = typeof q.state === "string" ? q.state : "";
  const code = typeof q.code === "string" ? q.code : "";
  const oauthError = typeof q.error === "string" ? q.error : "";
  const oauthErrorDesc = typeof q.error_description === "string" ? q.error_description : "";

  if (oauthError) {
    if (state) app().engine.mcpOAuth.failCallback(state, oauthError, oauthErrorDesc);
    setResponseStatus(event, 400);
    return send(
      event,
      page("MCP 授权未完成", "授权已取消或被拒绝", oauthErrorDesc || oauthError || "请返回 Vega 重新发起授权。"),
    );
  }

  try {
    if (!state || !code) throw Error("缺少授权回调参数");
    await app().engine.mcpOAuth.completeCallback(state, code);
    return send(
      event,
      page("MCP 授权完成", "授权成功", "已保存 MCP 访问令牌。返回 Vega 即可使用，可以关闭此窗口。"),
    );
  } catch (error) {
    setResponseStatus(event, 400);
    const message = error instanceof Error ? error.message : "请返回 Vega 重新发起授权。";
    return send(event, page("MCP 授权失败", "授权未能完成", message));
  }
});

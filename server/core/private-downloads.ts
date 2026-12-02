import * as filesystem from "node:fs/promises";
import { dirname, isAbsolute, resolve } from "node:path";
import type { Obj } from "./util";

// Lists are browser-wide. Only verify the exact record requested, never guess which click created it.
export async function privateDownloadReceipt(result: Obj, id: unknown, directory: string, fs = filesystem): Promise<Obj> {
  const receipt = { ...result, directory };
  if (!result.downloads?.length) return { ...receipt, notice: "未检测到匹配的下载记录；大表格/大文件页面可能仍在服务端打包生成（常需 10–30 秒），请先 wait 数秒后再次调用 browser_debug(kind=\"downloads\") 复查，切勿重复点击导出或过早放弃。" };
  const item = id && result.downloads.find((row: Obj) => row.id === id);
  if (!item) return { ...receipt, notice: `${result.notice || ""} 按时间和文件名确认后，用 downloadId 核实文件是否仍在私有目录。` };
  if (item.state === "interrupted") {
    const bytesReceived = Number(item.bytesReceived) || 0;
    const totalBytes = Number.isFinite(Number(item.totalBytes)) ? Number(item.totalBytes) : -1;
    const canResume = Boolean(item.canResume);
    const resumeAttempts = Number(result.resumeAttempts) || 0;
    const errorCode = item.error || "UNKNOWN";
    const progress = totalBytes > 0 ? `${bytesReceived}/${totalBytes}` : `${bytesReceived}/unknown`;
    const rangeErr = typeof result.rangeFallbackError === "string" && result.rangeFallbackError ? result.rangeFallbackError : "";
    const authIssue = /UNAUTHORIZED|FORBIDDEN|AUTH|401|403/i.test(String(errorCode)) || /HTTP 40[13]/i.test(rangeErr);
    const actionHint = authIssue
      ? "疑似登录态或临时签名权限失效，请先确认来源页面登录状态或重新获取最新附件直链。"
      : canResume
        ? `可调用 browser_download(downloadId="${item.id}") 继续续传已有进度，无需从 0 重下。`
        : "当前下载不可直接续传，请回到来源页面重新获取最新直链并携带 tab 参数重试 browser_download。";
    return {
      ...receipt,
      error: errorCode,
      bytesReceived,
      totalBytes,
      canResume,
      resumeAttempts,
      notice: `下载中断（error=${errorCode}，进度 ${progress} 字节，canResume=${canResume}，已自动续传 ${resumeAttempts} 次${rangeErr ? `，Range 分片兜底失败：${rangeErr}` : ""}）。${actionHint}`,
    };
  }
  if (item.state !== "complete") return receipt;
  const path = item.path;
  if (typeof path !== "string" || !isAbsolute(path) || dirname(resolve(path)) !== directory || path !== resolve(path))
    return { ...receipt, saved: false, notice: "Chrome 报告下载完成，但路径不在当前下载目录（可能是历史记录）；未确认保存位置。" };
  try {
    if (!(await fs.lstat(directory)).isDirectory() || !(await fs.lstat(path)).isFile())
      return { ...receipt, saved: false, notice: "Chrome 报告下载完成，但私有下载目录中未找到对应的常规文件。" };
    return { ...receipt, saved: true, savedPath: path, notice: "已确认文件在服务端下载目录。" };
  } catch (error: any) {
    return { ...receipt, saved: false, notice: `Chrome 报告下载完成，但目前无法确认文件：${error.code || "文件不可访问"}。不要重复提交导出。` };
  }
}

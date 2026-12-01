# 大会话导出失败与 TAPD 大附件下载中断：前因后果与解决方案

本文档系统梳理以下两个线上/实战问题的**触发背景、代码级根因链路、后果分析与落地改造方案**：

1. **会话较大或运行时间较长时，点击「导出会话」失败**；
2. **TAPD 原型大图附件多次下载中断，导致任务仅读取到局部画面，其余被迫回退到需求正文与评审记录核对**。

---

## 一、问题一：大会话 / 长耗时会话无法导出

### 1.1 现象与前因（为什么会出现）

在早期会话规模较小（几十条消息、少量工具输出）的阶段，管理端/调试页的「导出会话」复用了会话详情接口 `GET /api/debug/sessions/:id`：不传分页参数即拉取全量 JSON，在浏览器里格式化后再生成 Blob 触发下载。

随着任务链路升级为多阶段协作（主控协调 + 多个独立 `code_agent` / `browser_agent` 阶段，单任务动辄产生数百上千条带大段工具返回的消息，且全量导出还会把所有子阶段的完整记录 `phaseTranscripts` 一并打包），原本的「单次无分页全量拉取 + 整包内存序列化」链路在高体积、长耗时场景下出现级联故障。

### 1.2 端到端故障链路（代码级根因）

```mermaid
flowchart LR
    A["前端点击导出<br/>EmployeeSessionView.vue"] -->|"httpApi GET<br/>硬超时 30s (App.vue:416)"| B["API 入口<br/>server/routes/api/[...path].ts"]
    B -->|"全量查主会话 + Promise.all 全量查所有子阶段<br/>+ Context.open().status() 再扫一遍"| C["Node 内存巨型对象"]
    C -->|"同步 JSON.stringify(body)<br/>+ 整包 gzip 缓冲 (compress.ts:20-22)"| D["反代 / 浏览器等待首字节"]
    D -->|"整包反序列化 response.json()<br/>+ JSON.stringify(obj, null, 2) 缩进膨胀"| E["Blob URL 1s 后 revoke<br/>(EmployeeSessionView.vue:231)"]
```

对应源码中的 5 个具体瓶颈：

1. **前端 30 秒硬超时直接中止请求**
   - `web/src/EmployeeSessionView.vue`（第 22、198–208 行）：`exportSession()` 直接调用 `props.api("/debug/sessions/" + encodeURIComponent(props.sessionId))`。
   - `web/src/App.vue`（第 413–438 行）：`httpApi()` 对所有 `GET` 请求硬编码了 `30000ms` 的 `AbortController` 超时，覆盖「后端查库 + 组装 + 压缩 + 传输 + `response.json()`」全过程。一旦超过 30 秒请求立即被中止，且 `catch` 统一吞掉原始异常，最终只提示「导出失败：网络暂时不可用，请稍后重试」。
2. **服务端一次性全量加载主会话与全部子阶段进内存**
   - `server/routes/api/[...path].ts`（第 57–113 行，`sessionRecord`）：
     - `chatHistory()` 在无 `limit`/`before`/`after` 参数时调用 `store.messages(key)`，把主会话所有行一次性读出、`JSON.parse` 并 `{ ...row }` 浅拷贝；
     - 第 95–97 行用 `Promise.all(childPhases.map(item => store.messages(item.id)))` 把全部隔离阶段（`code_agent` / `browser_agent`）的完整消息并发拉进 Node 堆内存，容易拉长查询时间、占满 MySQL 连接池（`server/core/mysql.ts` 默认 `connectionLimit: 10`）并推高 Node 内存峰值；
     - 第 111 行 `Context.open(store, key, ...).status()` 内部又会通过 `store.sharedMessages(key)` 再次读取/缓存并计算整套上下文预算。
3. **响应压缩中间件整包同步序列化 + 零首字节等待**
   - `server/plugins/compress.ts`（第 15–28 行）：`beforeResponse` 钩子对普通对象体同步执行 `const json = JSON.stringify(body)`，然后 `await compress(json, { level: 5 })` 整包压缩完毕后才写出首字节。
   - 后果：
     - 阻塞 Node 事件循环；
     - 超大会话直接撞上 V8 单字符串最大长度限制（约 512 MiB），抛出 `RangeError: Invalid string length`；
     - 压缩完成前无任何字节输出，若前端有 Nginx/网关反代，极易命中 `proxy_read_timeout` 返回 `504 Gateway Timeout`。
4. **浏览器端二次内存放大 + Blob 过早回收**
   - `web/src/EmployeeSessionView.vue`（第 207–231 行）：先 `await response.json()` 把全量 JSON 还原成 JS 对象树，再用 `JSON.stringify({ ... }, null, 2)` 按 2 空格缩进重新拼接巨型字符串（美化缩进会使文件体积再膨胀 30%–80% 以上），容易触发标签页卡死、OOM 或 `Invalid string length`。
   - 第 231 行 `setTimeout(() => { if (url) URL.revokeObjectURL(url); }, 1000)` 仅 1 秒就释放 Blob URL，超大文件在主线程刚卡顿后可能来不及完成下载移交。
5. **UI 状态与实时刷新竞态**
   - `exportSession()` 与 `refresh()` 共用 `busy.value`；当被导出的会话仍在执行、SSE 不断推送 `revision` 变化触发 `refresh()` 时，两者会互相抢占/提前清除 `busy` 状态。

### 1.3 解决方案

#### 核心方案：新增服务端流式导出接口 `GET /api/debug/sessions/:id/export`

将「API 拉全量 JSON → 浏览器二次序列化 → Blob 落盘」改为**服务端游标分批查询 + 流式 JSON 写出 + 浏览器原生文件下载**，并保持导出 JSON 的字段结构与现有完全兼容：

1. **新增导出路由（`server/routes/api/[...path].ts`）**
   - 鉴权复用现有 `debug` 路由的管理员校验与会话可见性校验。
   - 响应头设置：
     - `Content-Type: application/json; charset=utf-8`
     - `Content-Disposition: attachment; filename="vega-session-<safeId>.json"`
     - `Cache-Control: no-store`
     - `X-Accel-Buffering: no`（禁止反代整包缓冲）
   - 若请求头 `Accept-Encoding` 包含 `gzip`，使用 `zlib.createGzip({ level: 5 })` 做**管道流式压缩**并设置 `Content-Encoding: gzip`、`Vary: Accept-Encoding`（因为返回的是流而不是普通对象，`server/plugins/compress.ts` 不会再拦截做整包 `JSON.stringify`）。
2. **分批游标流式拼装 JSON（零整包字符串、恒定内存）**
   - 先立即写出头部字段（`exportedAt`、`session`、`folds`、`fire`、`running`、`canWrite` 等），确保毫秒级 TTFB，避免反代超时。
   - `messages` 使用游标分页查询（`SELECT seq, data FROM messages WHERE session=? AND seq>? ORDER BY seq LIMIT 200`）逐批流式写出：
     - 表中 `data` 本身就是每条消息的 JSON 文本，可直接流式拼接写出（仅在需要生成 `agentPhases` 索引时轻量解析或提取必要字段，无需在内存里同时持有全量消息数组）；
     - 同样以串行游标分页方式逐个写出 `phaseTranscripts` 中每个子阶段的消息数组，避免 `Promise.all` 打满数据库连接池和堆内存；
     - 每批 `await` 遵守 Node 流背压（`drain`），客户端下载慢也不会撑爆服务端内存。
   - 导出文件改为紧凑 JSON（或单条消息换行但无全局缩进），避免 2 空格缩进造成的无效体积翻倍。
   - 导出接口可选跳过全量重算的 `context`（或仅在消息数低于阈值时附加 / 使用轻量化统计），避免对同一会话二次全表扫描。
3. **前端切换为原生直下 + 状态隔离（`web/src/EmployeeSessionView.vue`）**
   - 拆出独立的 `exporting` 状态（与 `refresh()` 的 `busy` 解耦），避免运行中会话的 SSE 刷新影响导出按钮。
   - 导出按钮不再走 `httpApi()`，也不做 `response.json()` 和 `JSON.stringify(..., null, 2)`，直接触发对 `/api/debug/sessions/:id/export` 的原生浏览器下载（若需友好错误提示，可先 `fetch` 校验响应非 2xx 再交由浏览器流式保存，或使用无超时流式下载）。
   - 保留现有 `GET /api/debug/sessions/:id` 对分页视图的兼容，不破坏现有前端与单测。

---

## 二、问题二：TAPD 原型大图附件多次下载中断

### 2.1 现象与前因（为什么会出现）

在需求核对类任务中，产品经理常将整张高分辨率原型画板（常见数 MB 至 20+ MB 的长图/超宽图）作为附件挂在 TAPD 需求中。Agent 在核对需求时，会先打开 TAPD 附件链接或调用 `browser_download(url=...)` 下载原图，再用 `read(path=..., crop=...)` 分幅精读细节。

当原图附件下载在传输中途反复中断时：
- `browser_download` 每次报错退出后，重试都只能从第 0 字节重新发起全新下载，反复在相近进度断流；
- 最终 Agent 无法拿到完整原图文件，只能凭借浏览器里已加载出的部分预览画面、缩略图或截断画面（例如仅看到的「分组半选」「搜索空态」局部）进行有限核对，其余部分被迫退回需求正文与澄清评审文字。

### 2.2 端到端故障链路（代码级根因）

```mermaid
flowchart TD
    A["Agent 调用 browser_download(url)"] --> B["server/core/chrome.ts:216<br/>bridge.request('download') 超时 25s"]
    B --> C["vega-chrome/worker.js:1371<br/>chrome.downloads.download({ url })"]
    C --> D{"下载链路"}
    D -->|"本机 Chrome / 服务端直连"| E["Service Worker 脱离页面上下文<br/>无 Referer / 单流无 Range 分片<br/>TAPD/COS 临时签名链易超时断流"]
    D -->|"服务端无头 Chrome + NetworkRelay"| F["SOCKS5 -> SSE + 串行 POST<br/>network-relay.ts + relay.go + stream.go"]
    F --> G["每 256KiB (或退化 32KiB) 发 1 次 POST<br/>单帧无重试，任一抖动即 kill 整条 TCP"]
    E --> H["Chrome 标记 state='interrupted'<br/>(NETWORK_FAILED / CONTENT_LENGTH_MISMATCH)"]
    G --> H
    H --> I["worker.js 无 chrome.downloads.resume()<br/>重试只能从 0 字节重下 -> 反复中断"]
```

对应源码中的 4 个核心短板：

1. **下载工具没有断点续传（`chrome.downloads.resume`）能力**
   - `local/extension/vega-chrome/worker.js`（第 152–172、1371–1403 行）：`mapDownloadItem()` 已经返回了 `canResume`、`bytesReceived`、`totalBytes`、`error`，但 `op === 'download'` 只有 `chrome.downloads.download(options)`，**既没有在 `state === 'interrupted' && canResume` 时自动调用 `chrome.downloads.resume(downloadId)`，也没有给 `browser_download` 暴露续传参数**。
   - `server/core/chrome.ts`（第 216–244 行）和 `shared/browser-tools.json`（第 193–220 行）同理，只接受 `url` / `filename` / `waitMs`，无法复用已中断的 `downloadId` 继续下。
2. **服务端私有浏览器走客户端网络中继（`NetworkRelay`）时，长流极其脆弱**
   - 当任务在服务端私有 Chromium（`EmployeeBrowsers`）运行并经 `NetworkRelay` 借用本机客户端出网时：
     - `server/core/network-relay.ts`（第 93–95、420–494 行）与 `local/relay.go`（第 294–395 行）把 TCP 流量切成 `256 KiB` 帧（Base64 后约 `341 KiB` JSON），由客户端经 `local/stream.go`（第 472–496 行）**逐帧串行 HTTP POST** 到 `/api/local-agent/relay`；
     - `local/stream.go` 的 `post()` **没有任何重试逻辑**，且 `local/relay.go`（第 324、349 行）写超时与 credit 等待超时均为 `30s`；
     - 如果开流握手稍慢超过 `500ms`（`local/stream.go` 第 309 行 `RelayParams`），参数协商会超时退化为 `32 KiB / window=1`，一张 10 MB 大图需要 **320+ 次串行 HTTP POST**；
     - 只要中间任意一帧遇到反代 keep-alive 复用 EOF、502/503/504、短暂带宽波动，`pumpRelay` 立即退出并关闭 TCP，Chrome 立刻把下载判为 `interrupted`。
   - 另：`server/core/network-relay.ts`（第 89–91、372 行）一旦某域名在 2 秒直连探测内偶发超时，会被写入 `routes` 缓存 **10 分钟**强制走客户端中继，导致原本服务端可直连的 COS/CDN 附件域名也被拖慢并放大断流概率。
3. **扩展直调 `chrome.downloads.download` 缺失页面上下文且无 `Range` 分片兜底**
   - `worker.js`（第 1374 行）在扩展 Service Worker 中裸调 `chrome.downloads.download({ url })`，脱离了 TAPD 需求页面上下文（无来源 `Referer`）。
   - TAPD 附件链接常见 302 跳转至带短时效签名的对象存储（COS/CDN）URL；当单连接传输被服务端限速/断开、或 Chrome 遇到 `SERVER_CONTENT_LENGTH_MISMATCH` / 重定向签名失效而返回 `canResume: false` 时，单流下载几乎必然反复失败。
4. **单次等待上限与超大图片读取门槛**
   - `server/core/chrome-bridge.ts`（第 19 行）给 `download` 分配 `25s` 请求超时，`worker.js`（第 1379 行）限制 `waitMs <= 20000`，大文件未下完会返回 `timedOut: true` 要求轮询 `browser_debug(kind="downloads", downloadId=...)`。
   - 即使原图最终下完，`server/core/tools.ts`（第 1646、1668 行）对 `read` 读图限制为 `st.size <= 25 MiB` 且 `limitInputPixels: 128000000`；若整张原型拼接图超过 25 MiB 或 1.28 亿像素，会直接报错无法读入。

### 2.3 解决方案（分三层治理）

#### 第一层：下载工具层——自动断点续传 + Range 分片下载兜底（最高优先级）

1. **支持 `chrome.downloads.resume` 与自动续传重试**
   - 涉及文件：`local/extension/vega-chrome/worker.js`、`server/core/chrome.ts`、`shared/browser-tools.json`。
   - 能力设计：
     - 在 `worker.js` 的 `op === 'download'` 中，当 `waitDownloadDone` 返回 `state === 'interrupted'` 且 `canResume === true`，并且 `error` 属于可恢复网络错误（`NETWORK_FAILED`、`NETWORK_TIMEOUT`、`NETWORK_DISCONNECTED`、`NETWORK_SERVER_DOWN`、`SERVER_FAILED`）时，自动按退避间隔（如 `500ms → 1500ms → 3000ms`）调用 `chrome.downloads.resume(downloadId)` 重试（上限 3–5 次），并在返回结果中附带 `resumeAttempts`。
     - 给 `browser_download` 增加可选参数 `downloadId`（用于对已中断或暂停的下载显式续传，而不是重新发起新下载）和 `tab`（可选传入来源标签，便于附带/关联上下文或从来源页重取最新附件直链）。
2. **增加 HTTP `Range` 分片下载兜底（根治 `canResume=false` 与单流断流）**
   - 当 `chrome.downloads` 发生不可续传中断（`canResume === false`）或连续续传仍失败时，自动切换/提供分片下载路径：
     - 携带浏览器对应域名的有效 Cookie 与来源页 `Referer`，先 `HEAD`（或 `Range: bytes=0-0`）探测总长度及 `Accept-Ranges: bytes` 以及 302 后的最终地址；
     - 按 **`1~2 MiB` 分片**并发或顺序请求 `Range: bytes=start-end` 写入临时文件 `.part`；
     - 单片失败仅重拉该 1–2 MiB 分片（带指数退避）；若中途收到 403/410（签名 URL 过期），重新请求一次原始 TAPD 附件地址刷新 302 Location，继续从当前字节偏移拉取剩余分片；
     - 全部分片校验通过后原子重命名落盘到下载目录，并返回与 `browser_download` 一致的 `savedPath` 回执。
   - 收益：把「单条 TCP 必须连续不断扛完 15–25 MB」拆成「每片只需稳定拉 1–2 MB」，即使经过中继或弱网也能稳定跑通。

#### 第二层：中继传输层——加固 `NetworkRelay`（针对服务端私有浏览器借本机出网场景）

- 涉及文件：`local/stream.go`、`local/relay.go`、`server/core/network-relay.ts`、`server/routes/api/local-agent/relay.post.ts`。
- 改造要点：
  1. **放宽 `RelayParams` 握手等待时间**：将 `local/stream.go`（第 309 行）的 `500ms` 提高到 `3s`，避免高延迟链路下偶发退化到 `32 KiB / window=1`。
  2. **中继上行帧加序号与瞬时错误重试**：为 `POST /api/local-agent/relay` 的上行帧增加递增 `seq`，服务端对重复 `seq` 做幂等去重；客户端遇到瞬时网络错误（EOF / 连接重置 / HTTP 502、503、504）时短退避重发 1–2 次，不再因为单次 HTTP POST 抖动直接销毁整条 TCP 隧道。
  3. **检查反代与路由缓存配置**：
     - 确认反向代理对 `/api/local-agent/relay` 的 `client_max_body_size` ≥ `2M`、`proxy_read_timeout` ≥ `120s` 且关闭缓冲；
     - 排查 `NetworkRelay` 的 `DIRECT_FALLBACK_TIMEOUT_MS`（当前 `2000ms`）和 `ROUTE_TTL_MS`（当前 10 分钟）：对高延迟公网 CDN 域名，避免因一次 2 秒偶发超时就被锁进中继 10 分钟；可在客户端中继失败时及时清掉缓存路由并允许重新探测直连。

#### 第三层：诊断回执与超大原型图读取策略

1. **保留结构化失败诊断，防止静默降级**
   - `server/core/agent-phase.ts`（第 436–448 行）与 `server/core/private-downloads.ts` 在下载中断时，明确透出 `error`、`bytesReceived / totalBytes`、`canResume`、`resumeAttempts`，让 Agent 能区分「需要续传/分片」「需要重新从 TAPD 页面拿新链接」还是「权限/登录失效」，避免只看到残缺预览图就跳过整张原型。
2. **超大原图读图平滑降级（`server/core/tools.ts`）**
   - 对超过 `25 MiB` 或超过 `128M` 像素的超大原型长图，`read` 不直接报错拒绝：
     - 无 `crop` 参数时，先用流式/缩略解码返回清晰的整图总览和原始像素尺寸 `(width, height)`；
     - 配合现有 `read(path=..., crop={x, y, width, height})` 按区域分块精读，确保所有交互状态与标注细节都能完整核对。

---

## 三、实施优先级与验证清单

### 建议推进顺序

| 阶段 | 改造项 | 涉及核心文件 | 预期效果 |
| :--- | :--- | :--- | :--- |
| **P0** | 会话导出改为服务端游标流式接口 + 前端直下 | `server/routes/api/[...path].ts`、`web/src/EmployeeSessionView.vue` | 彻底消除 30s 超时、前后端 OOM 与反代 504，百 MB 级会话可稳定导出 |
| **P0** | `browser_download` 支持 `chrome.downloads.resume` 自动续传 + 显式 `downloadId` 续传 | `local/extension/vega-chrome/worker.js`、`server/core/chrome.ts`、`shared/browser-tools.json` | 可恢复网络中断不再从 0 重下，大幅提升大附件成功率 |
| **P1** | 增加 Cookie + Referer 的 HTTP `Range` 分片下载兜底（含 302 签名刷新） | `server/core/chrome.ts`（或独立下载模块）、`server/core/private-downloads.ts` | 解决 `canResume=false`、防盗链及长连接被 TAPD/COS 掐断问题 |
| **P1** | `NetworkRelay` 上行帧幂等重试 + `RelayParams` 超时放宽 | `local/stream.go`、`local/relay.go`、`server/core/network-relay.ts` | 消除服务端私有浏览器走本机中继下载大文件时的单帧抖动断流 |
| **P2** | `read` 工具对 >25 MiB 超大原型图支持总览缩略 + `crop` 分幅读取 | `server/core/tools.ts` | 超大拼接原型图下完后也能稳定完整核对 |

### 验收测试要点

1. **大会话导出测试**
   - 构造包含主会话 + 多个子阶段、总原始 JSON 体积 >50 MiB（或模拟慢查询耗时 >35s）的会话：
     - 导出请求不应在 30s 被中止，首字节时间 <1s；
     - 导出的 JSON 结构可被正常解析，且字段（`exportedAt`、`session`、`agentPhases`、`phaseTranscripts`、`messages`、`folds`、`fire`、`running`、`canWrite`）与旧格式保持一致；
     - 运行中会话在收到 SSE `revision` 刷新时，不影响正在进行的导出。
2. **TAPD 大附件下载测试**
   - 模拟本地 HTTP 服务在传输到 30% / 70% 时主动断开 TCP（分别覆盖支持 `Accept-Ranges` 且 `canResume=true`，以及 `canResume=false` / 302 临时签名过期的场景）：
     - 自动续传 / Range 分片兜底后能完整落盘且校验字节数与哈希完全一致；
     - 走 `NetworkRelay` 模拟单次 `/api/local-agent/relay` POST 返回 502 / EOF 时，经帧级重传后 TCP 不断、大文件下载完整完成。
   - 构造一张 >25 MiB 或超高分辨率的测试原型图，验证 `read` 返回尺寸总览后可用 `crop` 准确读取局部文字与状态。

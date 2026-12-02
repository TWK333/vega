<script setup vapor>
import { computed, ref } from "vue";
import PageHeader from "./PageHeader.vue";
import Icon from "./Icon.vue";

const clients = [
  { name: "Windows", arch: "x64", file: "vega-local-windows-amd64.exe", description: "系统托盘客户端，无控制台窗口", os: "windows", mode: "系统托盘" },
  { name: "Linux", arch: "x64", file: "vega-local-linux-amd64", description: "命令行客户端 · Intel / AMD", os: "linux", mode: "命令行" },
  { name: "Linux", arch: "ARM64", file: "vega-local-linux-arm64", description: "命令行客户端 · ARM 64 位", os: "linux", mode: "命令行" },
  { name: "macOS", arch: "Apple Silicon", file: "vega-local-darwin-arm64", description: "命令行客户端 · M 系列芯片", os: "macos", mode: "命令行" },
  { name: "macOS", arch: "Intel", file: "vega-local-darwin-amd64", description: "命令行客户端 · Intel 芯片", os: "macos", mode: "命令行" },
];

function detectRecommendedFile() {
  if (typeof navigator === "undefined") return clients[0].file;
  const ua = (navigator.userAgent || "").toLowerCase();
  const platform = (navigator.userAgentData?.platform || navigator.platform || "").toLowerCase();
  if (platform.includes("win") || ua.includes("windows")) return "vega-local-windows-amd64.exe";
  if (platform.includes("mac") || ua.includes("macintosh")) {
    return ua.includes("intel") ? "vega-local-darwin-amd64" : "vega-local-darwin-arm64";
  }
  if (platform.includes("linux") || ua.includes("linux")) {
    return /arm64|aarch64/.test(ua) ? "vega-local-linux-arm64" : "vega-local-linux-amd64";
  }
  return clients[0].file;
}

const recommendedFile = detectRecommendedFile();
const recommended = computed(() => clients.find((c) => c.file === recommendedFile) || clients[0]);
const copiedExt = ref(false);

async function copyExtensionsUrl() {
  try {
    await navigator.clipboard.writeText("chrome://extensions");
    copiedExt.value = true;
    setTimeout(() => { copiedExt.value = false; }, 1800);
  } catch {}
}
</script>

<template>
  <PageHeader title="资源" subtitle="牵牛星计划（Altair）本地客户端与 Chrome 扩展下载" />
  <div class="page-scroll resources-page">
    <div class="resources-container">
      <!-- 牵牛星计划 Hero -->
      <section class="altair-hero" aria-labelledby="altair-heading">
        <div class="hero-constellation" aria-hidden="true">
          <svg viewBox="0 0 320 180" fill="none">
            <defs>
              <linearGradient id="altair-bridge" x1="48" y1="128" x2="272" y2="52" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#9cc0ff" stop-opacity="0.2" />
                <stop offset="50%" stop-color="#ffffff" stop-opacity="0.9" />
                <stop offset="100%" stop-color="#ffd999" stop-opacity="0.95" />
              </linearGradient>
            </defs>
            <path d="M48 128 Q 160 44 272 52" stroke="url(#altair-bridge)" stroke-width="1.6" stroke-dasharray="4 4" />
            <circle cx="48" cy="128" r="14" fill="#7aa7ff" fill-opacity="0.16" />
            <circle cx="48" cy="128" r="4.5" fill="#d9e7ff" />
            <circle cx="272" cy="52" r="20" fill="#ffd999" fill-opacity="0.16" />
            <circle cx="272" cy="52" r="5.5" fill="#fff0cc" />
            <circle cx="118" cy="76" r="1.5" fill="#ffffff" fill-opacity="0.55" />
            <circle cx="204" cy="126" r="1.8" fill="#ffffff" fill-opacity="0.45" />
            <circle cx="240" cy="108" r="1.2" fill="#ffffff" fill-opacity="0.4" />
            <circle cx="88" cy="40" r="1.3" fill="#ffffff" fill-opacity="0.35" />
            <text x="48" y="156" text-anchor="middle" fill="#b7ccf8" font-size="11" font-weight="500">Vega · 织女星</text>
            <text x="272" y="84" text-anchor="middle" fill="#ffe7ba" font-size="11" font-weight="600">Altair · 牵牛星</text>
          </svg>
        </div>

        <div class="hero-content">
          <div class="hero-kicker">
            <span class="kicker-star" aria-hidden="true">✦</span>
            <span>Altair · 牵牛星计划</span>
            <span class="kicker-sep" aria-hidden="true">·</span>
            <span>织女星本地执行端</span>
          </div>
          <h1 id="altair-heading">牵牛星计划客户端</h1>
          <p class="hero-desc">
            配合「Vega · 织女星计划」打造。在需要执行任务的电脑上运行牵牛星客户端，即可安全连接该电脑的文件、终端与浏览器；手机和平板通过网页选择已授权的在线电脑，无需安装客户端。
          </p>

          <div class="hero-actions">
            <a
              class="hero-primary-btn"
              :href="'/api/clients/' + recommended.file + '.zip'"
              :download="recommended.file + '.zip'"
              :aria-label="'推荐下载 ' + recommended.name + ' ' + recommended.arch + ' 牵牛星客户端安装包'"
            >
              <Icon name="download" :size="16" />
              <span>下载推荐版本 · {{ recommended.name }} ({{ recommended.arch }})</span>
            </a>
            <a class="hero-ghost-btn" href="#all-platforms">查看全部平台</a>
          </div>

          <ul class="hero-highlights">
            <li><Icon name="check" :size="14" />本机文件、终端与桌面直连</li>
            <li><Icon name="check" :size="14" />云端与各客户端共享浏览器登录态</li>
            <li><Icon name="check" :size="14" />独立站点包 · 网页一键设备授权</li>
          </ul>
        </div>
      </section>

      <!-- 全平台下载 -->
      <section id="all-platforms" class="section-block" aria-labelledby="clients-heading">
        <div class="block-head">
          <div>
            <h2 id="clients-heading">全平台安装包</h2>
            <p class="hint">选择与目标电脑系统及处理器架构匹配的牵牛星计划客户端，下载 ZIP 后解压运行即可。</p>
          </div>
          <span class="pill">共 {{ clients.length }} 个平台包</span>
        </div>

        <div class="resource-grid">
          <article
            v-for="client in clients"
            :key="client.file"
            class="platform-card"
            :class="{ recommended: client.file === recommendedFile }"
          >
            <div class="card-top">
              <span class="os-badge" :class="'os-' + client.os" aria-hidden="true">
                <svg v-if="client.os === 'windows'" viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                  <path d="M3 5.5 10.8 4.4v7.1H3V5.5Zm8.9-1.2L21 3v8.5h-9.1V4.3ZM3 12.6h7.8v7.1L3 18.6v-6Zm8.9 0H21V21l-9.1-1.3v-7.1Z" />
                </svg>
                <svg v-else-if="client.os === 'macos'" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M12 4.5c1.1-1.3 2.7-1.6 3.5-1.5-.1 1.4-.9 2.7-2 3.3-1 .6-2.2.7-3.1.4.2-1 .8-1.7 1.6-2.2Z" />
                  <path d="M8.5 8.5c-2.2 0-4 2-4 5.2 0 3.7 2.5 7.3 4.5 7.3 1 0 1.6-.6 3-.6s1.9.6 3 .6c2 0 4.3-3.4 4.5-6.9-2.2-1-2.7-3.6-.8-5.1-.9-1.1-2.2-1.7-3.6-1.7-1.3 0-2.3.7-3.1.7-.9 0-2-.7-3.5-.7Z" />
                </svg>
                <Icon v-else name="code" :size="19" />
              </span>
              <div class="card-title-group">
                <div class="card-title-row">
                  <h3>{{ client.name }}</h3>
                  <span v-if="client.file === recommendedFile" class="badge info">适合本机</span>
                </div>
                <div class="card-tags">
                  <span class="pill">{{ client.arch }}</span>
                  <span class="mode-tag">{{ client.mode }}</span>
                </div>
              </div>
            </div>

            <p class="platform-desc">{{ client.description }}</p>

            <a
              class="client-download"
              :class="{ primary: client.file === recommendedFile }"
              :href="'/api/clients/' + client.file + '.zip'"
              :download="client.file + '.zip'"
              :aria-label="'下载 ' + client.name + ' ' + client.arch + ' 客户端安装包'"
            >
              <Icon name="download" :size="15" />
              <span>下载安装包（ZIP）</span>
            </a>
          </article>
        </div>
      </section>

      <!-- 使用指引 + Chrome 扩展 双栏卡片 -->
      <div class="lower-grid">
        <section class="card guide-card" aria-labelledby="client-start-heading">
          <div class="card-header">
            <span class="header-icon guide-icon" aria-hidden="true"><Icon name="zap" :size="18" /></span>
            <div>
              <h3 id="client-start-heading">开始使用</h3>
              <p class="hint">三步将你的电脑接入织女星工作台</p>
            </div>
          </div>

          <ol class="step-list">
            <li>
              <span class="step-num" aria-hidden="true">1</span>
              <div class="step-body">
                <strong>解压完整 ZIP 并运行可执行文件</strong>
                <p>
                  下载后会得到一个 ZIP：里面是牵牛星客户端和本站的 <code>instance.json</code>。解压到任意目录，再运行里面的可执行文件（不要单拿出来拷给别的电脑）。Windows 双击运行后在系统托盘查看状态；Linux / macOS 在终端为可执行文件执行 <code>chmod +x 文件名</code>，再用 <code>./文件名</code> 启动并保持进程运行。
                </p>
              </div>
            </li>
            <li>
              <span class="step-num" aria-hidden="true">2</span>
              <div class="step-body">
                <strong>在浏览器中确认设备授权</strong>
                <p>
                  第一次启动时客户端会打开本站授权页面。登录需要使用的账号并确认授权，客户端即直接连接本站；断线或重启后无需重新授权，凭据被撤销后需重新启动并授权。
                </p>
              </div>
            </li>
            <li>
              <span class="step-num" aria-hidden="true">3</span>
              <div class="step-body">
                <strong>回到织女星工作台提交任务</strong>
                <p>
                  回到工作台即可从电脑或手机提交任务。有客户端在线时，任务会按需使用客户端的文件、终端与浏览器；同一账号的云端与各客户端浏览器共享登录态，无需手动指定主控端。
                </p>
              </div>
            </li>
          </ol>

          <div class="notes-box">
            <div class="note-item">
              <Icon name="alert" :size="14" />
              <p>升级前先退出旧客户端，再启动新版本（也可以直接在托盘里等自动升级）。下载的是未签名的可执行文件，Windows / macOS 可能提示安全拦截，请仅在确认本站与文件可信后按系统提示批准运行。</p>
            </div>
            <div class="note-item">
              <Icon name="lock" :size="14" />
              <p>每个站点的安装包只能用在这个站点：客户端会拒绝连接其它服务端。多个站点需要各下载一份，数据目录互不影响。远程访问建议使用 HTTPS；HTTP 会明文传输登录信息、设备凭据和命令。</p>
            </div>
          </div>
        </section>

        <section class="card ext-card" aria-labelledby="chrome-extension-heading">
          <div class="card-header">
            <span class="header-icon ext-icon" aria-hidden="true"><Icon name="globe" :size="18" /></span>
            <div>
              <h3 id="chrome-extension-heading">Chrome 扩展</h3>
              <p class="hint">复用本机浏览器登录态与标签页</p>
            </div>
          </div>

          <p class="ext-intro">
            在需要操作 Chrome 的电脑上安装，配合牵牛星客户端复用浏览器的登录态与标签页。容器内置浏览器已自动加载扩展，无需重复安装。
          </p>

          <div class="ext-download-box">
            <a class="client-download primary" href="/clients/vega-chrome.zip" download="vega-chrome.zip" aria-label="下载 Chrome 扩展 ZIP">
              <Icon name="download" :size="15" />
              <span>下载 Chrome 扩展（ZIP）</span>
            </a>
            <button type="button" class="sm ghost copy-url-btn" @click="copyExtensionsUrl">
              <Icon :name="copiedExt ? 'check' : 'copy'" :size="13" />
              <span>{{ copiedExt ? "已复制扩展页地址" : "复制 chrome://extensions" }}</span>
            </button>
          </div>

          <ol class="step-list compact">
            <li>
              <span class="step-num" aria-hidden="true">1</span>
              <div class="step-body"><p>下载并解压 ZIP，保留解压后的文件夹。</p></div>
            </li>
            <li>
              <span class="step-num" aria-hidden="true">2</span>
              <div class="step-body"><p>打开 <code>chrome://extensions</code>，开启“开发者模式”，点击“加载已解压的扩展程序”，选择包含 <code>manifest.json</code> 的文件夹。</p></div>
            </li>
            <li>
              <span class="step-num" aria-hidden="true">3</span>
              <div class="step-body"><p>保持本地客户端运行，扩展会自动连接。更新扩展文件后，在扩展管理页点击“重新加载”。</p></div>
            </li>
          </ol>

          <p class="callout info ext-security">
            <Icon name="lock" :size="14" />
            <span>扩展可读取网页并执行浏览器操作，请仅安装来自可信站点的扩展包。</span>
          </p>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.resources-page { padding: 24px 24px 48px; }
.resources-container {
  display: grid;
  gap: 24px;
  max-width: 1120px;
  margin: 0 auto;
}

/* 牵牛星计划 Hero */
.altair-hero {
  position: relative;
  overflow: hidden;
  padding: 28px 32px;
  border-radius: 16px;
  color: #edf2ff;
  background: radial-gradient(120% 110% at 0% 0%, #2c5ed8 0%, #1a306b 55%, #111a37 100%);
  box-shadow: 0 10px 28px rgb(20 38 92 / 18%);
}
.altair-hero::after {
  content: "";
  position: absolute;
  inset: -60px -80px auto auto;
  width: 340px;
  height: 340px;
  border-radius: 50%;
  background: radial-gradient(circle, rgb(255 224 166 / 16%), transparent 70%);
  pointer-events: none;
}
.hero-constellation {
  position: absolute;
  top: 12px;
  right: 18px;
  width: 310px;
  opacity: .92;
  pointer-events: none;
}
.hero-content {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 14px;
  max-width: 660px;
}
.hero-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  padding: 4px 11px;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 999px;
  background: rgb(255 255 255 / 10%);
  color: #e6eeff;
  font-size: 12px;
  font-weight: 500;
  backdrop-filter: blur(4px);
}
.kicker-star { color: #ffe199; }
.kicker-sep { opacity: .45; }
.altair-hero h1 {
  font-size: 26px;
  line-height: 1.25;
  color: #fff;
  letter-spacing: -0.02em;
}
.hero-desc {
  color: #cad8f8;
  font-size: 13.5px;
  line-height: 1.7;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 2px;
}
.hero-primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 18px;
  border-radius: 10px;
  background: #fff;
  color: #193b94;
  font-size: 13.5px;
  font-weight: 600;
  text-decoration: none;
  box-shadow: 0 4px 14px rgb(9 18 48 / 26%);
  transition: transform .12s, box-shadow .12s, background .12s;
}
.hero-primary-btn:hover {
  background: #f4f7ff;
  text-decoration: none;
  transform: translateY(-1px);
  box-shadow: 0 6px 18px rgb(9 18 48 / 32%);
}
.hero-ghost-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid rgb(255 255 255 / 24%);
  border-radius: 10px;
  color: #e9f0ff;
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  transition: background .12s, border-color .12s;
}
.hero-ghost-btn:hover {
  background: rgb(255 255 255 / 12%);
  border-color: rgb(255 255 255 / 38%);
  text-decoration: none;
}
.hero-highlights {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin: 2px 0 0;
  padding: 0;
  list-style: none;
  color: #bcd0f7;
  font-size: 12px;
}
.hero-highlights li {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.hero-highlights .icon-svg { color: #7ee2b8; }

/* 区块标题 */
.section-block { display: grid; gap: 14px; }
.block-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.block-head h2 { font-size: 16px; margin-bottom: 2px; }

/* 平台卡片网格 */
.resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 290px), 1fr));
  gap: 14px;
}
.platform-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: 14px;
  background: var(--surface);
  transition: border-color .14s, box-shadow .14s, transform .14s;
}
.platform-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--sh-sm);
  transform: translateY(-1px);
}
.platform-card.recommended {
  border-color: #bfd3fb;
  background: linear-gradient(180deg, #f8faff 0%, #ffffff 48%);
  box-shadow: 0 2px 10px rgb(40 96 225 / 8%);
}
.card-top {
  display: flex;
  align-items: center;
  gap: 12px;
}
.os-badge {
  display: grid;
  place-items: center;
  flex: none;
  width: 42px;
  height: 42px;
  border-radius: 11px;
}
.os-windows { background: #e8f1ff; color: #2463eb; }
.os-macos { background: #f1f3f7; color: #1f2430; }
.os-linux { background: #fff3dc; color: #b86200; }
.card-title-group { display: grid; gap: 5px; min-width: 0; flex: 1; }
.card-title-row { display: flex; align-items: center; gap: 8px; }
.card-title-row h3 { font-size: 15px; margin: 0; }
.card-tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mode-tag { color: var(--muted); font-size: 11.5px; }
.platform-desc {
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.55;
  flex: 1;
}
.client-download {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid var(--border-strong);
  border-radius: 9px;
  background: var(--surface-2);
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  text-decoration: none;
  transition: background .12s, border-color .12s, color .12s;
}
.client-download:hover {
  background: var(--surface-3);
  border-color: var(--accent);
  color: var(--accent-text);
  text-decoration: none;
}
.client-download.primary {
  border-color: var(--accent);
  background: var(--accent);
  color: #fff;
}
.client-download.primary:hover {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
  color: #fff;
}

/* 下方双栏：开始使用 + Chrome 扩展 */
.lower-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}
.guide-card, .ext-card {
  display: grid;
  gap: 16px;
  margin: 0;
  padding: 20px;
  border-radius: 14px;
}
.card-header {
  display: flex;
  align-items: center;
  gap: 12px;
}
.card-header h3 { font-size: 15px; margin-bottom: 1px; }
.header-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 38px;
  height: 38px;
  border-radius: 10px;
}
.guide-icon { background: var(--accent-soft); color: var(--accent); }
.ext-icon { background: var(--ok-soft); color: var(--ok); }

/* 步骤列表 */
.step-list {
  display: grid;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.step-list.compact { gap: 10px; }
.step-list li {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin: 0;
  line-height: 1.65;
}
.step-num {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  margin-top: 1px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 12px;
  font-weight: 700;
}
.step-body { display: grid; gap: 3px; min-width: 0; flex: 1; }
.step-body strong { font-size: 13.5px; color: var(--text); }
.step-body p { color: var(--text-2); font-size: 12.5px; line-height: 1.7; }
code {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface-2);
  color: var(--accent-text);
  font-size: 12px;
  overflow-wrap: anywhere;
}

/* 提示框 */
.notes-box {
  display: grid;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--bg);
}
.note-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
}
.note-item .icon-svg { flex: none; margin-top: 3px; color: var(--warn); }
.note-item:last-child .icon-svg { color: var(--muted); }

/* Chrome 扩展卡片 */
.ext-intro {
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.65;
}
.ext-download-box {
  display: grid;
  gap: 8px;
}
.copy-url-btn { justify-content: center; width: 100%; color: var(--text-2); }
.ext-security { margin: 0; }

/* 响应式 */
@media (max-width: 960px) {
  .hero-constellation { display: none; }
  .lower-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 767px) {
  .resources-page { padding: 12px 12px 32px; }
  .altair-hero { padding: 20px 18px; }
  .altair-hero h1 { font-size: 21px; }
  .guide-card, .ext-card { padding: 16px; }
}
</style>

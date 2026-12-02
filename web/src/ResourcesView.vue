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
  <PageHeader title="资源" subtitle="牵牛星计划 · 客户端与 Chrome 扩展" />
  <div class="page-scroll resources-page">
    <div class="resources-container">
      <!-- 牵牛星计划 Hero -->
      <section class="altair-hero" aria-labelledby="altair-heading">
        <div class="hero-ambient" aria-hidden="true"></div>

        <div class="hero-content">
          <div class="hero-kicker">
            <span class="kicker-star" aria-hidden="true">✦</span>
            <span>VEGA</span>
            <span class="kicker-line" aria-hidden="true"></span>
            <span>ALTAIR</span>
          </div>

          <h1 id="altair-heading">牵牛星计划</h1>

          <blockquote class="hero-poem">
            <p class="poem-lines">迢迢牵牛星，皎皎河汉女。</p>
            <footer class="poem-source">——《古诗十九首》</footer>
          </blockquote>

          <p class="hero-tagline">织女居云端，牵牛守本机，隔汉相通。</p>

          <div class="hero-actions">
            <a
              class="hero-primary-btn"
              :href="'/api/clients/' + recommended.file + '.zip'"
              :download="recommended.file + '.zip'"
              :aria-label="'推荐下载 ' + recommended.name + ' ' + recommended.arch + ' 牵牛星客户端安装包'"
            >
              <Icon name="download" :size="15" />
              <span>下载牵牛星 · {{ recommended.name }} ({{ recommended.arch }})</span>
            </a>
            <a class="hero-ghost-btn" href="#all-platforms">全部平台</a>
          </div>
        </div>

        <div class="hero-constellation" aria-hidden="true">
          <svg viewBox="0 0 480 260" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <!-- 银汉柔光 -->
              <linearGradient id="milky-band" x1="88" y1="254" x2="396" y2="8" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#8bb4f8" stop-opacity="0" />
                <stop offset="28%" stop-color="#b8d0ff" stop-opacity="0.18" />
                <stop offset="54%" stop-color="#e5ecff" stop-opacity="0.25" />
                <stop offset="80%" stop-color="#f2ddb4" stop-opacity="0.16" />
                <stop offset="100%" stop-color="#f2ddb4" stop-opacity="0" />
              </linearGradient>

              <!-- 双星渡汉弧光 -->
              <linearGradient id="star-bridge" x1="124" y1="96" x2="354" y2="158" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#9dc4ff" stop-opacity="0.96" />
                <stop offset="48%" stop-color="#ffffff" stop-opacity="0.96" />
                <stop offset="100%" stop-color="#f6d28b" stop-opacity="0.98" />
              </linearGradient>
              <linearGradient id="star-bridge-soft" x1="124" y1="96" x2="354" y2="158" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#9dc4ff" stop-opacity="0.16" />
                <stop offset="50%" stop-color="#e6eeff" stop-opacity="0.46" />
                <stop offset="100%" stop-color="#f6d28b" stop-opacity="0.2" />
              </linearGradient>

              <!-- 织女月白光晕 -->
              <radialGradient id="vega-halo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#eef5ff" stop-opacity="0.96" />
                <stop offset="28%" stop-color="#9cc4ff" stop-opacity="0.48" />
                <stop offset="65%" stop-color="#6fa3f7" stop-opacity="0.13" />
                <stop offset="100%" stop-color="#6fa3f7" stop-opacity="0" />
              </radialGradient>

              <!-- 牵牛鎏金光晕 -->
              <radialGradient id="altair-halo" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#fff9eb" stop-opacity="0.98" />
                <stop offset="28%" stop-color="#f6d186" stop-opacity="0.5" />
                <stop offset="65%" stop-color="#e6b05c" stop-opacity="0.15" />
                <stop offset="100%" stop-color="#e6b05c" stop-opacity="0" />
              </radialGradient>

              <filter id="milky-blur" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="15" />
              </filter>
            </defs>

            <!-- 浑天星轨底纹 -->
            <circle cx="240" cy="130" r="112" stroke="#c8dcff" stroke-opacity="0.09" stroke-width="0.75" stroke-dasharray="2 6" />
            <circle cx="240" cy="130" r="72" stroke="#e4d6b8" stroke-opacity="0.08" stroke-width="0.7" />
            <path d="M24 206 Q 238 118 456 46" stroke="#c8dcff" stroke-opacity="0.06" stroke-width="0.75" />

            <!-- 银汉（银河斜贯两星之间） -->
            <g filter="url(#milky-blur)">
              <path d="M106 256 C 192 190, 266 116, 372 4" stroke="url(#milky-band)" stroke-width="64" stroke-linecap="round" />
            </g>
            <g fill="#e6efff">
              <circle cx="164" cy="216" r="0.9" fill-opacity="0.48" />
              <circle cx="188" cy="192" r="1.2" fill-opacity="0.54" />
              <circle cx="206" cy="172" r="0.8" fill-opacity="0.4" />
              <circle cx="220" cy="148" r="1.1" fill-opacity="0.5" />
              <circle cx="234" cy="136" r="0.7" fill-opacity="0.38" />
              <circle cx="252" cy="120" r="1.3" fill-opacity="0.56" />
              <circle cx="268" cy="98" r="0.9" fill-opacity="0.44" />
              <circle cx="288" cy="82" r="1.1" fill-opacity="0.48" />
              <circle cx="310" cy="58" r="0.8" fill-opacity="0.42" />
              <circle cx="336" cy="34" r="1.2" fill-opacity="0.46" />
              <circle cx="176" cy="176" r="0.7" fill-opacity="0.34" />
              <circle cx="246" cy="156" r="0.8" fill-opacity="0.36" />
              <circle cx="276" cy="118" r="0.7" fill-opacity="0.36" />
              <circle cx="298" cy="64" r="0.7" fill-opacity="0.34" />
              <circle cx="48" cy="48" r="1.1" fill-opacity="0.38" />
              <circle cx="24" cy="124" r="0.9" fill-opacity="0.32" />
              <circle cx="62" cy="198" r="0.9" fill-opacity="0.3" />
              <circle cx="426" cy="88" r="1.1" fill-opacity="0.38" />
              <circle cx="436" cy="218" r="0.9" fill-opacity="0.32" />
            </g>
            <text x="252" y="142" text-anchor="middle" fill="#dbe6ff" fill-opacity="0.28" font-size="11.5" letter-spacing="5" class="svg-serif">银 汉</text>

            <!-- 鹊桥星轨 -->
            <path d="M124 96 C 202 54, 286 88, 354 158" stroke="url(#star-bridge)" stroke-width="5.5" stroke-opacity="0.15" stroke-linecap="round" />
            <path d="M124 96 C 202 54, 286 88, 354 158" stroke="url(#star-bridge)" stroke-width="1.3" stroke-opacity="0.88" stroke-linecap="round" />
            <path d="M124 96 C 192 148, 276 180, 354 158" stroke="url(#star-bridge-soft)" stroke-width="0.95" stroke-dasharray="2.5 5" stroke-linecap="round" />
            <g class="bridge-motes">
              <circle cx="178" cy="79" r="1.5" fill="#d9e8ff" fill-opacity="0.88" />
              <circle cx="232" cy="80" r="2" fill="#ffffff" fill-opacity="0.94" />
              <circle cx="284" cy="100" r="1.6" fill="#ffebc2" fill-opacity="0.9" />
              <circle cx="324" cy="129" r="1.4" fill="#f7d58f" fill-opacity="0.85" />
            </g>

            <!-- 天琴座 · 织女伴星 -->
            <g stroke="#9dc4ff" stroke-opacity="0.36" stroke-width="0.85">
              <line x1="124" y1="96" x2="96" y2="73" />
              <line x1="124" y1="96" x2="110" y2="117" />
              <line x1="110" y1="117" x2="79" y2="134" />
              <line x1="79" y1="134" x2="100" y2="149" />
              <line x1="100" y1="149" x2="129" y2="130" />
              <line x1="129" y1="130" x2="110" y2="117" />
            </g>
            <g fill="#cfe2ff">
              <circle cx="96" cy="73" r="1.6" fill-opacity="0.74" />
              <circle cx="110" cy="117" r="1.7" fill-opacity="0.78" />
              <circle cx="79" cy="134" r="1.9" fill-opacity="0.8" />
              <circle cx="100" cy="149" r="1.8" fill-opacity="0.78" />
              <circle cx="129" cy="130" r="1.5" fill-opacity="0.7" />
            </g>

            <!-- 织女星 · Vega -->
            <g class="star-vega">
              <circle cx="124" cy="96" r="38" fill="url(#vega-halo)" />
              <path d="M124 77 L125.8 94.2 L143 96 L125.8 97.8 L124 115 L122.2 97.8 L105 96 L122.2 94.2 Z" fill="#eef5ff" fill-opacity="0.92" />
              <circle cx="124" cy="96" r="3.6" fill="#ffffff" />
            </g>
            <text x="124" y="42" text-anchor="middle" fill="#f0f6ff" font-size="16" letter-spacing="4" class="svg-serif">织女</text>
            <text x="124" y="59" text-anchor="middle" fill="#aec9f7" font-size="10.5" letter-spacing="1.5" class="svg-caption">VEGA · 云端</text>

            <!-- 天鹰座 · 河鼓三星（扁担星） -->
            <g stroke="#f5cf86" stroke-opacity="0.48" stroke-width="0.9">
              <line x1="322" y1="141" x2="354" y2="158" />
              <line x1="354" y1="158" x2="383" y2="178" />
              <line x1="354" y1="158" x2="408" y2="135" stroke-opacity="0.22" />
              <line x1="322" y1="141" x2="296" y2="184" stroke-opacity="0.2" />
            </g>
            <g fill="#fce2ad">
              <circle cx="322" cy="141" r="2.3" fill-opacity="0.88" />
              <circle cx="383" cy="178" r="2" fill-opacity="0.84" />
              <circle cx="408" cy="135" r="1.4" fill-opacity="0.48" />
              <circle cx="296" cy="184" r="1.4" fill-opacity="0.44" />
            </g>

            <!-- 牵牛星 · Altair -->
            <g class="star-altair">
              <circle cx="354" cy="158" r="42" fill="url(#altair-halo)" />
              <path d="M354 137 L356 156 L375 158 L356 160 L354 179 L352 160 L333 158 L352 156 Z" fill="#fff4d8" fill-opacity="0.95" />
              <circle cx="354" cy="158" r="4" fill="#fffdf7" />
            </g>
            <text x="354" y="216" text-anchor="middle" fill="#fff0d2" font-size="16" letter-spacing="4" class="svg-serif">牵牛</text>
            <text x="354" y="233" text-anchor="middle" fill="#e9cc92" font-size="10.5" letter-spacing="1.5" class="svg-caption">ALTAIR · 本机</text>
          </svg>
        </div>
      </section>

      <!-- 全平台下载 -->
      <section id="all-platforms" class="section-block" aria-labelledby="clients-heading">
        <div class="block-head">
          <div>
            <h2 id="clients-heading">全平台安装包</h2>
            <p class="hint">按目标电脑的系统与架构下载 ZIP，解压即可运行。</p>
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
  --hero-serif: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "KaiTi", "FangSong", Georgia, serif;
  position: relative;
  overflow: hidden;
  display: grid;
  grid-template-columns: minmax(0, 0.92fr) minmax(340px, 1.08fr);
  align-items: center;
  gap: 20px;
  padding: 36px 40px;
  border: 1px solid rgb(214 228 255 / 12%);
  border-radius: 18px;
  color: #edf2ff;
  background:
    radial-gradient(58% 85% at 62% 28%, rgb(138 180 255 / 15%), transparent 68%),
    radial-gradient(54% 78% at 90% 82%, rgb(245 206 132 / 15%), transparent 68%),
    linear-gradient(128deg, #0b1121 0%, #111c36 52%, #18233e 100%);
  box-shadow: 0 14px 36px rgb(12 22 48 / 22%), inset 0 1px 0 rgb(255 255 255 / 8%);
}
.hero-ambient {
  position: absolute;
  inset: 0;
  background-image:
    radial-gradient(1px 1px at 14% 22%, rgb(255 255 255 / 45%), transparent),
    radial-gradient(1px 1px at 28% 78%, rgb(202 222 255 / 35%), transparent),
    radial-gradient(1.2px 1.2px at 42% 18%, rgb(255 236 196 / 42%), transparent),
    radial-gradient(1px 1px at 36% 48%, rgb(214 230 255 / 36%), transparent),
    radial-gradient(1.1px 1.1px at 49% 34%, rgb(255 255 255 / 40%), transparent),
    radial-gradient(1px 1px at 8% 64%, rgb(255 255 255 / 30%), transparent),
    radial-gradient(1px 1px at 47% 82%, rgb(210 226 255 / 34%), transparent),
    radial-gradient(1px 1px at 54% 62%, rgb(255 234 190 / 30%), transparent);
  pointer-events: none;
}
.hero-content {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 16px;
  max-width: 520px;
}
.hero-kicker {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  width: fit-content;
  color: rgb(214 226 250 / 78%);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.22em;
}
.kicker-star {
  color: #f4d28c;
  font-size: 12px;
  letter-spacing: 0;
}
.kicker-line {
  width: 24px;
  height: 1px;
  background: linear-gradient(90deg, rgb(157 196 255 / 55%), rgb(246 210 139 / 65%));
}
.altair-hero h1 {
  font-family: var(--hero-serif);
  font-size: 32px;
  font-weight: 400;
  line-height: 1.25;
  color: #f8faff;
  letter-spacing: 0.14em;
}
.hero-poem {
  position: relative;
  margin: 2px 0 0;
  padding: 2px 0 2px 16px;
  display: grid;
  gap: 6px;
}
.hero-poem::before {
  content: "";
  position: absolute;
  top: 4px;
  bottom: 4px;
  left: 0;
  width: 1.5px;
  border-radius: 2px;
  background: linear-gradient(180deg, rgb(157 196 255 / 72%), rgb(246 210 139 / 82%));
}
.poem-lines {
  font-family: var(--hero-serif);
  font-size: 19px;
  line-height: 1.55;
  letter-spacing: 0.14em;
  color: #f7e8ca;
}
.poem-source {
  font-family: var(--hero-serif);
  font-size: 12px;
  letter-spacing: 0.12em;
  color: rgb(194 210 242 / 64%);
}
.hero-tagline {
  color: rgb(206 219 245 / 80%);
  font-size: 13px;
  line-height: 1.7;
  letter-spacing: 0.08em;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 6px;
}
.hero-primary-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 0 18px;
  border-radius: 10px;
  background: linear-gradient(135deg, #fffcf6 0%, #f4e6ca 100%);
  color: #142240;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  text-decoration: none;
  box-shadow: 0 6px 18px rgb(6 12 30 / 34%);
  transition: box-shadow .15s, filter .15s;
}
.hero-primary-btn:hover {
  filter: brightness(1.03);
  text-decoration: none;
  box-shadow: 0 8px 22px rgb(6 12 30 / 42%);
}
.hero-ghost-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 0 15px;
  border: 1px solid rgb(224 235 255 / 22%);
  border-radius: 10px;
  background: rgb(255 255 255 / 4%);
  color: #dce7ff;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.04em;
  text-decoration: none;
  transition: background .15s, border-color .15s;
}
.hero-ghost-btn:hover {
  background: rgb(255 255 255 / 11%);
  border-color: rgb(224 235 255 / 40%);
  text-decoration: none;
}

/* 织女牵牛双星图 */
.hero-constellation {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 520px;
  justify-self: end;
  pointer-events: none;
}
.hero-constellation svg {
  display: block;
  width: 100%;
  height: auto;
}
.svg-serif {
  font-family: var(--hero-serif);
  font-weight: 400;
}
.svg-caption {
  font-family: var(--font);
  font-weight: 500;
}
.star-vega,
.star-altair {
  animation: star-breathe 5.5s ease-in-out infinite;
}
.star-altair {
  animation-delay: -2.7s;
}
.bridge-motes {
  animation: mote-shimmer 4.8s ease-in-out infinite;
}
@keyframes star-breathe {
  0%, 100% { opacity: 0.92; }
  50% { opacity: 1; }
}
@keyframes mote-shimmer {
  0%, 100% { opacity: 0.72; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .star-vega, .star-altair, .bridge-motes { animation: none; }
}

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
  transition: border-color .14s, box-shadow .14s;
}
.platform-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--sh-sm);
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
  border-color: var(--primary-border, var(--accent));
  background: var(--primary-bg, var(--accent));
  color: #fff;
  box-shadow: var(--primary-shadow, none);
}
.client-download.primary:hover {
  background: var(--primary-hover-bg, var(--accent-hover));
  border-color: var(--primary-border, var(--accent-hover));
  box-shadow: var(--primary-hover-shadow, none);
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
  .altair-hero {
    grid-template-columns: minmax(0, 1fr);
    padding: 28px 26px;
    gap: 18px;
  }
  .hero-constellation {
    justify-self: center;
    max-width: 400px;
  }
  .lower-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 767px) {
  .resources-page { padding: 12px 12px 32px; }
  .altair-hero { padding: 22px 18px; }
  .altair-hero h1 { font-size: 25px; }
  .poem-lines { font-size: 16px; }
  .guide-card, .ext-card { padding: 16px; }
}
</style>

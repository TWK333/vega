<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import Icon from "./Icon.vue";
import { formatBytes } from "./workspace-files.js";

const props = defineProps({ api: Function });
const input = ref("/");
const filter = ref("");
const result = ref(null);
const busy = ref(false);
const error = ref("");
const copiedPath = ref("");
let copyTimer;

const KIND_META = {
  dir: { label: "目录", icon: "folder", tone: "dir" },
  file: { label: "文件", icon: "file", tone: "file" },
  link: { label: "链接", icon: "external", tone: "link" },
  special: { label: "特殊", icon: "layers", tone: "special" },
};

async function load(path) {
  const target = String(path || "/").trim() || "/";
  if (busy.value) return;
  busy.value = true;
  input.value = target;
  error.value = "";
  try {
    result.value = await props.api(`/container-directory?path=${encodeURIComponent(target)}`);
    input.value = result.value?.path || target;
    filter.value = "";
  } catch (e) {
    error.value = e.message || "无法读取该目录";
  } finally {
    busy.value = false;
  }
}

function parentPath() {
  const cur = (result.value?.path || input.value || "/").replace(/\/+$/, "");
  return cur.replace(/\/[^/]*$/, "") || "/";
}

const currentPath = computed(() => result.value?.path || input.value || "/");

const breadcrumbs = computed(() => {
  const parts = currentPath.value.split("/").filter(Boolean);
  const list = [{ label: "/", path: "/" }];
  let acc = "";
  for (const part of parts) {
    acc += "/" + part;
    list.push({ label: part, path: acc });
  }
  return list;
});

const allItems = computed(() => result.value?.items || []);

const filteredItems = computed(() => {
  const q = filter.value.trim().toLowerCase();
  if (!q) return allItems.value;
  return allItems.value.filter((item) => item.name.toLowerCase().includes(q));
});

const counts = computed(() => {
  let dirs = 0;
  let files = 0;
  for (const item of allItems.value) {
    if (item.kind === "dir") dirs++;
    else files++;
  }
  return { total: allItems.value.length, dirs, files };
});

function formatMode(mode) {
  const s = String(mode || "");
  return s.length < 4 ? s.padStart(4, "0") : s;
}

function kindInfo(kind) {
  return KIND_META[kind] || KIND_META.special;
}

async function copyPath(path) {
  try {
    await navigator.clipboard.writeText(path);
    copiedPath.value = path;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { copiedPath.value = ""; }, 1500);
  } catch {}
}

onMounted(() => load("/"));
onBeforeUnmount(() => clearTimeout(copyTimer));
</script>

<template>
  <section class="container-dir" aria-label="容器目录检查">
    <div class="cd-inner">
      <!-- 顶部上下文与快捷跳转 -->
      <header class="cd-toolbar">
        <div class="cd-meta-row">
          <div class="cd-meta-left">
            <span v-if="result?.instance" class="cd-pill instance" :title="'当前容器实例：' + result.instance">
              <Icon name="server" :size="13" />
              <code>{{ result.instance }}</code>
            </span>
            <span class="cd-pill readonly">
              <Icon name="lock" :size="12" />
              <span>仅检查元数据，不读取文件内容</span>
            </span>
          </div>
          <div v-if="result" class="cd-shortcuts">
            <button
              type="button"
              class="cd-chip"
              :class="{ active: currentPath === '/' }"
              :disabled="busy"
              @click="load('/')"
            >
              <Icon name="home" :size="13" />
              <span>根目录</span>
            </button>
            <button
              v-if="result.archiveRoot"
              type="button"
              class="cd-chip"
              :class="{ active: currentPath === result.archiveRoot || currentPath.startsWith(result.archiveRoot + '/') }"
              :disabled="busy"
              :title="result.archiveRoot"
              @click="load(result.archiveRoot)"
            >
              <Icon name="archive" :size="13" />
              <span>归档目录</span>
              <code class="hide-mobile">{{ result.archiveRoot }}</code>
            </button>
          </div>
        </div>

        <!-- 路径输入与操作栏 -->
        <form class="cd-nav-bar" @submit.prevent="load(input)">
          <button
            type="button"
            class="sm"
            :disabled="busy || currentPath === '/'"
            title="返回上一级目录"
            @click="load(parentPath())"
          >
            <Icon name="arrow-up" :size="14" />
            <span class="hide-mobile">上一级</span>
          </button>
          <button
            type="button"
            class="icon sm"
            :disabled="busy"
            title="刷新当前目录"
            aria-label="刷新"
            @click="load(currentPath)"
          >
            <Icon name="refresh" :size="14" />
          </button>
          <div class="cd-path-input">
            <Icon name="folder" :size="14" class="cd-path-icon" />
            <input
              v-model="input"
              aria-label="容器内绝对路径"
              placeholder="输入或粘贴容器内绝对路径，例如 /data/files"
              spellcheck="false"
            />
          </div>
          <button type="submit" class="primary sm" :disabled="busy">
            {{ busy ? "读取中…" : "前往" }}
          </button>
        </form>

        <!-- 面包屑 + 当前目录筛选 -->
        <div v-if="result" class="cd-sub-bar">
          <nav class="cd-crumbs" aria-label="当前路径">
            <template v-for="(crumb, idx) in breadcrumbs" :key="crumb.path">
              <Icon v-if="idx > 0" name="right" :size="12" class="cd-sep" />
              <button
                type="button"
                class="cd-crumb"
                :class="{ current: idx === breadcrumbs.length - 1 }"
                :disabled="busy || idx === breadcrumbs.length - 1"
                @click="load(crumb.path)"
              >
                {{ crumb.label }}
              </button>
            </template>
            <button
              type="button"
              class="cd-copy-inline"
              :title="copiedPath === currentPath ? '已复制路径' : '复制当前路径'"
              @click="copyPath(currentPath)"
            >
              <Icon :name="copiedPath === currentPath ? 'check' : 'copy'" :size="12" />
            </button>
          </nav>

          <label v-if="allItems.length > 0" class="cd-filter">
            <Icon name="search" :size="13" />
            <input v-model="filter" placeholder="筛选当前目录…" aria-label="筛选当前目录文件名" />
          </label>
        </div>
      </header>

      <!-- 错误与截断提示 -->
      <div v-if="error" class="cd-alert error" role="alert">
        <Icon name="alert" :size="15" />
        <span class="cd-alert-text">{{ error }}</span>
        <button type="button" class="sm" :disabled="busy" @click="load(input || currentPath)">重试</button>
      </div>
      <div v-if="result?.truncated" class="cd-alert warn" role="status">
        <Icon name="alert" :size="15" />
        <span>仅显示前 500 项，可在上方地址栏输入完整路径直接定位。</span>
      </div>

      <!-- 目录列表卡片 -->
      <div class="cd-card">
        <div v-if="result" class="cd-card-head">
          <span class="cd-summary">
            <template v-if="filter.trim()">
              筛选显示 <strong>{{ filteredItems.length }}</strong> / {{ counts.total }} 项
            </template>
            <template v-else>
              共 <strong>{{ counts.total }}</strong> 项
              <span v-if="counts.dirs || counts.files" class="cd-summary-sub">
                （{{ counts.dirs }} 个目录，{{ counts.files }} 个文件）
              </span>
            </template>
          </span>
          <span v-if="busy" class="cd-loading"><span class="spinner"></span>正在读取…</span>
        </div>

        <div v-if="busy && !result" class="cd-empty">
          <span class="spinner"></span>
          <span>正在加载容器目录…</span>
        </div>

        <div v-else-if="result && filteredItems.length" class="cd-table-wrap">
          <table class="cd-table">
            <thead>
              <tr>
                <th class="col-name">名称</th>
                <th class="col-kind">类型</th>
                <th class="col-size">大小</th>
                <th class="col-owner">属主 (UID:GID)</th>
                <th class="col-mode">权限</th>
                <th class="col-act" aria-label="操作"></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="item in filteredItems"
                :key="item.path"
                :class="['cd-row', { clickable: item.accessible }]"
              >
                <td class="col-name">
                  <button
                    v-if="item.accessible"
                    type="button"
                    class="cd-name-btn"
                    :disabled="busy"
                    @click="load(item.path)"
                  >
                    <span class="cd-icon-badge dir"><Icon name="folder" :size="15" /></span>
                    <span class="cd-name-text">{{ item.name }}</span>
                  </button>
                  <div v-else class="cd-name-static">
                    <span :class="['cd-icon-badge', kindInfo(item.kind).tone]">
                      <Icon :name="kindInfo(item.kind).icon" :size="15" />
                    </span>
                    <span class="cd-name-text">{{ item.name }}</span>
                    <span v-if="item.kind === 'dir'" class="cd-locked" title="受保护目录，不可进入">
                      <Icon name="lock" :size="11" />
                    </span>
                  </div>
                </td>
                <td class="col-kind">
                  <span :class="['cd-kind-tag', kindInfo(item.kind).tone]">{{ kindInfo(item.kind).label }}</span>
                </td>
                <td class="col-size">
                  <span class="cd-mono">{{ item.kind === "file" ? formatBytes(item.size) : "—" }}</span>
                </td>
                <td class="col-owner">
                  <code class="cd-code">{{ item.uid }}:{{ item.gid }}</code>
                </td>
                <td class="col-mode">
                  <code class="cd-code mode">{{ formatMode(item.mode) }}</code>
                </td>
                <td class="col-act">
                  <button
                    type="button"
                    class="cd-row-copy"
                    :title="copiedPath === item.path ? '已复制路径' : '复制绝对路径'"
                    @click="copyPath(item.path)"
                  >
                    <Icon :name="copiedPath === item.path ? 'check' : 'copy'" :size="13" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else-if="result" class="cd-empty">
          <Icon :name="filter.trim() ? 'search' : 'folder'" :size="24" />
          <span>{{ filter.trim() ? `没有匹配「${filter.trim()}」的项目` : "当前目录为空" }}</span>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.container-dir {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 24px 28px;
  background: var(--bg);
}

.cd-inner {
  max-width: 1120px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cd-toolbar {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-xs);
}

.cd-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.cd-meta-left,
.cd-shortcuts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.cd-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 12px;
  line-height: 1.4;
}

.cd-pill.instance {
  background: var(--accent-softer);
  color: var(--accent-text);
  border: 1px solid var(--accent-soft);
}

.cd-pill.instance code {
  font-family: var(--mono);
  font-size: 11.5px;
  background: transparent;
  padding: 0;
  color: inherit;
}

.cd-pill.readonly {
  background: var(--surface-2);
  color: var(--muted);
  border: 1px solid var(--border);
}

.cd-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border-radius: var(--r-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}

.cd-chip:hover:not(:disabled) {
  background: var(--surface-2);
  border-color: var(--border-strong);
  color: var(--text);
}

.cd-chip.active {
  background: var(--accent-soft);
  border-color: var(--accent-ring);
  color: var(--accent-text);
}

.cd-chip code {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--muted);
  background: transparent;
  padding: 0;
}

.cd-chip.active code {
  color: var(--accent-text);
}

.cd-nav-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cd-path-input {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
}

.cd-path-icon {
  position: absolute;
  left: 10px;
  color: var(--muted);
  pointer-events: none;
}

.cd-path-input input {
  width: 100%;
  height: 32px;
  padding: 0 10px 0 32px;
  font-family: var(--mono);
  font-size: 12.5px;
  border: 1px solid var(--border-strong);
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--text);
  transition: border-color 0.15s, background 0.15s, box-shadow 0.15s;
}

.cd-path-input input:focus {
  outline: none;
  background: var(--surface);
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-ring);
}

.cd-sub-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

.cd-crumbs {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  min-width: 0;
}

.cd-sep {
  color: var(--faint);
  flex: none;
}

.cd-crumb {
  height: 24px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--text-2);
  font-family: var(--mono);
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.cd-crumb:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--accent);
}

.cd-crumb.current {
  color: var(--text);
  font-weight: 600;
  cursor: default;
}

.cd-copy-inline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-left: 4px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
}

.cd-copy-inline:hover {
  background: var(--surface-2);
  color: var(--text);
}

.cd-filter {
  position: relative;
  display: flex;
  align-items: center;
  width: 220px;
  max-width: 100%;
}

.cd-filter .icon-svg {
  position: absolute;
  left: 9px;
  color: var(--muted);
  pointer-events: none;
}

.cd-filter input {
  width: 100%;
  height: 28px;
  padding: 0 10px 0 28px;
  font-size: 12px;
  border: 1px solid var(--border);
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text);
}

.cd-filter input:focus {
  outline: none;
  background: var(--surface);
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-ring);
}

.cd-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: var(--r-md);
  font-size: 12.5px;
}

.cd-alert-text {
  flex: 1;
  min-width: 0;
}

.cd-alert.error {
  background: var(--danger-soft);
  border: 1px solid var(--danger-border);
  color: var(--danger);
}

.cd-alert.warn {
  background: var(--warn-soft);
  border: 1px solid var(--warn-border);
  color: var(--warn);
}

.cd-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  box-shadow: var(--sh-xs);
  overflow: hidden;
}

.cd-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  font-size: 12px;
  color: var(--text-2);
}

.cd-summary strong {
  color: var(--text);
  font-weight: 600;
}

.cd-summary-sub {
  color: var(--muted);
}

.cd-loading {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font-size: 12px;
}

.cd-table-wrap {
  overflow-x: auto;
}

.cd-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.cd-table thead th {
  padding: 9px 14px;
  text-align: left;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--muted);
  background: var(--surface-2);
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}

.cd-table tbody td {
  padding: 8px 14px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

.cd-table tbody tr:last-child td {
  border-bottom: 0;
}

.cd-row {
  transition: background 0.12s;
}

.cd-row:hover {
  background: var(--surface-2);
}

.col-name {
  min-width: 240px;
}

.col-kind {
  width: 84px;
  white-space: nowrap;
}

.col-size {
  width: 110px;
  text-align: right;
  white-space: nowrap;
}

.cd-table thead th.col-size {
  text-align: right;
}

.col-owner {
  width: 130px;
  white-space: nowrap;
}

.col-mode {
  width: 88px;
  white-space: nowrap;
}

.col-act {
  width: 44px;
  text-align: right;
}

.cd-name-btn,
.cd-name-static {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  max-width: 100%;
  min-width: 0;
}

.cd-name-btn {
  padding: 2px 4px 2px 0;
  border: 0;
  background: transparent;
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
}

.cd-name-btn:hover:not(:disabled) .cd-name-text {
  color: var(--accent);
  text-decoration: underline;
}

.cd-name-text {
  overflow-wrap: anywhere;
  font-family: var(--mono);
  font-size: 12.5px;
}

.cd-icon-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  flex: none;
  border-radius: var(--r-sm);
}

.cd-icon-badge.dir {
  background: var(--accent-soft);
  color: var(--accent);
}

.cd-icon-badge.file {
  background: var(--surface-2);
  color: var(--text-2);
}

.cd-icon-badge.link {
  background: var(--warn-soft);
  color: var(--warn);
}

.cd-icon-badge.special {
  background: var(--surface-3);
  color: var(--muted);
}

.cd-locked {
  display: inline-flex;
  align-items: center;
  color: var(--faint);
}

.cd-kind-tag {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
}

.cd-kind-tag.dir {
  background: var(--accent-softer);
  color: var(--accent-text);
}

.cd-kind-tag.file {
  background: var(--surface-2);
  color: var(--text-2);
}

.cd-kind-tag.link {
  background: var(--warn-soft);
  color: var(--warn);
}

.cd-kind-tag.special {
  background: var(--surface-3);
  color: var(--muted);
}

.cd-mono {
  font-family: var(--mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}

.cd-code {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text-2);
  font-family: var(--mono);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.cd-code.mode {
  color: var(--muted);
}

.cd-row-copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--muted);
  opacity: 0;
  cursor: pointer;
  transition: opacity 0.12s, background 0.12s, color 0.12s;
}

.cd-row:hover .cd-row-copy,
.cd-row-copy:focus-visible {
  opacity: 1;
}

.cd-row-copy:hover {
  background: var(--surface-3);
  color: var(--text);
}

.cd-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 48px 16px;
  color: var(--muted);
  font-size: 13px;
}

@media (max-width: 767px) {
  .container-dir {
    padding: 12px;
  }
  .cd-toolbar {
    padding: 12px;
  }
  .cd-filter {
    width: 100%;
  }
  .cd-row-copy {
    opacity: 1;
  }
}
</style>

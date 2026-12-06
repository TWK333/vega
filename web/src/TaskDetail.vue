<script setup vapor>
import { computed, defineVaporAsyncComponent, onBeforeUnmount, ref, watch } from "vue";
import Icon from "./Icon.vue";
import MessageText from "./MessageText.vue";
import StepOutput from "./StepOutput.vue";
import FileCard from "./FileCard.vue";
import PreviewCard from "./PreviewCard.vue";
import TaskAssistCard from "./TaskAssistCard.vue";
import TaskChainTree from "./TaskChainTree.vue";
import { safeExternalUrl } from "../../shared/task-assist";
import { formatBeijing } from "../../shared/time";
import { taskLabel, taskTone, isEnded, planProgress } from "./task-status";
import { canPreviewHtml, exportTitleOf } from "./export-meta.js";
import { previewHtml } from "./html-preview.js";
import { filesArchiveBase } from "./markdown.js";
const BrowserView = defineVaporAsyncComponent(() => import("./BrowserView.vue"));
const props = defineProps({ task: Object, chainTasks: { type: Array, default: () => [] }, act: Function, readonly: Boolean, back: Boolean, saveMemory: Function, employeeId: String, groupId: String, api: Function, csrf: String, clients: Array, handoff: Function, canOpenBrowser: Boolean, initialView: { type: String, default: "detail" } });
const emit = defineEmits(["inspect", "back", "select-task", "quote-task", "open-browser", "open-settings"]);
const busy = ref(false), exportOpen = ref(false), exporting = ref(false), exportError = ref(""), exportWrap = ref(null), settleSelected = ref([]), settling = ref(false), settledIds = ref([]), settleFeedback = ref(""), settleFeedbackError = ref(false), clientId = ref("");
let settleNoticeTimer = 0;
const canShowBrowser = computed(() => !!props.canOpenBrowser && !!props.api && !!props.employeeId);
const activeView = ref(props.initialView === "browser" && canShowBrowser.value ? "browser" : "detail");
const browserTarget = ref(null), assistDismissed = ref(false);
let browserTargetSeq = 0;
const suggestions = computed(() => props.task.memorySuggestions || []);
watch(() => props.task.id, () => {
  exportOpen.value = false;
  exportError.value = "";
  clientId.value = "";
  settledIds.value = [];
  settleFeedback.value = "";
  settleFeedbackError.value = false;
  activeView.value = props.initialView === "browser" && canShowBrowser.value ? "browser" : "detail";
  browserTarget.value = null;
  assistDismissed.value = false;
});
watch(canShowBrowser, (ok) => { if (!ok && activeView.value === "browser") activeView.value = "detail"; });
const hasAssistBrowser = computed(() => props.task.status === "waiting" && !!props.task.waitingAssist?.browser);
const defaultOpenUrl = computed(() => safeExternalUrl(props.task.waitingAssist?.browser?.url) || "");
const effectiveBrowserTarget = computed(() => {
  if (browserTarget.value) return browserTarget.value;
  if (!assistDismissed.value && hasAssistBrowser.value) {
    const browser = props.task.waitingAssist.browser;
    return {
      taskId: props.task.id,
      taskTitle: props.task.title || props.task.text,
      tabTag: browser.tabTag || "",
      url: browser.url || "",
      title: browser.title || "",
      kind: props.task.waitingAssist?.kind || "browser_action",
    };
  }
  return null;
});
function taskBrowserApi(path, method = "GET", data) {
  const base = props.groupId
    ? `/groups/${encodeURIComponent(props.groupId)}/tasks/${encodeURIComponent(props.employeeId)}/${encodeURIComponent(props.task.id)}/chrome`
    : `/employees/${encodeURIComponent(props.employeeId)}/tasks/${encodeURIComponent(props.task.id)}/chrome`;
  return props.api(path.replace(/^\/chrome/, base), method, data);
}
function openTaskBrowser(payload) {
  if (!canShowBrowser.value) {
    emit("open-browser", payload);
    return;
  }
  assistDismissed.value = false;
  if (payload) {
    browserTarget.value = { ...payload, seq: ++browserTargetSeq };
  }
  activeView.value = "browser";
}
function openEmployeeAllTabs() {
  const browser = props.task.waitingAssist?.browser;
  emit("open-browser", {
    employeeId: props.employeeId,
    taskId: props.task.id,
    taskTitle: props.task.title || props.task.text,
    tabTag: browser?.tabTag || "",
    url: browser?.url || "",
    title: browser?.title || "",
    kind: props.task.waitingAssist?.kind || "browser_action",
  });
}
async function completeTaskAssist({ reply }) {
  if (props.readonly || !reply) return;
  await submitAnswer(reply);
  browserTarget.value = null;
  assistDismissed.value = true;
  activeView.value = "detail";
}
watch(suggestions, (rows) => {
  const done = new Set(settledIds.value);
  settleSelected.value = rows.filter((item) => !done.has(item.id)).map((item) => item.id);
}, { immediate: true });
function toggleSettle(id) {
  settleSelected.value = settleSelected.value.includes(id) ? settleSelected.value.filter((x) => x !== id) : [...settleSelected.value, id];
}
async function settleMemories() {
  if (!props.saveMemory || settling.value || !settleSelected.value.length) return;
  const targets = suggestions.value.filter((row) => settleSelected.value.includes(row.id));
  if (!targets.length) return;
  settling.value = true;
  settleFeedback.value = "";
  settleFeedbackError.value = false;
  clearTimeout(settleNoticeTimer);
  try {
    let settled = [];
    if (targets.length > 1 && props.api && props.employeeId && !props.groupId) {
      const rest = targets.slice(0, -1);
      const last = targets[targets.length - 1];
      const basePath = `/employees/${encodeURIComponent(props.employeeId)}`;
      const headResults = await Promise.allSettled(
        rest.map((item) =>
          props.api(basePath, "POST", {
            action: "memory_propose",
            source: "ui",
            id: item.id,
            claim: item.claim,
            memoryKind: item.kind,
          }).then(() => item.id),
        ),
      );
      const tailResult = await Promise.allSettled([
        Promise.resolve(props.saveMemory({
          id: last.id,
          claim: last.claim,
          memoryKind: last.kind,
          source: "ui",
        })).then((ok) => {
          if (ok === false) throw Error("写入失败");
          return last.id;
        }),
      ]);
      settled = [...headResults, ...tailResult];
    } else {
      settled = await Promise.allSettled(
        targets.map((item) =>
          Promise.resolve(props.saveMemory({
            id: item.id,
            claim: item.claim,
            memoryKind: item.kind,
            source: "ui",
          })).then((ok) => {
            if (ok === false) throw Error("写入失败");
            return item.id;
          }),
        ),
      );
    }
    const okIds = settled.filter((r) => r.status === "fulfilled").map((r) => r.value);
    const failCount = settled.length - okIds.length;
    if (okIds.length) {
      const done = new Set([...settledIds.value, ...okIds]);
      settledIds.value = [...done];
      settleSelected.value = settleSelected.value.filter((id) => !done.has(id));
    }
    if (failCount === 0) {
      settleFeedbackError.value = false;
      settleFeedback.value = `已成功写入 ${okIds.length} 条记忆`;
    } else if (okIds.length > 0) {
      settleFeedbackError.value = true;
      settleFeedback.value = `已写入 ${okIds.length} 条记忆，${failCount} 条写入失败，可重试`;
    } else {
      settleFeedbackError.value = true;
      settleFeedback.value = "记忆写入失败，请重试";
    }
    settleNoticeTimer = setTimeout(() => { settleFeedback.value = ""; }, 4500);
  } finally { settling.value = false; }
}
function onExportOutside(event) {
  if (exportOpen.value && exportWrap.value && !exportWrap.value.contains(event.target)) {
    exportOpen.value = false;
  }
}
function onExportEscape(event) {
  if (event.key === "Escape" && exportOpen.value) {
    event.preventDefault();
    exportOpen.value = false;
  }
}
function detachExportListeners() {
  document.removeEventListener("pointerdown", onExportOutside, true);
  window.removeEventListener("keydown", onExportEscape, true);
}
watch(exportOpen, (open) => {
  if (open) {
    document.addEventListener("pointerdown", onExportOutside, true);
    window.addEventListener("keydown", onExportEscape, true);
  } else {
    detachExportListeners();
  }
});
onBeforeUnmount(() => {
  clearTimeout(settleNoticeTimer);
  detachExportListeners();
});
const ended = computed(() => isEnded(props.task.status));
const resumable = computed(() => ["failed", "stopped"].includes(props.task.status));
const progress = computed(() => planProgress(props.task.plan));
const mergedStepOutputs = computed(() => {
  const groups = new Map();
  for (const output of props.task.stepOutputs || []) {
    const key = JSON.stringify([props.task.id, output.step, output.label]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(output);
  }
  return [...groups].map(([key, parts]) => {
    if (parts.length === 1) return { key, output: parts[0] };
    const text = [...new Set(parts.map((part) => part.text).filter((text) => text?.trim()))].join("\n\n---\n\n");
    const seen = new Set();
    const files = parts.flatMap((part) => part.files || []).filter((file) => {
      const id = file.url || file.blobId;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    const preview = [...parts].reverse().find((part) => part.preview)?.preview;
    return { key, output: { ...parts[0], text, files, ...(preview ? { preview } : {}) } };
  });
});
const stepIcon = { completed: "check", in_progress: "play", blocked: "alert" };
const exportMarkdown = computed(() => String(props.task.result || props.task.completion || props.task.summary || "").trim());
const archiveBase = computed(() => filesArchiveBase(props.employeeId, props.task?.id));
const canExport = computed(() => !!exportMarkdown.value);
const canPreview = computed(() => canPreviewHtml(exportMarkdown.value));
async function runExport(format) {
  if (exporting.value) return;
  exporting.value = true;
  exportError.value = "";
  try {
    const { exportResult } = await import("./export-result.js");
    await exportResult(format, { title: exportTitleOf(props.task.title || props.task.text), request: props.task.text, markdown: exportMarkdown.value, archiveBase: archiveBase.value });
    exportOpen.value = false;
  } catch (error) {
    exportError.value = error?.message || String(error);
  } finally {
    exporting.value = false;
  }
}
async function runPreview() {
  if (exporting.value || !canPreview.value) return;
  exporting.value = true;
  exportError.value = "";
  try {
    await previewHtml({
      title: exportTitleOf(props.task.title || props.task.text),
      request: props.task.text,
      markdown: exportMarkdown.value,
      archiveBase: archiveBase.value,
      employeeId: props.employeeId,
      taskId: props.task?.id,
      groupId: props.groupId || props.task?.group?.groupId,
      csrf: props.csrf || undefined,
    });
    exportOpen.value = false;
  } catch (error) {
    exportError.value = error?.message || String(error);
  } finally {
    exporting.value = false;
  }
}
async function moveToClient() {
  if (busy.value || !clientId.value || !props.handoff) return;
  busy.value = true;
  try { await props.handoff(clientId.value); }
  finally { busy.value = false; }
}
async function submitAnswer(text) {
  if (busy.value) return;
  busy.value = true;
  try { await props.act("answer", text); }
  finally { busy.value = false; }
}
async function run(action) {
  if (busy.value) return;
  busy.value = true;
  try { await props.act(action); }
  finally { busy.value = false; }
}
async function renameChainTitle(nextTitle) {
  if (busy.value || props.readonly || !props.act || !nextTitle) return;
  busy.value = true;
  try { await props.act("rename_chain", nextTitle); }
  finally { busy.value = false; }
}
</script>
<template>
  <article class="task-detail" :class="{ 'browser-mode': activeView === 'browser' && canShowBrowser }" :data-task-id="task.id" tabindex="-1" :aria-busy="busy">
    <div v-if="back || canShowBrowser" class="task-view-bar">
      <button v-if="back" type="button" class="ghost sm detail-back" @click="emit('back')"><Icon name="back" :size="16" />全部任务</button>
      <div v-if="canShowBrowser" class="segmented task-view-tabs" role="tablist" aria-label="任务页面">
        <button type="button" role="tab" :class="{ selected: activeView === 'detail' }" :aria-selected="activeView === 'detail'" @click="activeView = 'detail'"><Icon name="tasks" :size="14" />详情</button>
        <button type="button" role="tab" :class="{ selected: activeView === 'browser' }" :aria-selected="activeView === 'browser'" @click="activeView = 'browser'"><Icon name="globe" :size="14" />浏览器<span v-if="hasAssistBrowser" class="tab-dot" aria-hidden="true"></span></button>
      </div>
    </div>
    <div v-if="activeView === 'browser' && canShowBrowser" class="task-browser-pane">
      <BrowserView
        :key="(groupId || '') + ':' + employeeId + ':' + task.id"
        :api="taskBrowserApi"
        :employee-id="employeeId"
        :task-id="task.id"
        :csrf="csrf"
        :compact="true"
        :target-tab="effectiveBrowserTarget"
        :default-open-url="defaultOpenUrl"
        :on-return-task="() => { activeView = 'detail'; }"
        :on-complete-assist="!readonly ? completeTaskAssist : undefined"
        :on-dismiss-target="() => { browserTarget = null; assistDismissed = true; }"
        :on-open-all-tabs="openEmployeeAllTabs"
      />
    </div>
    <template v-else>
    <header class="detail-head">
      <div class="detail-badges">
        <span :class="['badge', taskTone(task.status)]"><span :class="['dot', taskTone(task.status), { pulse: task.status === 'running' }]" aria-hidden="true"></span>{{ taskLabel(task.status) }}</span>
        <span v-if="task.execution" class="badge"><Icon :name="task.execution.localAgent || task.execution.localBrowser ? 'laptop' : 'server'" :size="12" />文件系统 {{ task.execution?.localAgent ? (task.execution.clientName || '已绑定设备') : (clients?.length ? '云端（可本机协同）' : '云端') }} · 浏览器 {{ task.execution?.localBrowser ? (task.execution.browserClientName || task.execution.clientName || '已绑定设备') : '云端' }}</span>
        <time class="detail-time">{{ formatBeijing(task.createdAt) }}</time>
      </div>
      <h2 v-if="task.title" class="detail-title">{{ task.title }}</h2>
      <h2 v-else class="sr-only">任务详情</h2>
      <MessageText :text="task.text" />
      <p v-if="task.status === 'recovering' && task.recovery?.waitClient" class="detail-note" role="status"><Icon name="laptop" :size="14" />等待本机客户端上线后自动继续执行{{ task.recovery?.reason ? '（' + task.recovery.reason + '）' : '' }}</p>
      <p v-else-if="task.status === 'queued' && task.queueReason" class="detail-note" role="status"><Icon name="clock" :size="14" />{{ task.queueReason }}</p>
      <p v-if="task.handoffState?.note || task.handoffState?.error" class="detail-note" role="status"><Icon :name="task.handoffState?.error ? 'alert' : 'server'" :size="14" />{{ task.handoffState?.error || task.handoffState.note }}</p>
      <div v-if="!readonly && handoff && !task.execution?.localAgent && !['running', 'done', 'sealed'].includes(task.status) && clients?.length" class="handoff">
        <label>交到本机 <select v-model="clientId" aria-label="选择执行客户端"><option value="">选择在线客户端</option><option v-for="client in clients" :key="client.id" :value="client.id">{{ (client.name || '客户端') + ' · ' + String(client.id).slice(0, 8) }}</option></select></label>
        <button type="button" class="sm" :disabled="busy || !clientId" @click="moveToClient">交接</button>
        <span class="detail-note">已开始的任务会复制云端工作区；同名冲突保留两份。已停止的任务需手动继续。</span>
      </div>
    </header>
    <TaskChainTree v-if="chainTasks.length > 1" :tasks="chainTasks" :current-id="task.id" :can-rename="!readonly && !!act" @select="emit('select-task', $event)" @rename="renameChainTitle" />

    <section v-if="task.status === 'approval'" class="attention-block">
      <h3><Icon name="alert" :size="16" />需要你确认</h3>
      <MessageText :text="task.approval" />
      <div v-if="!readonly" class="actions"><button type="button" class="primary" :disabled="busy" @click="run('approve')"><Icon name="check" :size="16" />{{ task.partialDelivery ? '接受部分交付' : '批准执行' }}</button><button type="button" :disabled="busy" @click="run('reject')">{{ task.partialDelivery ? '继续原任务' : '驳回' }}</button></div>
    </section>
    <TaskAssistCard
      v-if="task.status === 'waiting'"
      :task="task"
      :archive-base="archiveBase"
      :readonly="readonly"
      :busy="busy"
      :can-open-browser="canOpenBrowser"
      @submit="submitAnswer"
      @open-browser="openTaskBrowser"
      @open-settings="emit('open-settings', $event)"
    ><MessageText :text="task.waiting" :archive-base="archiveBase" /></TaskAssistCard>

    <section v-if="task.progress?.length" class="detail-section">
      <h3>最新进展</h3>
      <MessageText class="progress-latest" :text="task.progress.at(-1).text" :archive-base="archiveBase" />
      <details v-if="task.progress.length > 1" class="progress-history"><summary>全部进展（{{ task.progress.length }}）</summary><ol><li v-for="(item, i) in task.progress" :key="i"><MessageText :text="item.text" :archive-base="archiveBase" /></li></ol></details>
    </section>

    <section v-if="progress" class="detail-section">
      <h3>执行计划<span class="plan-count">{{ progress.done }}/{{ progress.total }}</span></h3>
      <div class="plan-bar" role="progressbar" :aria-valuenow="progress.percent" aria-valuemin="0" aria-valuemax="100" :aria-label="`任务进度 ${progress.percent}%`"><span :style="{ width: progress.percent + '%' }"></span></div>
      <ol class="plan">
        <li v-for="(step, index) in task.plan" :key="index" :class="step.status"><span class="step-mark" :title="taskLabel(step.status)"><Icon v-if="stepIcon[step.status]" :name="stepIcon[step.status]" :size="12" /></span><span>{{ step.content }}</span></li>
      </ol>
    </section>

    <section v-if="mergedStepOutputs.length" class="detail-section step-outputs">
      <h3>步骤产物</h3>
      <StepOutput v-for="{ key, output } in mergedStepOutputs" :key="key" :output="output" :archive-base="archiveBase" :employee-id="employeeId" :task-id="task?.id" :group-id="groupId || task?.group?.groupId" />
    </section>

    <section v-if="task.preview || task.deliverableFiles?.length" class="detail-section deliverable-artifacts">
      <h3>交付产物</h3>
      <div class="deliverable-cards">
        <PreviewCard v-if="task.preview" :preview="task.preview" />
        <FileCard v-for="(file, index) in task.deliverableFiles || []" :key="file.url || file.blobId || index" :file="file" />
      </div>
    </section>

    <section v-if="task.result" class="detail-section">
      <div class="result-head">
        <h3>{{ task.status === 'failed' ? '失败原因' : '结果' }}</h3>
        <div v-if="canExport" ref="exportWrap" class="result-export">
          <button type="button" class="ghost sm" :aria-expanded="exportOpen" :disabled="exporting" @click="exportOpen = !exportOpen"><Icon name="download" :size="14" />导出</button>
          <button v-if="canPreview" type="button" class="ghost sm result-preview" :disabled="exporting" title="在新窗口打开 HTML 预览" @click="runPreview"><Icon name="external" :size="14" />HTML 预览</button>
          <div v-if="exportOpen" class="result-export-menu" role="menu">
            <button type="button" role="menuitem" :disabled="exporting" @click="runExport('html')">HTML</button>
            <button type="button" role="menuitem" :disabled="exporting" @click="runExport('pdf')">PDF</button>
            <button type="button" role="menuitem" :disabled="exporting" @click="runExport('docx')">DOCX</button>
            <button type="button" role="menuitem" :disabled="exporting" @click="runExport('xlsx')">XLSX</button>
          </div>
        </div>
      </div>
      <p v-if="exportError" class="export-error" role="alert">{{ exportError }}</p>
      <div class="result-box" :class="{ failed: task.status === 'failed' }"><MessageText :text="task.result" :archive-base="archiveBase" /></div>
    </section>

    <section v-if="!readonly && task.status === 'done' && suggestions.length && saveMemory" class="detail-section settle">
      <h3>沉淀为记忆</h3>
      <p class="detail-note">勾选跨任务仍有用的稳定主张，确认后写入记忆库。</p>
      <ul class="settle-list">
        <li v-for="item in suggestions" :key="item.id">
          <label><input type="checkbox" :checked="settleSelected.includes(item.id)" :disabled="settling || settledIds.includes(item.id)" @change="toggleSettle(item.id)" />
            <span class="settle-kind">{{ item.kind }}</span>
            <span>{{ item.claim }}</span>
            <em v-if="settledIds.includes(item.id)" class="settled-ok">已写入</em>
            <em v-else-if="item.status === 'draft'">待确认</em>
          </label>
        </li>
      </ul>
      <div class="actions">
        <button type="button" class="primary sm" :disabled="settling || !settleSelected.length" @click="settleMemories">{{ settling ? '正在写入…' : `写入所选记忆 (${settleSelected.length})` }}</button>
        <span v-if="settleFeedback" class="settle-feedback" :class="{ err: settleFeedbackError }" role="status">{{ settleFeedback }}</span>
      </div>
    </section>

    <section v-if="task.recovery?.attempts || task.checkpoint" class="detail-section meta-list">
      <p v-if="task.recovery?.attempts"><Icon name="refresh" :size="14" />自动恢复 {{ task.recovery.attempts }} 次 · {{ task.recovery.reason }}</p>
      <p v-if="task.checkpoint"><Icon name="clock" :size="14" />恢复点：{{ task.checkpoint }}</p>
    </section>
    <p v-if="!task.result && !task.plan?.length && !task.checkpoint && !task.progress?.length && !task.deliverableFiles?.length && !task.preview && !['approval', 'waiting'].includes(task.status)" class="detail-note">任务开始后，进度会显示在这里。</p>

    <footer class="detail-foot">
      <button v-if="task.workSession" type="button" @click="emit('inspect', task.workSession)"><Icon name="code" :size="15" />执行记录</button>
      <button v-if="task.computerSession" type="button" @click="emit('inspect', task.computerSession)"><Icon name="globe" :size="15" />浏览器记录</button>
      <span class="spacer"></span>
      <span v-if="task.status === 'deferred'" class="hint">无需在此等待，热心市民会按恢复点继续检查。</span>
      <template v-if="!readonly">
        <button v-if="!ended" type="button" :disabled="busy" @click="run('stop')"><Icon name="stop" :size="14" />停止任务</button>
        <button v-if="resumable" type="button" class="primary" :disabled="busy" @click="run('resume')"><Icon name="play" :size="14" />继续任务</button>
        <button v-if="task.status === 'done'" type="button" class="primary" :disabled="busy" @click="emit('quote-task', { task, intent: 'follow_up' })"><Icon name="reply" :size="14" />基于此交付继续</button>
        <button v-if="task.status === 'cancelled' || resumable" type="button" :class="{ primary: task.status === 'cancelled' }" :disabled="busy" @click="emit('quote-task', { task, intent: 'retry' })"><Icon name="refresh" :size="14" />分支重做</button>
        <button v-if="!ended || task.status === 'done'" type="button" :disabled="busy" @click="emit('quote-task', { task })"><Icon name="reply" :size="14" />引用</button>
        <button v-if="ended && task.status !== 'sealed'" type="button" :disabled="busy" @click="run('redispatch')"><Icon name="refresh" :size="14" />重新派发</button>
        <button v-if="task.status !== 'sealed' && task.status !== 'running'" type="button" :disabled="busy" title="封存后禁止恢复、续做或重新派发" @click="run('seal')"><Icon name="lock" :size="14" />封存</button>
        <button v-if="ended" type="button" class="danger-text" :disabled="busy" @click="run('remove')"><Icon name="trash" :size="14" />删除记录</button>
      </template>
    </footer>
    </template>
  </article>
</template>
<style scoped>
.task-detail { display: flex; flex-direction: column; gap: 16px; min-height: 100%; padding: 20px 24px 0; outline: none; overflow-wrap: anywhere; }
.task-detail.browser-mode { flex: 1 1 0; height: 100%; min-height: 400px; padding: 0; gap: 0; overflow: hidden; }
.task-detail:not(:has(> .detail-foot button, > .detail-foot .hint)) { padding-bottom: 20px; }
.task-detail.browser-mode:not(:has(> .detail-foot button, > .detail-foot .hint)) { padding-bottom: 0; }
.task-view-bar { display: flex; align-items: center; gap: 10px; flex: none; flex-wrap: wrap; }
.task-detail.browser-mode .task-view-bar { padding: 8px 16px; border-bottom: 1px solid var(--border); background: var(--surface); }
.task-view-tabs { display: inline-flex; width: auto; }
.task-view-tabs > button { gap: 5px; padding: 0 12px; }
.tab-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--warn); flex: none; }
.task-browser-pane { display: flex; flex-direction: column; flex: 1; min-width: 0; min-height: 0; overflow: hidden; }
.detail-back { align-self: flex-start; margin: -4px 0 -4px -8px; color: var(--text-2); }
.task-detail.browser-mode .detail-back { margin: 0 0 0 -6px; }
.detail-head { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; }
.detail-title { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.4; }
.detail-badges { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.detail-time { margin-left: auto; color: var(--muted); font-size: 12px; }
.detail-note { display: flex; align-items: center; gap: 6px; color: var(--muted); font-size: 12px; }
.handoff { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.handoff label { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.handoff select { width: auto; min-width: 160px; }
.attention-block { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px 16px; border: 1px solid var(--warn-border); border-radius: var(--r-lg); background: var(--warn-soft); }
.attention-block h3 { display: flex; align-items: center; gap: 6px; color: var(--warn); font-size: 13px; }
.attention-block textarea { width: 100%; background-color: var(--input-bg, var(--surface)); }
.detail-section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.detail-section h3 { display: flex; align-items: center; gap: 8px; color: var(--muted); font-size: 12px; font-weight: 600; letter-spacing: .02em; }
.plan-count { color: var(--text-2); font-weight: 500; }
.progress-latest { padding: 10px 12px; border-left: 3px solid var(--accent); border-radius: 0 var(--r-md) var(--r-md) 0; background: var(--accent-softer); line-height: 1.6; }
.progress-history summary { color: var(--muted); font-size: 12px; }
.progress-history ol { margin: 6px 0 0; padding-left: 20px; color: var(--text-2); font-size: 12px; line-height: 1.6; }
.progress-history .markdown { font-size: inherit; }
.plan-bar { height: 4px; overflow: hidden; border-radius: 2px; background: var(--surface-3); }
.plan-bar span { display: block; height: 100%; border-radius: 2px; background: var(--accent); transition: width .3s; }
.plan { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.plan li { display: flex; align-items: flex-start; gap: 10px; padding: 5px 0; color: var(--text-2); line-height: 1.5; }
.step-mark { display: grid; place-items: center; flex: none; width: 18px; height: 18px; margin-top: 1px; border: 1.5px solid var(--border-strong); border-radius: 50%; color: #fff; }
.plan li.completed { color: var(--muted); }
.plan li.completed .step-mark { border-color: var(--ok); background: var(--ok); }
.plan li.in_progress { color: var(--text); font-weight: 500; }
.plan li.in_progress .step-mark { border-color: var(--accent); background: var(--accent); }
.plan li.blocked .step-mark { border-color: var(--warn); background: var(--warn); }
.result-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.result-export { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.result-export-menu { display: flex; flex-wrap: wrap; gap: 4px; }
.result-export-menu button { min-height: 28px; padding: 0 10px; border-color: var(--border); background: var(--surface); font-size: 12px; }
.export-error { margin: 0; color: var(--danger); font-size: 12px; }
.deliverable-cards { display: flex; flex-direction: column; gap: 6px; }
.deliverable-cards :deep(.file-card), .deliverable-cards :deep(.preview-card) { margin-top: 0; }
.result-box { padding: 12px 14px; border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface); overflow-x: auto; }
.result-box.failed { border-color: var(--danger-border); background: var(--danger-soft); }
.result-box :deep(.markdown-table) { max-width: 100%; }
.result-box :deep(.markdown-body img) { max-width: 100%; height: auto; }
.meta-list { gap: 4px; }
.meta-list p { display: flex; align-items: flex-start; gap: 6px; color: var(--muted); font-size: 12px; line-height: 1.55; }
.meta-list .icon-svg { margin-top: 2px; }
.detail-foot { position: sticky; bottom: 0; z-index: 1; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: auto; margin-inline: -24px; padding: 12px 24px max(12px, env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border); background: var(--surface); }
.detail-foot:not(:has(button, .hint)) { display: none; }
.detail-foot .spacer { flex: 1; }
@media (max-width: 767px) {
  .task-detail { padding: 14px 14px 0; gap: 14px; }
  .task-detail:not(:has(> .detail-foot button, > .detail-foot .hint)) { padding-bottom: max(16px, env(safe-area-inset-bottom, 0px)); }
  .detail-foot { margin-inline: -14px; padding: 10px 14px max(12px, env(safe-area-inset-bottom, 0px)); }
  .detail-foot .spacer { display: none; }
  .detail-foot .hint { flex-basis: 100%; }
}
.settle-list { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.settle-list label { display: flex; gap: 8px; align-items: flex-start; line-height: 1.5; }
.settle-kind { flex: none; color: var(--muted); font-size: 12px; }
.settle em { color: var(--warn); font-style: normal; font-size: 12px; }
.settle em.settled-ok { color: var(--ok); }
.settle-feedback { color: var(--ok); font-size: 12px; }
.settle-feedback.err { color: var(--danger); }
</style>

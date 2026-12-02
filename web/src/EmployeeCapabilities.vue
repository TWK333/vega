<script setup vapor>
import { nextTick, onMounted, onBeforeUnmount, ref } from "vue";
import { buildMcpConfig, extractMcpEntries } from "../../shared/mcp-config";
import Icon from "./Icon.vue";
const props = defineProps({ api: Function, employeeId: String });
const emit = defineEmits(["error", "notice"]);
const MCP_PLACEHOLDER = '{\n  "url": "https://example.com/mcp"\n}';
const MCP_TEMPLATES = {
  remote: '{\n  "url": "https://example.com/mcp",\n  "headers": {}\n}',
  local: '{\n  "command": "npx",\n  "args": ["-y", "package-name"],\n  "env": {}\n}',
};
let mcpSeq = 0;
const blankMcp = (name = "", json = "", savedName = "") => ({ id: ++mcpSeq, name, json, savedName });
const canEdit = ref(false), skills = ref([]), servers = ref([]), mcpItems = ref([blankMcp()]), busy = ref(false), upload = ref(null), replace = ref(false), detail = ref(null);
const base = `/employees/${props.employeeId}`;
let disposed = false;
const confirm = window.confirm.bind(window);
function loadMcp(entries) {
  mcpItems.value = entries.length
    ? entries.map((entry) => blankMcp(entry.name, JSON.stringify(entry.config, null, 2), entry.name))
    : [blankMcp()];
}
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  try { await fn(); }
  catch (e) { if (!disposed) emit("error", e.message); }
  finally { busy.value = false; }
}
async function refreshSkills() {
  const value = await props.api(base + "/capabilities");
  if (disposed) return;
  canEdit.value = value.canEdit;
  skills.value = value.skills;
  servers.value = value.mcp;
  if (!value.canEdit) { mcpItems.value = []; detail.value = null; }
  return value;
}
async function importSkill() {
  const file = upload.value?.files?.[0];
  if (!canEdit.value || !file) return;
  await run(async () => {
    if (file.size > 32 * 1024 * 1024) throw Error("技能包不能超过32MiB");
    const content = await new Promise((yes, no) => {
      const reader = new FileReader();
      reader.onload = () => yes(String(reader.result).split(",")[1]);
      reader.onerror = no;
      reader.readAsDataURL(file);
    });
    if (disposed) return;
    await props.api(base + "/skills/upload", "POST", { filename: file.name, content, replace: replace.value });
    if (disposed) return;
    upload.value.value = "";
    detail.value = null;
    await refreshSkills();
    emit("notice", "已为这位热心市民保存技能");
  });
}
async function showSkill(skill) {
  if (!canEdit.value) return;
  await run(async () => {
    const value = await props.api(base + "/skills/" + encodeURIComponent(skill.id));
    if (!disposed) detail.value = value;
  });
}
async function removeSkill(skill) {
  if (!canEdit.value || !confirm("移除这位热心市民的这项技能？")) return;
  await run(async () => {
    await props.api(base + "/skills/" + encodeURIComponent(skill.id), "DELETE");
    detail.value = null;
    await refreshSkills();
  });
}
async function saveMcp() {
  if (!canEdit.value) return;
  await run(async () => {
    const next = buildMcpConfig(mcpItems.value);
    await props.api(base + "/mcp", "PUT", { mcp: next });
    const value = await refreshSkills();
    if (!value || disposed) return;
    loadMcp(value.mcp);
    emit("notice", "这位热心市民的 MCP 配置已保存");
  });
}
function addMcp(name = "", json = "") {
  if (!canEdit.value) return;
  const row = blankMcp(name, json);
  mcpItems.value = [...mcpItems.value, row];
  if (typeof document !== "undefined") void nextTick(() => document.getElementById("mcp-name-" + row.id)?.focus());
}
function removeMcp(id) {
  if (!canEdit.value) return;
  const remaining = mcpItems.value.filter((item) => item.id !== id);
  mcpItems.value = remaining.length ? remaining : [blankMcp()];
}
function applyMcpTemplate(item, kind) {
  if (!canEdit.value) return;
  item.json = MCP_TEMPLATES[kind] || MCP_PLACEHOLDER;
}
function applyExtractedEntries(target, entries) {
  const index = mcpItems.value.findIndex((row) => row.id === target.id);
  if (index < 0) return;
  const rows = entries.map(([name, config], offset) => {
    const json = JSON.stringify(config, null, 2);
    if (offset === 0) return { ...target, name, json, savedName: target.savedName === name ? target.savedName : "" };
    return blankMcp(name, json);
  });
  mcpItems.value = [...mcpItems.value.slice(0, index), ...rows, ...mcpItems.value.slice(index + 1)];
}
function formatMcpItem(item) {
  const text = item.json.trim();
  if (!text) return;
  try {
    if (!item.name.trim()) {
      const extracted = extractMcpEntries(text);
      if (extracted?.kind === "entries") {
        applyExtractedEntries(item, extracted.entries);
        emit("notice", `已自动识别并填入 ${extracted.entries.length} 项 MCP 配置`);
        return;
      }
    }
    item.json = JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    emit("error", `MCP「${item.name.trim() || "未命名"}」的 JSON 格式无效`);
  }
}
function onMcpPaste(item, field, event) {
  const text = event.clipboardData?.getData("text")?.trim();
  if (!text || !text.startsWith("{")) return;
  const extracted = extractMcpEntries(text);
  if (!extracted) return;
  if (field === "name") {
    event.preventDefault();
    if (extracted.kind === "entries") {
      applyExtractedEntries(item, extracted.entries);
      emit("notice", `已自动识别并填入 ${extracted.entries.length} 项 MCP 配置`);
    } else if (!item.json.trim()) {
      item.json = JSON.stringify(extracted.config, null, 2);
      emit("notice", "已将 JSON 填入下方配置框，请补充服务名称");
    } else {
      emit("error", "这里填写 MCP 名称，JSON 配置请粘贴在下方配置框里");
    }
    return;
  }
  const target = event.target;
  const replacingAll = !item.json.trim() || (target && target.selectionStart === 0 && target.selectionEnd === target.value.length);
  if (replacingAll && extracted.kind === "entries") {
    event.preventDefault();
    applyExtractedEntries(item, extracted.entries);
    emit("notice", `已自动识别并填入 ${extracted.entries.length} 项 MCP 配置`);
  }
}
onMounted(() => void run(async () => {
  const value = await refreshSkills();
  if (value?.canEdit) loadMcp(value.mcp);
}));
onBeforeUnmount(() => { disposed = true; });
</script>
<template>
  <div class="page-scroll capabilities">
    <section class="card">
      <div class="card-head"><h3>技能</h3><p v-if="canEdit" class="hint">上传 ZIP 技能包；勾选覆盖可更新这位热心市民的同名技能。</p></div>
      <div v-if="canEdit" class="upload-row">
        <input ref="upload" type="file" accept=".zip" aria-label="选择技能ZIP文件" :disabled="busy" />
        <label class="check"><input v-model="replace" type="checkbox" />覆盖同名技能</label>
        <button class="primary sm" :disabled="busy" @click="importSkill"><Icon name="plus" :size="14" />上传技能</button>
      </div>
      <p v-if="!skills.length" class="empty-state">尚未配置技能</p>
      <ul v-else class="item-list">
        <li v-for="skill in skills" :key="skill.name"><span class="item-text"><strong>{{ skill.name }}</strong><small v-if="canEdit">{{ skill.description }}</small></span><template v-if="canEdit"><button type="button" class="sm" :disabled="busy" @click="showSkill(skill)">详情</button><button type="button" class="sm danger-text" :disabled="busy" @click="removeSkill(skill)">移除</button></template></li>
      </ul>
      <section v-if="canEdit && detail" class="skill-detail"><div class="card-head row"><h4>{{ detail.name }}</h4><button type="button" class="icon sm" aria-label="关闭技能详情" @click="detail = null"><Icon name="close" :size="14" /></button></div><p class="hint">文件：{{ detail.files.join('、') }}</p><pre>{{ detail.content }}</pre></section>
    </section>
    <section class="card">
      <div class="card-head row"><div><h3>MCP 客户端</h3><p class="hint">这位热心市民可以调用的外部 MCP 服务。要让外部客户端与热心市民或群聊对话，请使用设置里的「对外 MCP」。</p></div><button v-if="canEdit" class="primary sm" :disabled="busy" @click="saveMcp">保存 MCP</button></div>
      <template v-if="canEdit">
        <p class="hint">保存后，这位热心市民的新任务会读取最新配置；已开始的 MCP 操作不会重放。每项配置一个 JSON 对象：远程服务使用 url / headers，服务端进程使用 command / args / env，也支持直接粘贴包含 mcpServers 的完整 JSON。保留 __stored_secret__ 可保留已有密钥。</p>
        <div class="mcp-list">
          <div v-for="(item, index) in mcpItems" :key="item.id" class="mcp-item">
            <div class="mcp-item-head">
              <input :id="'mcp-name-' + item.id" v-model="item.name" class="mcp-name" placeholder="服务名称，如 github" :aria-label="'第 ' + (index + 1) + ' 项 MCP 名称'" :disabled="busy" @paste="onMcpPaste(item, 'name', $event)" />
              <div class="mcp-item-actions">
                <template v-if="!item.json.trim()">
                  <button type="button" class="sm ghost" :disabled="busy" @click="applyMcpTemplate(item, 'remote')">远程模板</button>
                  <button type="button" class="sm ghost" :disabled="busy" @click="applyMcpTemplate(item, 'local')">进程模板</button>
                </template>
                <button v-else type="button" class="sm ghost" :disabled="busy" @click="formatMcpItem(item)">格式化</button>
                <button type="button" class="icon sm" :disabled="busy || (mcpItems.length === 1 && !item.name.trim() && !item.json.trim())" :aria-label="'移除 ' + (item.name.trim() || '第 ' + (index + 1) + ' 项 MCP')" @click="removeMcp(item.id)"><Icon name="trash" :size="15" /></button>
              </div>
            </div>
            <textarea v-model="item.json" rows="7" spellcheck="false" :placeholder="MCP_PLACEHOLDER" :aria-label="(item.name.trim() || '第 ' + (index + 1) + ' 项 MCP') + ' JSON配置'" :disabled="busy" @paste="onMcpPaste(item, 'json', $event)"></textarea>
          </div>
        </div>
        <div class="mcp-footer">
          <button type="button" class="sm" :disabled="busy" @click="addMcp()"><Icon name="plus" :size="14" />添加一项</button>
          <button v-if="mcpItems.length > 1" class="primary sm" :disabled="busy" @click="saveMcp">保存 MCP</button>
        </div>
      </template>
      <template v-else><p v-if="!servers.length" class="empty-state">尚未配置 MCP</p><ul v-else class="item-list"><li v-for="server in servers" :key="server.name">{{ server.name }}</li></ul></template>
    </section>
  </div>
</template>
<style scoped>
.capabilities { display: grid; align-content: start; gap: 16px; }
.capabilities > * { width: 100%; max-width: 1000px; }
.card-head { display: grid; gap: 4px; margin-bottom: 12px; }
.card-head.row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.card-head.row > button { flex: none; }
.upload-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 12px 0; }
.upload-row input[type="file"] { flex: 1; min-width: 160px; }
.item-list { list-style: none; margin: 0; padding: 0; }
.item-list li { display: flex; align-items: center; gap: 8px; padding: 10px 0; border-top: 1px solid var(--border); }
.item-text { display: grid; gap: 2px; flex: 1; min-width: 0; overflow-wrap: anywhere; }
.item-text small { color: var(--muted); }
.skill-detail { margin-top: 12px; }
.skill-detail pre { max-height: 420px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.6 var(--mono); }
.mcp-list { display: grid; gap: 12px; margin-top: 12px; }
.mcp-item { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-md); background: var(--surface-2); }
.mcp-item-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mcp-name { flex: 1; min-width: 160px; font-weight: 500; }
.mcp-item-actions { display: flex; align-items: center; gap: 4px; margin-left: auto; }
.mcp-item textarea { width: 100%; min-width: 0; font-family: var(--mono); }
.mcp-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; }
</style>

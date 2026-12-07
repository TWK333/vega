<script setup vapor>
import { onBeforeUnmount, onMounted, ref } from "vue";
import Icon from "./Icon.vue";
const props = defineProps({ api: Function, employees: { type: Array, default: () => [] } });
const emit = defineEmits(["error", "notice"]);
const base = "/me/triggers";
const DEFAULT_BODY = JSON.stringify({ msgtype: "text", text: { content: "【{{employeeName}}】\n{{message}}\n{{taskLinks}}" } }, null, 2);
const DEFAULT_SCRIPT = [
  "// 异步脚本完全接管触发条件与执行动作，不阻塞其他触发器",
  "// 内置公网 HTTP 函数：await http(url, opts) / http.post(url, body, opts) / http.get(url, opts)",
  'const text = event.message || "";',
  'if (!text.includes("【通知】")) return;',
  "",
  'const lines = [`【${event.employeeName}】`, text];',
  "if (event.taskLinks) lines.push(event.taskLinks);",
  "",
  'await http.post("https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=YOUR_KEY", {',
  '  msgtype: "text",',
  '  text: { content: lines.join("\\n") },',
  "});",
].join("\n");
const blank = () => ({ name: "", enabled: true, condition: "employee_message", action: "http", mode: "template", scopeMode: "all", employees: [], groups: [], url: "", headers: "", body: DEFAULT_BODY, script: "" });
const entries = ref([]), groups = ref([]), form = ref(blank()), busy = ref(false), droppedAt = ref(null);
const scriptPrompt = ref(""), generating = ref(false), generatedInfo = ref(null);
const showTest = ref(false), testing = ref(false), testResult = ref(null);
const testInput = ref({ message: "【通知】任务已完成，请查收结果", isGroup: false, delivery: false });
let disposed = false;
async function run(fn) {
  if (busy.value) return;
  busy.value = true;
  try { await fn(); } catch (error) { if (!disposed) emit("error", error.message); }
  finally { busy.value = false; }
}
async function load() {
  const [value, joined] = await Promise.all([props.api(base), props.api("/groups")]);
  if (!disposed) { entries.value = value.triggers; droppedAt.value = value.droppedAt; groups.value = joined; }
}
function reset() {
  form.value = blank();
  scriptPrompt.value = "";
  generatedInfo.value = null;
  testResult.value = null;
  showTest.value = false;
}
function setMode(mode) {
  form.value.mode = mode;
  form.value.action = mode === "script" ? "script" : "http";
  if (mode === "script" && !String(form.value.script || "").trim()) form.value.script = DEFAULT_SCRIPT;
  testResult.value = null;
}
function edit(item) {
  const mode = item.mode || "template";
  form.value = {
    ...item,
    mode,
    action: mode === "script" ? "script" : "http",
    scopeMode: item.scope ? "selected" : "all",
    employees: [...(item.scope?.employees || [])],
    groups: [...(item.scope?.groups || [])],
    url: item.url || "",
    headers: "",
    body: item.body || DEFAULT_BODY,
    script: item.script || "",
  };
  scriptPrompt.value = "";
  generatedInfo.value = null;
  testResult.value = null;
  showTest.value = false;
}
function missing(list, selected) { return selected.filter((id) => !list.some((item) => item.id === id)); }
function scopeLabel(scope) {
  if (!scope) return "我名下的所有热心市民";
  return [...scope.employees.map((id) => "热心市民：" + (props.employees.find((item) => item.id === id)?.name || "已不可用")), ...scope.groups.map((id) => "群聊：" + (groups.value.find((item) => item.id === id)?.name || "已不可用"))].join("、");
}
function prettyJson(raw) {
  try { return JSON.stringify(JSON.parse(raw), null, 2); } catch { return raw || ""; }
}
async function generateScript() {
  const prompt = scriptPrompt.value.trim();
  if (!prompt || generating.value || busy.value) return;
  generating.value = true;
  generatedInfo.value = null;
  try {
    const result = await props.api(base + "/generate-script", "POST", {
      prompt,
      currentScript: form.value.script || "",
      name: form.value.name || "",
    });
    if (disposed) return;
    form.value.mode = "script";
    form.value.action = "script";
    form.value.script = result.script;
    generatedInfo.value = { model: result.model, summary: result.summary };
    testResult.value = null;
    emit("notice", "脚本已生成并通过预编译校验");
  } catch (error) {
    if (!disposed) emit("error", error.message);
  } finally {
    generating.value = false;
  }
}
async function testScript() {
  if (!String(form.value.script || "").trim() || testing.value || busy.value) return;
  testing.value = true;
  testResult.value = null;
  try {
    const result = await props.api(base + "/test-script", "POST", {
      script: form.value.script,
      event: {
        message: testInput.value.message,
        employeeName: props.employees[0]?.name || "热心市民小周",
        employeeId: props.employees[0]?.id || "emp_test",
        isGroup: testInput.value.isGroup,
        groupName: testInput.value.isGroup ? (groups.value[0]?.name || "项目群") : "",
        delivery: testInput.value.delivery,
        tasks: testInput.value.delivery ? [{ id: "task_demo", title: "示例任务", status: "done" }] : [],
      },
    });
    if (!disposed) testResult.value = result;
  } catch (error) {
    if (!disposed) testResult.value = { ok: false, httpCount: 0, requests: [], error: error.message, durationMs: 0 };
  } finally {
    testing.value = false;
  }
}
async function save() {
  const { scopeMode, employees, groups: selectedGroups, ...input } = form.value;
  if (scopeMode === "selected" && !employees.length && !selectedGroups.length) { emit("error", "请至少选择一位热心市民或一个群聊"); return; }
  if (input.mode === "script" && !String(input.script || "").trim()) { emit("error", "请填写 JS 脚本"); return; }
  input.scope = scopeMode === "selected" ? { employees, groups: selectedGroups } : null;
  await run(async () => {
    await props.api(base, "POST", input);
    if (disposed) return;
    reset(); await load(); emit("notice", "触发器已保存");
  });
}
async function toggle(item) {
  await run(async () => { await props.api(base + "/" + encodeURIComponent(item.id) + "/update", "POST", { enabled: !item.enabled }); if (!disposed) await load(); });
}
async function remove(item) {
  if (!window.confirm(`删除触发器「${item.name}」？`)) return;
  await run(async () => { await props.api(base + "/" + encodeURIComponent(item.id) + "/delete", "POST", {}); if (disposed) return; if (form.value.id === item.id) reset(); await load(); });
}
onMounted(() => void run(load));
onBeforeUnmount(() => { disposed = true; });
</script>
<template>
  <div class="trigger-settings">
    <section class="card">
      <div class="card-head row"><div><h3>触发器 · {{ entries.length }} 条</h3><p class="hint">你名下的热心市民在私聊或群聊中发送消息时，可按模板自动调用接口，或使用预编译异步 JS 脚本完全接管触发条件与 HTTP 请求。</p></div><button type="button" class="sm" :disabled="busy" @click="run(load)">刷新状态</button></div>
      <p class="callout info">启用后，消息内容可能被发送给外部接口接收方，请确认地址和发送逻辑。仅支持公网 HTTP(S)，建议使用 HTTPS；停用不会撤回已发出的请求。调用失败不自动重试，接口地址和脚本均在服务端加密存储，编辑时明文显示，请注意保护密钥。</p>
      <p v-if="droppedAt" class="callout" role="alert">{{ new Date(droppedAt).toLocaleString() }} 因待处理的触发过多跳过了消息，不会自动补发。</p>
      <form class="form-grid two trigger-form" autocomplete="off" @submit.prevent="save">
        <div class="field span-2">
          <span class="field-label">触发方式</span>
          <div class="mode-switch" role="group" aria-label="触发方式">
            <button type="button" class="sm" :class="{ active: form.mode === 'template' }" :aria-pressed="form.mode === 'template'" @click="setMode('template')">标准 Webhook</button>
            <button type="button" class="sm" name="trigger-mode-script" :class="{ active: form.mode === 'script' }" :aria-pressed="form.mode === 'script'" @click="setMode('script')"><Icon name="code" :size="14" />JS 脚本（接管条件与动作）</button>
          </div>
        </div>
        <label>名称<input v-model="form.name" name="trigger-name" autocomplete="off" required maxlength="80" :placeholder="form.mode === 'script' ? '例如：AI 明确告警时推送群机器人' : '例如：推送到企业微信'" /></label>
        <label v-if="form.mode === 'template'">触发条件<select v-model="form.condition"><option value="employee_message">热心市民发送消息</option></select></label>
        <label v-if="form.mode === 'template'">执行动作<select v-model="form.action"><option value="http">调用接口（POST JSON）</option></select></label>
        <label class="check trigger-enabled"><input v-model="form.enabled" type="checkbox" />启用触发器</label>
        <label class="span-2">触发范围<select v-model="form.scopeMode" name="trigger-scope"><option value="all">我名下的所有热心市民</option><option value="selected">指定热心市民或群聊</option></select></label>
        <div v-if="form.scopeMode === 'selected'" class="span-2 targets">
          <fieldset><legend>热心市民</legend><div class="choices">
            <p v-if="!employees.length && !form.employees.length" class="hint">你还没有热心市民</p>
            <label v-for="item in employees" :key="item.id" class="check"><input v-model="form.employees" type="checkbox" :value="item.id" /><span>{{ item.name }}</span></label>
            <label v-for="id in missing(employees, form.employees)" :key="id" class="check"><input v-model="form.employees" type="checkbox" :value="id" /><span>已不可用：{{ id }}</span></label>
          </div></fieldset>
          <fieldset><legend>群聊</legend><div class="choices">
            <p v-if="!groups.length && !form.groups.length" class="hint">还没有你加入的群聊</p>
            <label v-for="item in groups" :key="item.id" class="check"><input v-model="form.groups" type="checkbox" :value="item.id" /><span>{{ item.name }}</span></label>
            <label v-for="id in missing(groups, form.groups)" :key="id" class="check"><input v-model="form.groups" type="checkbox" :value="id" /><span>已不可用：{{ id }}</span></label>
          </div></fieldset>
          <small class="hint">匹配任一所选对象即可触发。选中热心市民时，私聊和群聊中的发言都可触发；选中群聊时，只匹配你名下热心市民的发言，不包含其他成员的发言。已不可用的对象请取消勾选后保存。</small>
        </div>
        <template v-if="form.mode === 'template'">
          <label class="span-2">接口地址<input v-model="form.url" name="trigger-webhook-url" type="url" autocomplete="off" spellcheck="false" :required="!form.id" maxlength="4096" :placeholder="form.id ? '留空保留原地址' : 'https://…'" /></label>
          <label class="span-2">请求头 JSON（可选）<textarea v-model="form.headers" rows="3" maxlength="16000" autocomplete="off" spellcheck="false" :placeholder="form.id ? '留空保留原请求头，填 {} 清空' : '{&quot;Authorization&quot;: &quot;Bearer …&quot;}'"></textarea></label>
          <label class="span-2">请求体 JSON<textarea v-model="form.body" required rows="7" maxlength="16000" spellcheck="false"></textarea><small class="hint">在 JSON 字符串内使用 <code v-pre>{{message}}</code>（消息文字）、<code v-pre>{{employeeName}}</code>（热心市民的名字）、<code v-pre>{{employeeId}}</code>、<code v-pre>{{groupName}}</code>（私聊为空）和 <code v-pre>{{taskLinks}}</code>（关联任务链接，没有任务时为空）。纯附件或任务卡消息的文字为空，附件本身不会发送。默认请求体适用于企业微信机器人；其单条消息长度限制由企业微信决定。</small></label>
        </template>
        <div v-else class="span-2 script-panel">
          <div class="script-ai-box">
            <div class="script-ai-head">
              <span class="script-ai-title"><Icon name="code" :size="14" />一键编写脚本</span>
              <span class="hint">调用编码模型生成并校验异步脚本</span>
            </div>
            <textarea v-model="scriptPrompt" name="trigger-script-prompt" rows="2" maxlength="4000" placeholder="描述何时触发以及要调用什么接口，例如：当热心市民明确返回【告警】或 JSON 中 needAlert 为 true 时，调用企业微信机器人发送 markdown 告警并附上任务链接" @keydown.ctrl.enter.prevent="generateScript" @keydown.meta.enter.prevent="generateScript"></textarea>
            <div class="script-ai-actions">
              <small class="hint">如不想向模型暴露真实密钥，可在需求中写占位符，生成后再替换；已有脚本时会按新要求改写。</small>
              <button type="button" name="trigger-script-generate" class="primary sm" :disabled="busy || generating || !scriptPrompt.trim()" @click="generateScript"><Icon name="zap" :size="14" />{{ generating ? '编码模型编写中…' : '一键编写' }}</button>
            </div>
            <p v-if="generatedInfo" class="script-ai-result">已由 <code>{{ generatedInfo.model }}</code> 生成：{{ generatedInfo.summary }}</p>
          </div>
          <div class="field">
            <div class="script-editor-head">
              <label for="trigger-script-input">JS 脚本（异步并发执行，直接接管触发条件与 HTTP 发送）</label>
              <button type="button" class="sm ghost" :disabled="busy || generating" @click="showTest = !showTest"><Icon name="play" :size="13" />{{ showTest ? '收起试跑' : '试跑脚本' }}</button>
            </div>
            <textarea id="trigger-script-input" v-model="form.script" name="trigger-script" required rows="13" maxlength="16000" spellcheck="false"></textarea>
            <small class="hint">保存时预编译缓存，独立沙盒并发异步运行，不阻塞聊天或其他触发器（单次最多 5 次公网 HTTP 请求，总超时 30s）。内置参数：<code>event</code>（<code>message</code>、<code>employeeName</code>、<code>employeeId</code>、<code>groupName</code>、<code>groupId</code>、<code>isGroup</code>、<code>taskLinks</code>、<code>tasks</code>、<code>delivery</code>、<code>progress</code>、<code>stepOutput</code>、<code>hasImages</code>、<code>hasFiles</code>、<code>at</code>）与 <code>http</code>（<code>await http(url, opts)</code>、<code>http.post(url, body, opts)</code>、<code>http.get(url, opts)</code>、<code>put/patch/delete</code>，返回 <code>{ ok, status, headers, text, json }</code>）。不满足条件直接 <code>return;</code> 即可。</small>
          </div>
          <div v-if="showTest" class="script-test-box">
            <label>示例消息内容<textarea v-model="testInput.message" name="trigger-test-message" rows="3" maxlength="16000" placeholder="输入一段模拟的 AI 回复内容"></textarea></label>
            <div class="script-test-bar">
              <label class="check"><input v-model="testInput.isGroup" type="checkbox" /><span>群聊消息</span></label>
              <label class="check"><input v-model="testInput.delivery" type="checkbox" /><span>任务交付</span></label>
              <button type="button" name="trigger-script-test" class="sm" :disabled="busy || testing || !String(form.script || '').trim()" @click="testScript">{{ testing ? '运行中…' : '模拟试跑（不真实发请求）' }}</button>
            </div>
            <div v-if="testResult" class="script-test-result" :class="{ err: !testResult.ok, ok: testResult.ok && testResult.httpCount > 0 }">
              <p v-if="!testResult.ok">执行失败：{{ testResult.error }}</p>
              <p v-else-if="testResult.httpCount > 0">已触发（耗时 {{ testResult.durationMs }} ms），模拟拦截到 {{ testResult.httpCount }} 次 HTTP 请求：</p>
              <p v-else>未触发，未发起任何 HTTP 请求（耗时 {{ testResult.durationMs }} ms）</p>
              <div v-for="(req, idx) in testResult.requests || []" :key="idx" class="script-req-card">
                <div class="script-req-head"><strong>{{ req.method }}</strong><code>{{ req.url }}</code><span v-if="req.error" class="script-req-err">{{ req.error }}</span></div>
                <pre v-if="req.body" class="script-preview">{{ prettyJson(req.body) }}</pre>
              </div>
            </div>
          </div>
        </div>
        <div class="span-2 actions end"><button v-if="form.id" type="button" class="sm" @click="reset">取消编辑</button><button class="primary sm" :disabled="busy || generating"><Icon name="check" :size="14" />{{ form.id ? '保存修改' : '新建触发器' }}</button></div>
      </form>
      <p v-if="!entries.length" class="empty-state">还没有触发器</p>
      <ul v-else class="item-list">
        <li v-for="item in entries" :key="item.id"><span class="item-text"><strong>{{ item.name }}</strong><small>{{ item.enabled ? '已启用' : '已停用' }} · {{ item.mode === 'script' ? 'JS 脚本（异步接管条件与动作）' : '热心市民发送消息 → 调用接口' }}</small><small>范围：{{ scopeLabel(item.scope) }}</small><small v-if="item.lastAt">最近调用：{{ new Date(item.lastAt).toLocaleString() }} · {{ item.lastResult }}</small></span><button type="button" class="sm" :disabled="busy" @click="toggle(item)">{{ item.enabled ? '停用' : '启用' }}</button><button type="button" class="sm" :disabled="busy" @click="edit(item)">编辑</button><button type="button" class="sm danger-text" :disabled="busy" @click="remove(item)">删除</button></li>
      </ul>
    </section>
  </div>
</template>
<style scoped>
.trigger-settings { display: grid; gap: 16px; }
.trigger-settings > * { width: 100%; }
.trigger-form { margin: 16px 0; padding-bottom: 16px; border-bottom: 1px solid var(--border); }
.trigger-form textarea { font-family: var(--font-mono, monospace); }
.trigger-enabled { align-self: end; min-height: var(--control-h); }
.trigger-enabled > input[type="checkbox"] { margin-top: 0; }
.field-label { color: var(--text-2); font-size: 12px; font-weight: 500; }
.mode-switch { display: inline-flex; flex-wrap: wrap; gap: 6px; }
.mode-switch button { gap: 5px; }
.mode-switch button.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-text); }
.script-panel { display: grid; gap: 12px; min-width: 0; }
.script-ai-box { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--border); border-radius: var(--r-md); background: var(--surface-2); min-width: 0; }
.script-ai-head { display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.script-ai-title { display: inline-flex; align-items: center; gap: 5px; font-size: 13px; font-weight: 600; color: var(--text); }
.script-ai-box textarea { font-family: inherit; }
.script-ai-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.script-ai-actions button { gap: 4px; }
.script-ai-result { margin: 0; font-size: 12px; color: var(--accent-text); overflow-wrap: anywhere; }
.script-editor-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.script-editor-head button { gap: 4px; color: var(--accent-text); }
.script-test-box { display: grid; gap: 8px; padding: 12px; border: 1px dashed var(--border); border-radius: var(--r-md); background: var(--surface-2); min-width: 0; }
.script-test-box textarea { font-family: inherit; }
.script-test-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.script-test-bar button { margin-left: auto; }
.script-test-result { display: grid; gap: 8px; padding: 8px 10px; border-radius: var(--r-sm); background: var(--surface); border: 1px solid var(--border); font-size: 12px; color: var(--text-2); min-width: 0; }
.script-test-result p { margin: 0; overflow-wrap: anywhere; }
.script-test-result.err { border-color: var(--danger-border); background: var(--danger-soft); color: var(--danger); }
.script-test-result.ok { border-color: var(--accent); background: var(--accent-softer); color: var(--accent-text); }
.script-req-card { display: grid; gap: 6px; padding: 8px; border-radius: var(--r-sm); background: var(--surface); border: 1px solid var(--border); min-width: 0; }
.script-req-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; color: var(--text); overflow-wrap: anywhere; }
.script-req-err { color: var(--danger); }
.script-preview { margin: 0; max-height: 220px; overflow: auto; padding: 8px; border-radius: var(--r-sm); background: var(--surface-2); color: var(--text); font: 12px/1.45 var(--mono, monospace); white-space: pre-wrap; overflow-wrap: anywhere; }
.targets { display: grid; gap: 10px; }
.targets fieldset { min-width: 0; margin: 0; padding: 8px 12px; border: 1px solid var(--border); border-radius: 8px; }
.choices { display: flex; flex-wrap: wrap; gap: 8px 20px; }
.choices .check { min-width: 0; max-width: 100%; }
.choices .check span { min-width: 0; overflow-wrap: anywhere; }
.item-list { display: grid; margin: 0; padding: 0; list-style: none; }
.item-list li { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 0; border-top: 1px solid var(--border); }
.item-text { display: grid; flex: 1; min-width: 160px; gap: 2px; }
.item-text small { color: var(--muted); overflow-wrap: anywhere; }
</style>

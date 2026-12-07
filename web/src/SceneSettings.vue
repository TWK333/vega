<script setup vapor>
import Icon from "./Icon.vue";
import { computed, ref, watch } from "vue";
const props = defineProps({ api: Function, config: Object, models: Array });
const emit = defineEmits(["saved", "error", "notice"]);
const executor = ref("model");
const busy = ref(false),
  choices = ref({ lightweight: [], coding: [], computer: [], ui_polish: [] });
const scenes = [
  ["lightweight", "沟通与任务起步"],
  ["coding", "编码"],
  ["computer", "浏览器操作"],
  ["ui_polish", "UI 视觉精调"],
];
const visionOnlyScene = (key) => key === "computer" || key === "ui_polish";
const optionalScene = (key) => key === "ui_polish";
const variantName = (v) => (v === "niu-m" ? "Epic" : v);
function asRow(item) {
  if (!item) return { model: "", allowSpawn: false };
  if (typeof item === "string") return { model: item, allowSpawn: false };
  return { model: item.model || "", allowSpawn: !!item.allowSpawn };
}
const entries = computed(
  () =>
    props.models
      ?.filter((m) => m.id && m.available !== false)
      .flatMap((m) => [
        {
          id: m.id,
          name: (m.name || m.id) + " · " + m.id,
          images: m.supportsImages,
        },
        ...(m.variants || []).map((v) => ({
          id: m.id + "/variant/" + v,
          name: (m.name || m.id) + " · " + variantName(v) + " · " + m.id,
          images: m.supportsImages,
        })),
      ]) || [],
);
function matchingEntries(key, query) {
  const search = (query || "").trim().toLowerCase();
  const needsImages = key === "computer" || key === "ui_polish";
  return entries.value.filter((m) => (!needsImages || m.images) && (!search || m.name.toLowerCase().includes(search) || m.id.toLowerCase().includes(search)));
}
function selectedLabel(key, model) {
  const needsImages = key === "computer" || key === "ui_polish";
  return entries.value.find((m) => m.id === model && (!needsImages || m.images))?.name || model + "（暂不可用）";
}
const incomplete = computed(() =>
  scenes
    .filter(([key]) => !optionalScene(key) && !(key === "coding" && executor.value !== "model") && !choices.value[key].some((row) => row.model))
    .map(([, label]) => label),
);
watch(
  () => props.config,
  () => {
    executor.value = props.config.codingExecutor || "model";
    choices.value = Object.fromEntries(
      scenes.map(([key]) => [key, (props.config.scenes?.[key] || []).map(asRow)]),
    );
  },
  { immediate: true },
);
function move(key, n, delta) {
  const list = [...choices.value[key]];
  [list[n], list[n + delta]] = [list[n + delta], list[n]];
  choices.value[key] = list;
}
function setModel(key, n, model) {
  const list = [...choices.value[key]];
  list[n] = { ...list[n], model };
  choices.value[key] = list;
}
function setAllowSpawn(key, n, allowSpawn) {
  if (visionOnlyScene(key)) return;
  const list = [...choices.value[key]];
  list[n] = { ...list[n], allowSpawn: !!allowSpawn };
  choices.value[key] = list;
}
async function save() {
  busy.value = true;
  try {
    const next = JSON.parse(JSON.stringify(props.config));
    delete next.model;
    next.codingExecutor = executor.value;
    next.scenes = Object.fromEntries(
      scenes.map(([key]) => [
        key,
        [...new Map(choices.value[key].filter((row) => row.model).map((row) => [row.model, visionOnlyScene(key) || !row.allowSpawn ? row.model : { model: row.model, allowSpawn: true }])).values()],
      ]),
    );
    if (incomplete.value.length) {
      emit("error", "请为全部场景配置至少一个模型后再保存（不再使用默认模型）：" + incomplete.value.join("、"));
      return;
    }
    emit("saved", await props.api("/config", "POST", next));
    emit("notice", "场景模型已保存");
  } catch (e) {
    emit("error", e.message);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="card">
    <div class="card-head row"><div><h3>场景模型</h3><p class="hint">轻量与浏览器场景使用模型；编码场景也可以直接交给工作区所在端的 CLI。</p></div><button class="primary sm" :disabled="busy" @click="save">保存场景</button></div>
    <p v-if="incomplete.length" class="callout warn"><Icon name="alert" :size="14" /><span>尚未配置：{{ incomplete.join("、") }}。配齐前系统不会启动对应场景。</span></p>
    <p v-if="!entries.length" class="callout info"><Icon name="alert" :size="14" /><span>先添加服务商并获取模型。</span></p>
    <div class="scene-grid">
      <article v-for="[key, label] in scenes" :key="key" class="scene-item">
        <header><h4>{{ label }}</h4><span class="hint">{{ key === 'coding' && executor !== 'model' ? '外部 CLI' : choices[key].filter((row) => row.model).length ? choices[key].filter((row) => row.model).length + ' 个模型' : (key === 'ui_polish' ? '自动回退' : '未配置') }}</span></header>
        <p v-if="key === 'lightweight'" class="hint">新任务与沟通会话从这里起步；留空则无法运行。</p>
        <p v-else-if="key === 'coding'" class="hint">实际进入编码工作时才升级；后续按需求继续编码或回到轻量，原任务历史不变。</p>
        <p v-else-if="key === 'computer'" class="hint">仅显示支持图片的模型；留空则无法启动浏览器执行。电脑场景不能开启分身。</p>
        <p v-else-if="key === 'ui_polish'" class="hint">可选：用于前端界面样式、布局与视觉调优/核验（仅显示支持图片的模型，不能开启分身）；留空时自动回退到支持图片的编码模型或浏览器模型。</p>
        <label v-if="key === 'coding'">执行方式 <select v-model="executor"><option value="model">Vega 模型</option><option value="codex">Codex CLI</option><option value="antigravity">Antigravity CLI（反重力）</option></select></label>
        <p v-if="key === 'coding' && executor !== 'model'" class="hint">请在工作区所在机器安装并登录 {{ executor === 'codex' ? 'codex' : 'agy' }}，加入执行账号的 PATH。编码交接会发送给该 CLI；不会自动切换设备或回退到模型。</p>
        <ol v-if="key !== 'coding' || executor === 'model'" class="scene-rows">
          <li v-for="(selection, n) in choices[key]" :key="n" class="scene-row">
            <span class="scene-rank">{{ n + 1 }}</span>
            <div class="model-picker">
              <input v-model="selection.query" type="search" :aria-label="'搜索' + label + '模型' + (n + 1)" placeholder="搜索模型名称或 ID" />
              <select :value="selection.model" :aria-label="label + '模型' + (n + 1)" @change="setModel(key, n, $event.target.value)">
                <option value="">选择模型</option>
                <option v-if="selection.model && !matchingEntries(key, selection.query).some((m) => m.id === selection.model)" :value="selection.model">{{ selectedLabel(key, selection.model) }}</option>
                <option v-if="selection.query && !matchingEntries(key, selection.query).length" disabled>没有匹配的模型</option>
                <option v-for="m in matchingEntries(key, selection.query)" :key="m.id" :value="m.id">{{ m.name }}</option>
              </select>
            </div>
            <label v-if="!visionOnlyScene(key)" class="spawn-toggle"><input type="checkbox" :checked="selection.allowSpawn" @change="setAllowSpawn(key, n, $event.target.checked)" />允许开启分身</label>
            <span class="row-actions">
              <button type="button" class="icon sm" :disabled="n === 0" :aria-label="'上移' + label + '模型'" @click="move(key, n, -1)"><Icon name="down" :size="14" class="flip" /></button>
              <button type="button" class="icon sm" :disabled="n === choices[key].length - 1" :aria-label="'下移' + label + '模型'" @click="move(key, n, 1)"><Icon name="down" :size="14" /></button>
              <button type="button" class="icon sm" :aria-label="'移除' + label + '模型'" @click="choices[key].splice(n, 1)"><Icon name="close" :size="14" /></button>
            </span>
          </li>
        </ol>
        <button v-if="key !== 'coding' || executor === 'model'" type="button" class="sm ghost add-model" @click="choices[key].push({ model: '', allowSpawn: false })"><Icon name="plus" :size="14" />{{ choices[key].length ? "备用模型" : "选择模型" }}</button>
      </article>
    </div>
  </section>
</template>
<style scoped>
.callout { margin-bottom: 14px; }
.scene-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.scene-item { display: grid; align-content: start; gap: 8px; min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: var(--r-lg); background: var(--surface-2); }
.scene-item header { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.scene-item h4 { font-size: 13px; }
.scene-rows { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.scene-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
.scene-rank { display: grid; place-items: center; flex: none; width: 20px; height: 20px; border-radius: 50%; background: var(--surface-3); color: var(--muted); font-size: 11px; font-weight: 600; }
.model-picker { display: flex; flex: 1 1 250px; gap: 6px; min-width: 0; }
.model-picker input { flex: 1 1 120px; width: 0; min-width: 0; }
.model-picker select { flex: 2 1 200px; min-width: 0; background-color: var(--input-bg, var(--surface)); }
.row-actions { display: flex; flex: none; }
.row-actions .icon { color: var(--muted); }
.flip { transform: rotate(180deg); }
.add-model { justify-self: start; color: var(--accent-text); }
.spawn-toggle { display: flex; align-items: center; gap: 4px; flex: none; color: var(--text-2); font-size: 12px; white-space: nowrap; }
.spawn-toggle input { margin: 0; }
@media (max-width: 767px) {
  .scene-item { padding: 12px; }
  .scene-row { flex-wrap: wrap; }
  .model-picker { flex-basis: calc(100% - 26px); }
  .spawn-toggle { margin-left: 26px; }
}
</style>

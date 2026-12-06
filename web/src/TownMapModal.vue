<script setup vapor>
import { computed, defineVaporAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Icon from "./Icon.vue";
import { theme } from "./theme.js";
import { taskDisplayTitle } from "./conversation.js";

const GroupTerritoryMap = defineVaporAsyncComponent(() => import("./GroupTerritoryMap.vue"));
const GroupStarMap = defineVaporAsyncComponent(() => import("./GroupStarMap.vue"));
const TaskSearchModal = defineVaporAsyncComponent(() => import("./TaskSearchModal.vue"));

const props = defineProps({
  api: Function,
  group: Object,
  groupId: String,
  members: { type: Array, default: () => [] },
  loading: Boolean,
  initialKind: { type: String, default: "territory" }, // "territory" | "star"
  focusedBotId: { type: String, default: "" },
});

const emit = defineEmits(["close", "select-task", "select-bot", "refresh-work"]);

const kind = ref(props.initialKind === "star" ? "star" : "territory");
const territoryMounted = ref(kind.value === "territory");
const starMounted = ref(kind.value === "star");
const fullscreen = ref(false);
const searchOpen = ref(false);

watch(() => props.initialKind, (next) => {
  if (next === "star" || next === "territory") {
    kind.value = next;
  }
});

watch(kind, (next) => {
  if (next === "star") starMounted.value = true;
  else territoryMounted.value = true;
}, { immediate: true });

const headerTitle = computed(() =>
  kind.value === "star" ? "🔭 观星穹顶 · 群星星图" : "🏛️ 公会大厅 · 战略疆域沙盘",
);

const searchEntries = computed(() =>
  (props.members || []).flatMap((member) =>
    (member.tasks || []).map((task) => ({ task, memberId: member.id, memberName: member.name })),
  ),
);
const searchMembers = computed(() =>
  (props.members || []).map((member) => ({ id: member.id, name: member.name })),
);

async function renameChain({ employeeId, taskId, chainTitle }) {
  if (!props.api || !props.groupId || !employeeId || !taskId) return false;
  await props.api(
    `/groups/${encodeURIComponent(props.groupId)}/tasks/${encodeURIComponent(employeeId)}/${encodeURIComponent(taskId)}`,
    "POST",
    { action: "rename_chain", chainTitle },
  );
  emit("refresh-work");
  return true;
}

async function searchRemote(q, status, memberId) {
  if (!props.api || !props.groupId) return null;
  const params = new URLSearchParams({ q, status: status || "all" });
  if (memberId) params.set("memberId", memberId);
  return await props.api(`/groups/${encodeURIComponent(props.groupId)}/tasks/search?${params.toString()}`);
}

function selectFromSearch(hit) {
  searchOpen.value = false;
  const memberId =
    hit.memberId ||
    (props.members || []).find((m) => (m.tasks || []).some((t) => t.id === hit.taskId))?.id ||
    props.members?.[0]?.id;
  if (!memberId || !hit.taskId) return;
  emit("select-task", {
    employeeId: memberId,
    taskId: hit.taskId,
    title: taskDisplayTitle(hit.task || { id: hit.taskId, title: hit.title }),
  });
}

function onKeydown(event) {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
    event.preventDefault();
    searchOpen.value = !searchOpen.value;
    return;
  }
  if (event.key !== "Escape") return;
  if (searchOpen.value) return;
  if (typeof document !== "undefined") {
    if (document.querySelector(".town-task-backdrop, .vega-lightbox, .rename-chain-card")) return;
    const tag = event.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable) return;
  }
  event.preventDefault();
  event.stopPropagation();
  emit("close");
}

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <div
    class="town-map-backdrop"
    :class="{ fullscreen }"
    :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'"
    role="presentation"
    @click.self="emit('close')"
  >
    <section
      class="town-map-modal"
      :class="{ fullscreen, 'is-star': kind === 'star' }"
      role="dialog"
      aria-modal="true"
      :aria-label="headerTitle"
    >
      <header class="map-modal-head">
        <div class="map-modal-title">
          <h2 class="truncate">{{ headerTitle }}</h2>
          <span class="map-modal-hint hide-sm">点击任务城池查看详情 · 点击市民治所飞回小镇对话</span>
        </div>

        <div class="map-modal-controls">
          <div class="kind-switch" role="tablist" aria-label="战略图谱视图切换">
            <button
              type="button"
              role="tab"
              class="kind-pill"
              :class="{ active: kind === 'territory' }"
              :aria-selected="kind === 'territory'"
              @click="kind = 'territory'"
            >
              🗺️ 疆域沙盘
            </button>
            <button
              type="button"
              role="tab"
              class="kind-pill"
              :class="{ active: kind === 'star' }"
              :aria-selected="kind === 'star'"
              @click="kind = 'star'"
            >
              ✨ 群星星图
            </button>
          </div>

          <button
            type="button"
            class="head-btn"
            title="搜索任务与内容 (Ctrl+K)"
            aria-label="搜索任务"
            @click="searchOpen = true"
          >
            <Icon name="search" :size="14" />
          </button>

          <button
            type="button"
            class="head-btn"
            :title="fullscreen ? '退出全屏' : '全屏展开'"
            :aria-label="fullscreen ? '退出全屏' : '全屏展开'"
            @click="fullscreen = !fullscreen"
          >
            <Icon name="maximize" :size="14" />
            <span class="hide-sm">{{ fullscreen ? "还原" : "全屏" }}</span>
          </button>

          <button
            type="button"
            class="head-btn close-btn"
            aria-label="返回像素小镇"
            title="返回小镇 (Esc)"
            @click="emit('close')"
          >
            <Icon name="close" :size="15" />
          </button>
        </div>
      </header>

      <div class="map-modal-stage">
        <template v-if="territoryMounted">
          <div v-show="kind === 'territory'" class="map-pane">
            <GroupTerritoryMap
              :group="group"
              :members="members"
              :loading="loading"
              :focused-bot-id="focusedBotId"
              :fullscreen="fullscreen"
              :active="kind === 'territory'"
              :rename-chain="renameChain"
              @select-task="emit('select-task', $event)"
              @select-bot="emit('select-bot', $event)"
              @toggle-fullscreen="fullscreen = !fullscreen"
              @open-search="searchOpen = true"
              @close="emit('close')"
            />
          </div>
        </template>

        <template v-if="starMounted">
          <div v-show="kind === 'star'" class="map-pane">
            <GroupStarMap
              :group="group"
              :members="members"
              :loading="loading"
              :focused-bot-id="focusedBotId"
              :fullscreen="fullscreen"
              :active="kind === 'star'"
              :rename-chain="renameChain"
              @select-task="emit('select-task', $event)"
              @select-bot="emit('select-bot', $event)"
              @toggle-fullscreen="fullscreen = !fullscreen"
              @open-search="searchOpen = true"
              @close="emit('close')"
            />
          </div>
        </template>
      </div>
    </section>

    <TaskSearchModal
      v-if="searchOpen"
      :open="searchOpen"
      :entries="searchEntries"
      :members="searchMembers"
      :search-remote="api && groupId ? searchRemote : undefined"
      initial-filter="all"
      @close="searchOpen = false"
      @select="selectFromSearch"
    />
  </div>
</template>

<style scoped>
.town-map-backdrop {
  position: fixed;
  inset: 0;
  z-index: 54;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(20, 16, 28, 0.56);
  backdrop-filter: blur(6px);
}
.town-map-backdrop.fullscreen {
  padding: 0;
}
.town-map-modal {
  display: flex;
  flex-direction: column;
  width: min(1340px, 100%);
  height: min(88vh, 860px);
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border: 1px solid rgba(168, 128, 86, 0.36);
  border-radius: 16px;
  background: var(--surface, #fffaf0);
  color: var(--text, #2a1d28);
  box-shadow: 0 24px 64px rgba(18, 12, 26, 0.38);
}
.town-map-modal.fullscreen {
  width: 100%;
  height: 100%;
  border: 0;
  border-radius: 0;
}
.town-map-modal.is-star {
  background: #070b16;
  border-color: rgba(130, 162, 224, 0.28);
}
.map-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  min-height: 46px;
  padding: 6px 12px 6px 16px;
  border-bottom: 1px solid rgba(168, 128, 86, 0.24);
  background: rgba(255, 250, 240, 0.92);
  color: #2a1d28;
}
.town-map-modal.is-star .map-modal-head,
[data-town-theme="dark"] .map-modal-head {
  background: rgba(22, 19, 32, 0.92);
  border-bottom-color: rgba(214, 174, 122, 0.18);
  color: #f6ead4;
}
.map-modal-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}
.map-modal-title h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.01em;
}
.map-modal-hint {
  font-size: 11.5px;
  color: #7c6452;
  white-space: nowrap;
}
.town-map-modal.is-star .map-modal-hint,
[data-town-theme="dark"] .map-modal-hint {
  color: rgba(235, 222, 200, 0.62);
}
.map-modal-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.kind-switch {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid rgba(168, 128, 86, 0.28);
  border-radius: 999px;
  background: rgba(243, 227, 198, 0.48);
}
.town-map-modal.is-star .kind-switch,
[data-town-theme="dark"] .kind-switch {
  border-color: rgba(214, 174, 122, 0.22);
  background: rgba(255, 255, 255, 0.06);
}
.kind-pill {
  min-height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 12px;
  font-weight: 600;
  opacity: 0.78;
  transition: background 0.15s ease, opacity 0.15s ease;
}
.kind-pill:hover {
  opacity: 1;
}
.kind-pill.active {
  opacity: 1;
  background: #fff;
  color: #2a1d28;
  box-shadow: 0 1px 4px rgba(42, 29, 40, 0.12);
}
.town-map-modal.is-star .kind-pill.active,
[data-town-theme="dark"] .kind-pill.active {
  background: rgba(255, 217, 114, 0.18);
  color: #ffe399;
  box-shadow: inset 0 0 0 1px rgba(255, 217, 114, 0.32);
}
.head-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0 8px;
  border: 1px solid rgba(168, 128, 86, 0.28);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.7);
  color: inherit;
  font-size: 12px;
  font-weight: 600;
}
.head-btn:hover {
  background: rgba(255, 243, 214, 0.92);
}
.town-map-modal.is-star .head-btn,
[data-town-theme="dark"] .head-btn {
  border-color: rgba(214, 174, 122, 0.22);
  background: rgba(255, 255, 255, 0.06);
  color: #f6ead4;
}
.town-map-modal.is-star .head-btn:hover,
[data-town-theme="dark"] .head-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}
.close-btn {
  padding: 0;
  width: 30px;
}
.map-modal-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
.map-pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  min-height: 0;
}
@media (max-width: 767px) {
  .town-map-backdrop {
    padding: 0;
  }
  .town-map-modal {
    width: 100%;
    height: 100%;
    border: 0;
    border-radius: 0;
  }
  .hide-sm {
    display: none;
  }
}
</style>

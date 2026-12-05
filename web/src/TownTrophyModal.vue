<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import Icon from "./Icon.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import {
  TOWN_TROPHY_ICONS,
  TOWN_TROPHY_ICON_LABELS,
  formatShortTownDate,
  loadTownAtlas,
  trophySpriteStyle,
} from "./town-ui.js";
import { taskDisplayTitle } from "./conversation.js";

const props = defineProps({
  api: Function,
  groupId: String,
  trophies: { type: Array, default: () => [] },
  employees: { type: Array, default: () => [] },
  workMembers: { type: Array, default: () => [] },
  atlasData: Object,
  readonly: Boolean,
});

const emit = defineEmits(["close", "open-task", "claimed", "notice"]);

const localAtlas = ref(props.atlasData || null);
const claimOpen = ref(false);
const selectedTaskKey = ref("");
const customTitle = ref("");
const customSubtitle = ref("");
const selectedIcon = ref("");
const claiming = ref(false);
const error = ref("");
const filterSource = ref("all"); // all | real_task | side_quest

const empMap = computed(() => new Map((props.employees || []).map((e) => [e.id, e])));
const claimedTaskIds = computed(() => new Set((props.trophies || []).map((t) => t.taskId).filter(Boolean)));

const completedTasks = computed(() => {
  const list = [];
  for (const member of props.workMembers || []) {
    for (const task of member.tasks || []) {
      if (task.status === "done" || task.status === "sealed") {
        list.push({
          key: `${member.id}:${task.id}`,
          taskId: task.id,
          employeeId: member.id,
          employeeName: member.name || empMap.value.get(member.id)?.name || "市民",
          title: taskDisplayTitle(task),
          finishedAt: task.finishedAt || task.updatedAt || task.createdAt || 0,
          claimed: claimedTaskIds.value.has(task.id),
        });
      }
    }
  }
  return list.sort((a, b) => b.finishedAt - a.finishedAt);
});

const claimableTasks = computed(() => completedTasks.value.filter((t) => !t.claimed));

const filteredTrophies = computed(() => {
  const rows = [...(props.trophies || [])].sort((a, b) => (b.earnedAt || 0) - (a.earnedAt || 0));
  if (filterSource.value === "all") return rows;
  return rows.filter((t) => t.source === filterSource.value);
});

function spriteStyle(icon) {
  return trophySpriteStyle(props.atlasData || localAtlas.value, icon, 48);
}

function smallSpriteStyle(icon) {
  return trophySpriteStyle(props.atlasData || localAtlas.value, icon, 28);
}

function sourceLabel(source) {
  if (source === "real_task") return "真实金单";
  if (source === "side_quest") return "微奇遇战利品";
  return "镇史纪念";
}

function openTrophy(trophy) {
  if (trophy.source === "real_task" && trophy.taskId) {
    const memberId = trophy.employeeIds?.[0]
      || completedTasks.value.find((t) => t.taskId === trophy.taskId)?.employeeId
      || (props.workMembers || []).find((m) => (m.tasks || []).some((t) => t.id === trophy.taskId))?.id;
    if (memberId) {
      emit("open-task", { employeeId: memberId, taskId: trophy.taskId, title: trophy.subtitle || trophy.title });
    }
  }
}

async function claimSelectedTask() {
  if (props.readonly || claiming.value) return;
  const chosen = claimableTasks.value.find((t) => t.key === selectedTaskKey.value);
  if (!chosen && !customTitle.value.trim()) {
    error.value = "请选择一项已完成任务，或输入纪念物名称";
    return;
  }
  claiming.value = true;
  error.value = "";
  try {
    const payload = chosen
      ? {
          taskId: chosen.taskId,
          ...(customTitle.value.trim() ? { title: customTitle.value.trim() } : {}),
          ...(customSubtitle.value.trim() ? { subtitle: customSubtitle.value.trim() } : {}),
          ...(selectedIcon.value ? { icon: selectedIcon.value } : {}),
        }
      : {
          title: customTitle.value.trim(),
          subtitle: customSubtitle.value.trim() || "凝结着织星镇并肩作战的回忆",
          icon: selectedIcon.value || "golden_scroll",
        };
    const trophy = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/trophies`, "POST", payload);
    customTitle.value = "";
    customSubtitle.value = "";
    selectedTaskKey.value = "";
    selectedIcon.value = "";
    claimOpen.value = false;
    emit("claimed", trophy);
    emit("notice", `已将「${trophy.title}」摆上镇史纪念架！`);
  } catch (e) {
    error.value = e?.message || "留念摆件保存失败";
  } finally {
    claiming.value = false;
  }
}

function onKeydown(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    emit("close");
  }
}

onMounted(() => {
  window.addEventListener("keydown", onKeydown, true);
  if (!localAtlas.value) {
    void loadTownAtlas().then((res) => { if (res?.data) localAtlas.value = res.data; });
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown, true);
});
</script>

<template>
  <div class="town-modal-backdrop" role="presentation" @click.self="emit('close')">
    <section class="town-modal trophy-modal" role="dialog" aria-modal="true" aria-label="镇史实物纪念陈列架">
      <header class="trophy-head">
        <div class="trophy-title-wrap">
          <span class="trophy-emblem" aria-hidden="true">🏆</span>
          <div>
            <h2>镇史实物纪念陈列架</h2>
            <p>每一件真实金单与奇遇战利品，都会凝结成永久像素陈设点缀小镇；点击金单摆件可一键复盘历史产物。</p>
          </div>
        </div>
        <button type="button" class="wood-icon-btn" aria-label="关闭镇史架" title="关闭 (Esc)" @click="emit('close')">
          <Icon name="close" :size="16" />
        </button>
      </header>

      <div class="trophy-toolbar">
        <div class="filter-pills" role="tablist" aria-label="纪念物筛选">
          <button type="button" class="pill-btn" :class="{ active: filterSource === 'all' }" @click="filterSource = 'all'">
            全部 ({{ trophies.length }})
          </button>
          <button type="button" class="pill-btn" :class="{ active: filterSource === 'real_task' }" @click="filterSource = 'real_task'">
            📜 真实金单 ({{ trophies.filter((t) => t.source === 'real_task').length }})
          </button>
          <button type="button" class="pill-btn" :class="{ active: filterSource === 'side_quest' }" @click="filterSource = 'side_quest'">
            🧭 微奇遇 ({{ trophies.filter((t) => t.source === 'side_quest').length }})
          </button>
        </div>
        <button
          v-if="!readonly"
          type="button"
          class="claim-toggle-btn"
          :class="{ open: claimOpen }"
          @click="claimOpen = !claimOpen"
        >
          <Icon :name="claimOpen ? 'close' : 'plus'" :size="14" />
          <span>{{ claimOpen ? "收起留念表单" : "新增留念入架" }}</span>
        </button>
      </div>

      <p v-if="error" class="parchment-error" role="alert">{{ error }}</p>

      <form v-if="claimOpen && !readonly" class="claim-panel" @submit.prevent="claimSelectedTask">
        <div class="claim-grid">
          <label class="claim-field">
            <span>选择已完成的真实任务（自动匹配像素纪念物与复盘锚点）</span>
            <select v-model="selectedTaskKey">
              <option value="">— 手动创建自由纪念物，或从下方选一项真实任务 —</option>
              <option v-for="t in claimableTasks" :key="t.key" :value="t.key">
                [{{ t.employeeName }}] {{ t.title }}
              </option>
            </select>
          </label>
          <div class="claim-row-2">
            <label class="claim-field">
              <span>摆件铭牌（选填，留空自动命名）</span>
              <input v-model="customTitle" maxlength="28" placeholder="例如：通宵攻关台灯、502 捉虫瓶" />
            </label>
            <label class="claim-field">
              <span>简短题记（选填）</span>
              <input v-model="customSubtitle" maxlength="64" placeholder="记录那一刻的高光回忆…" />
            </label>
          </div>
          <div class="icon-picker">
            <span class="picker-label">摆件样式（留空按任务类型自动挑选）</span>
            <div class="icon-picker-grid">
              <button
                type="button"
                class="icon-opt"
                :class="{ active: selectedIcon === '' }"
                @click="selectedIcon = ''"
              >
                <span class="auto-badge">✨</span>
                <small>自动</small>
              </button>
              <button
                v-for="iconId in TOWN_TROPHY_ICONS"
                :key="iconId"
                type="button"
                class="icon-opt"
                :class="{ active: selectedIcon === iconId }"
                :title="TOWN_TROPHY_ICON_LABELS[iconId]"
                @click="selectedIcon = iconId"
              >
                <span v-if="smallSpriteStyle(iconId)" class="pixel-sprite" :style="smallSpriteStyle(iconId)"></span>
                <span v-else class="auto-badge">🏅</span>
                <small>{{ TOWN_TROPHY_ICON_LABELS[iconId] }}</small>
              </button>
            </div>
          </div>
        </div>
        <div class="claim-actions">
          <button type="button" class="wood-ghost-btn" @click="claimOpen = false">取消</button>
          <button type="submit" class="terra-btn" :disabled="claiming">
            {{ claiming ? "正在镌刻上架…" : "🏆 郑重摆上镇史架" }}
          </button>
        </div>
      </form>

      <div class="shelf-scroll">
        <div v-if="!filteredTrophies.length" class="shelf-empty">
          <div class="empty-plaque">
            <span class="empty-icon">🪵</span>
            <strong>陈列架还空着呢</strong>
            <p>完成一项公会真实金单并点击「留念入镇史架」，或发一张小镇微奇遇单带回趣味战利品吧！</p>
          </div>
        </div>

        <div v-else class="shelf-grid">
          <article
            v-for="trophy in filteredTrophies"
            :key="trophy.id"
            class="trophy-card"
            :class="{ clickable: trophy.source === 'real_task' && !!trophy.taskId }"
            :tabindex="trophy.source === 'real_task' && trophy.taskId ? 0 : undefined"
            @click="openTrophy(trophy)"
            @keydown.enter="openTrophy(trophy)"
          >
            <div class="pedestal">
              <div class="pedestal-glow" aria-hidden="true"></div>
              <span
                v-if="spriteStyle(trophy.icon)"
                class="trophy-sprite"
                :style="spriteStyle(trophy.icon)"
                role="img"
                :aria-label="TOWN_TROPHY_ICON_LABELS[trophy.icon] || trophy.title"
              ></span>
              <span v-else class="trophy-sprite-fallback" aria-hidden="true">🏆</span>
              <div class="pedestal-base" aria-hidden="true"></div>
            </div>

            <div class="trophy-meta">
              <div class="trophy-badges">
                <span class="source-tag" :class="'src-' + trophy.source">{{ sourceLabel(trophy.source) }}</span>
                <span v-if="trophy.flavorTag" class="flavor-tag">{{ trophy.flavorTag }}</span>
              </div>
              <h3 class="trophy-name">{{ trophy.title }}</h3>
              <p class="trophy-sub">{{ trophy.subtitle }}</p>
              <div class="trophy-foot">
                <div class="trophy-actors">
                  <span
                    v-for="eid in (trophy.employeeIds || []).slice(0, 4)"
                    :key="eid"
                    class="actor-chip"
                    :title="empMap.get(eid)?.name || '镇友'"
                  >
                    <span class="actor-ava">
                      <EmployeeAvatar :employee-id="eid" :name="empMap.get(eid)?.name || ''" :avatar="empMap.get(eid)?.avatar || ''" />
                    </span>
                    <span>{{ empMap.get(eid)?.name || "市民" }}</span>
                  </span>
                </div>
                <time class="trophy-date">{{ formatShortTownDate(trophy.earnedAt) }}</time>
              </div>
              <div v-if="trophy.source === 'real_task' && trophy.taskId" class="review-cue">
                <span>点击直达历史任务复盘</span>
                <Icon name="right" :size="12" />
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.town-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 18px;
  background: rgba(30, 20, 31, 0.56);
  backdrop-filter: blur(2px);
}
.trophy-modal {
  display: flex;
  flex-direction: column;
  width: min(860px, 100%);
  max-height: min(86vh, 760px);
  overflow: hidden;
  border: 3px solid #2a1d28;
  border-radius: 14px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: 0 12px 0 #78472b, 0 22px 46px rgba(30, 20, 31, 0.48), inset 0 0 0 3px #e6b97a;
}
.trophy-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 14px;
  border-bottom: 2px solid #c78f52;
  background: linear-gradient(180deg, #a46a3a 0%, #78472b 100%);
  color: #fff7e6;
}
.trophy-title-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}
.trophy-emblem {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: #ffd972;
  box-shadow: 0 3px 0 #2a1d28;
  font-size: 22px;
  flex: none;
}
.trophy-head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 800;
  letter-spacing: 0.02em;
  color: #fff9d6;
}
.trophy-head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #f3e3c6;
  line-height: 1.45;
}
.wood-icon-btn {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #f3e3c6;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
}
.wood-icon-btn:hover {
  background: #fff9d6;
}
.trophy-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 18px;
  border-bottom: 2px dashed #d9c2a0;
  background: #f3e3c6;
}
.filter-pills {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pill-btn {
  min-height: 28px;
  padding: 0 11px;
  border: 2px solid #c78f52;
  border-radius: 999px;
  background: #fff7e6;
  color: #5c3a23;
  font-size: 12px;
  font-weight: 700;
}
.pill-btn.active {
  border-color: #2a1d28;
  background: #e87a58;
  color: #fff7e6;
  box-shadow: 0 2px 0 #2a1d28;
}
.claim-toggle-btn {
  min-height: 30px;
  padding: 0 12px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #ffd972;
  color: #2a1d28;
  font-size: 12px;
  font-weight: 800;
  box-shadow: 0 2px 0 #2a1d28;
}
.claim-toggle-btn:hover {
  background: #fff1a8;
}
.parchment-error {
  margin: 10px 18px 0;
  padding: 8px 12px;
  border: 2px solid #9a3730;
  border-radius: 8px;
  background: #fdeceb;
  color: #9a3730;
  font-size: 12px;
  font-weight: 600;
}
.claim-panel {
  margin: 12px 18px 0;
  padding: 14px;
  border: 2px solid #78472b;
  border-radius: 10px;
  background: #f3e3c6;
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.5);
}
.claim-grid {
  display: grid;
  gap: 10px;
}
.claim-row-2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.claim-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  color: #5c3a23;
  font-size: 12px;
  font-weight: 700;
}
.claim-field input,
.claim-field select {
  border: 2px solid #c78f52;
  border-radius: 8px;
  background: #fff7e6;
  color: #2a1d28;
}
.picker-label {
  display: block;
  margin-bottom: 6px;
  color: #5c3a23;
  font-size: 12px;
  font-weight: 700;
}
.icon-picker-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 6px;
}
.icon-opt {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 6px 4px;
  border: 2px solid #d9c2a0;
  border-radius: 8px;
  background: #fff7e6;
  color: #5c3a23;
}
.icon-opt.active {
  border-color: #2a1d28;
  background: #ffd972;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
}
.icon-opt small {
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}
.auto-badge {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  font-size: 16px;
}
.pixel-sprite {
  display: inline-block;
  image-rendering: pixelated;
}
.claim-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}
.wood-ghost-btn {
  min-height: 32px;
  padding: 0 12px;
  border: 2px solid #c78f52;
  border-radius: 8px;
  background: #fff7e6;
  color: #5c3a23;
  font-weight: 700;
}
.terra-btn {
  min-height: 32px;
  padding: 0 14px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #e87a58;
  color: #fff7e6;
  font-weight: 800;
  box-shadow: 0 2px 0 #2a1d28;
}
.terra-btn:hover:not(:disabled) {
  background: #c9543e;
  color: #fff7e6;
}
.shelf-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 18px 20px;
  background:
    repeating-linear-gradient(
      180deg,
      rgba(199, 143, 82, 0.08) 0px,
      rgba(199, 143, 82, 0.08) 2px,
      transparent 2px,
      transparent 32px
    ),
    #fff7e6;
}
.shelf-empty {
  display: grid;
  place-items: center;
  padding: 36px 16px;
}
.empty-plaque {
  display: grid;
  justify-items: center;
  gap: 6px;
  max-width: 380px;
  padding: 22px 24px;
  border: 2px dashed #c78f52;
  border-radius: 12px;
  background: #f3e3c6;
  text-align: center;
}
.empty-icon {
  font-size: 30px;
}
.empty-plaque strong {
  font-size: 14px;
  color: #2a1d28;
}
.empty-plaque p {
  font-size: 12px;
  color: #6b4e38;
  line-height: 1.55;
}
.shelf-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
  gap: 14px;
}
.trophy-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border: 2px solid #78472b;
  border-radius: 12px;
  background: linear-gradient(180deg, #fffaf0 0%, #f3e3c6 100%);
  box-shadow: 0 4px 0 #c78f52;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}
.trophy-card.clickable {
  cursor: pointer;
}
.trophy-card.clickable:hover {
  transform: translateY(-2px);
  border-color: #2a1d28;
  box-shadow: 0 6px 0 #78472b;
}
.pedestal {
  position: relative;
  display: grid;
  place-items: center;
  height: 82px;
  border: 2px solid #c78f52;
  border-radius: 10px;
  background: radial-gradient(circle at 50% 44%, #fff9d6 0%, #f0dfc0 62%, #d9c2a0 100%);
  overflow: hidden;
}
.pedestal-glow {
  position: absolute;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 217, 114, 0.72) 0%, transparent 72%);
}
.trophy-sprite {
  position: relative;
  z-index: 2;
  display: block;
  filter: drop-shadow(0 3px 0 rgba(42, 29, 40, 0.25));
}
.trophy-sprite-fallback {
  position: relative;
  z-index: 2;
  font-size: 36px;
}
.pedestal-base {
  position: absolute;
  bottom: 6px;
  width: 68px;
  height: 10px;
  border: 2px solid #2a1d28;
  border-radius: 4px;
  background: linear-gradient(180deg, #c9543e 0%, #9a3730 100%);
}
.trophy-meta {
  display: flex;
  flex-direction: column;
  gap: 5px;
  flex: 1;
}
.trophy-badges {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.source-tag {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 800;
  border: 1.5px solid #2a1d28;
}
.source-tag.src-real_task {
  background: #ffd972;
  color: #2a1d28;
}
.source-tag.src-side_quest {
  background: #9bc27c;
  color: #2a1d28;
}
.source-tag.src-world_event {
  background: #f6b4c8;
  color: #2a1d28;
}
.flavor-tag {
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(120, 71, 43, 0.12);
  color: #78472b;
  font-size: 10.5px;
  font-weight: 700;
}
.trophy-name {
  margin: 0;
  font-size: 14px;
  font-weight: 800;
  color: #2a1d28;
}
.trophy-sub {
  margin: 0;
  font-size: 12px;
  color: #5c4232;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.trophy-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: auto;
  padding-top: 6px;
  border-top: 1px dashed #d9c2a0;
}
.trophy-actors {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.actor-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 6px 1px 2px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid #d9c2a0;
  font-size: 11px;
  color: #442e3c;
}
.actor-ava {
  display: inline-grid;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  overflow: hidden;
}
.trophy-date {
  font-size: 10.5px;
  color: #8c6a52;
  white-space: nowrap;
}
.review-cue {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  font-size: 11px;
  font-weight: 700;
  color: #c9543e;
}

/* Harmonious Dark Lantern-Wood Theme */
:global(:root[data-theme="ink-dark"]) .trophy-modal {
  background: #241b26;
  color: #f6ead4;
  border-color: #c78f52;
  box-shadow: 0 12px 0 #4d2e1e, 0 22px 48px rgba(0, 0, 0, 0.65), inset 0 0 0 2px #6b462b;
}
:global(:root[data-theme="ink-dark"]) .trophy-toolbar {
  background: #2d2230;
  border-bottom-color: #5c3c28;
}
:global(:root[data-theme="ink-dark"]) .pill-btn {
  background: #241b26;
  border-color: #78472b;
  color: #e6cba8;
}
:global(:root[data-theme="ink-dark"]) .pill-btn.active {
  background: #e87a58;
  border-color: #ffd972;
  color: #1e141f;
}
:global(:root[data-theme="ink-dark"]) .claim-panel {
  background: #2e2230;
  border-color: #8c5a37;
}
:global(:root[data-theme="ink-dark"]) .claim-field,
:global(:root[data-theme="ink-dark"]) .picker-label {
  color: #f0d7b5;
}
:global(:root[data-theme="ink-dark"]) .claim-field input,
:global(:root[data-theme="ink-dark"]) .claim-field select,
:global(:root[data-theme="ink-dark"]) .icon-opt {
  background: #1d1520;
  border-color: #78472b;
  color: #f6ead4;
}
:global(:root[data-theme="ink-dark"]) .icon-opt.active {
  background: #ffd972;
  color: #2a1d28;
}
:global(:root[data-theme="ink-dark"]) .shelf-scroll {
  background: #1f1722;
}
:global(:root[data-theme="ink-dark"]) .empty-plaque {
  background: #2c212f;
  border-color: #78472b;
}
:global(:root[data-theme="ink-dark"]) .empty-plaque strong {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .empty-plaque p {
  color: #cbb59c;
}
:global(:root[data-theme="ink-dark"]) .trophy-card {
  background: linear-gradient(180deg, #2d2230 0%, #241b26 100%);
  border-color: #8c5a37;
  box-shadow: 0 4px 0 #4d2e1e;
}
:global(:root[data-theme="ink-dark"]) .pedestal {
  background: radial-gradient(circle at 50% 44%, #443348 0%, #2a1f2e 70%, #1d1520 100%);
  border-color: #78472b;
}
:global(:root[data-theme="ink-dark"]) .trophy-name {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .trophy-sub {
  color: #d6c2a8;
}
:global(:root[data-theme="ink-dark"]) .actor-chip {
  background: #1d1520;
  border-color: #6b462b;
  color: #ebd5b7;
}
:global(:root[data-theme="ink-dark"]) .flavor-tag {
  background: rgba(255, 217, 114, 0.14);
  color: #ffd972;
}
:global(:root[data-theme="ink-dark"]) .review-cue {
  color: #ff9c7a;
}

@media (max-width: 640px) {
  .claim-row-2 {
    grid-template-columns: 1fr;
  }
}
</style>

<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Icon from "./Icon.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import { theme } from "./theme.js";
import {
  SIDE_QUEST_PRESETS,
  TOWN_EMOTE_GLYPHS,
  formatRelativeAge,
  getZoneLabel,
} from "./town-ui.js";
import { taskDisplayTitle } from "./conversation.js";
import { taskLabel, taskTone, needsAttention, isEnded } from "./task-status";

const props = defineProps({
  api: Function,
  groupId: String,
  employees: { type: Array, default: () => [] },
  workMembers: { type: Array, default: () => [] },
  sideQuests: { type: Array, default: () => [] },
  trophies: { type: Array, default: () => [] },
  latestBoardReactions: Object,
  initialTrack: { type: String, default: "gold" }, // "gold" | "side"
  initialAssigneeIds: { type: Array, default: () => [] },
  initialPrompt: { type: String, default: "" },
  readonly: Boolean,
});

const emit = defineEmits([
  "close",
  "open-task",
  "posted",
  "side-quest-updated",
  "trophy-claimed",
  "notice",
]);

const track = ref(props.initialTrack === "side" ? "side" : "gold");
const boardText = ref(props.initialPrompt || "");
const selectedAssignees = ref([...(props.initialAssigneeIds || [])]);
const posting = ref(false);
const error = ref("");

// B-track Side Quest form
const selectedPreset = ref(0);
const customQuestOpen = ref(false);
const customQuestTitle = ref("");
const customQuestPremise = ref("");
const customQuestZone = ref("plaza");
const sideAssignees = ref([]);
const creatingQuest = ref(false);
const choosingQuestId = ref("");
const claimingTaskIds = ref(new Set());

watch(() => props.initialPrompt, (val) => {
  if (val) {
    boardText.value = val;
    track.value = "gold";
  }
});
watch(() => props.initialAssigneeIds, (ids) => {
  if (ids?.length) {
    selectedAssignees.value = [...ids];
    track.value = "gold";
  }
});

const empMap = computed(() => new Map((props.employees || []).map((e) => [e.id, e])));
const awakeEmployees = computed(() => (props.employees || []).filter((e) => !e.sleeping));
const claimedTaskIds = computed(() => new Set((props.trophies || []).map((t) => t.taskId).filter(Boolean)));

const allGroupTasks = computed(() => {
  const out = [];
  for (const member of props.workMembers || []) {
    for (const task of member.tasks || []) {
      out.push({
        ...task,
        employeeId: member.id,
        employeeName: member.name || empMap.value.get(member.id)?.name || "成员",
        employeeAvatar: member.avatar || empMap.value.get(member.id)?.avatar || "",
        displayTitle: taskDisplayTitle(task),
      });
    }
  }
  const rank = (t) => (needsAttention(t.status) ? 0 : !isEnded(t.status) ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b) || (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
});

const activeRealTasks = computed(() => allGroupTasks.value.filter((t) => !isEnded(t.status)));
const completedRealTasks = computed(() => allGroupTasks.value.filter((t) => t.status === "done" || t.status === "sealed").slice(0, 12));

const sortedSideQuests = computed(() => {
  const rows = [...(props.sideQuests || [])];
  const rank = (q) => (q.status === "awaiting_choice" ? 0 : q.status === "open" ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || (b.createdAt || 0) - (a.createdAt || 0));
});

const awaitingSideQuestCount = computed(() => (props.sideQuests || []).filter((q) => q.status === "awaiting_choice").length);
const urgentTaskCount = computed(() => activeRealTasks.value.filter((t) => needsAttention(t.status)).length);

function toggleAssignee(id) {
  selectedAssignees.value = selectedAssignees.value.includes(id)
    ? selectedAssignees.value.filter((x) => x !== id)
    : [...selectedAssignees.value, id];
}

function toggleSideAssignee(id) {
  if (sideAssignees.value.includes(id)) {
    sideAssignees.value = sideAssignees.value.filter((x) => x !== id);
  } else if (sideAssignees.value.length < 3) {
    sideAssignees.value = [...sideAssignees.value, id];
  }
}

async function submitGoldOrder() {
  if (props.readonly || posting.value || !boardText.value.trim()) return;
  posting.value = true;
  error.value = "";
  try {
    const payload = {
      text: boardText.value.trim(),
      ...(selectedAssignees.value.length ? { targetEmployeeIds: selectedAssignees.value } : {}),
    };
    const res = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/board-post`, "POST", payload);
    boardText.value = "";
    selectedAssignees.value = [];
    emit("posted", res);
    emit("notice", payload.targetEmployeeIds?.length ? "任务已直派给指定同事" : "任务已发布至看板，团队正自动认领");
  } catch (e) {
    error.value = e?.message || "发布任务失败";
  } finally {
    posting.value = false;
  }
}

async function submitSideQuest() {
  if (props.readonly || creatingQuest.value) return;
  creatingQuest.value = true;
  error.value = "";
  try {
    const payload = customQuestOpen.value && customQuestTitle.value.trim()
      ? {
          title: customQuestTitle.value.trim(),
          premise: customQuestPremise.value.trim() || undefined,
          zone: customQuestZone.value,
          ...(sideAssignees.value.length ? { assignedEmployeeIds: sideAssignees.value } : {}),
        }
      : {
          templateIndex: selectedPreset.value,
          ...(sideAssignees.value.length ? { assignedEmployeeIds: sideAssignees.value } : {}),
        };
    const quest = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/side-quests`, "POST", payload);
    customQuestTitle.value = "";
    customQuestPremise.value = "";
    sideAssignees.value = [];
    emit("side-quest-updated", quest);
    emit("notice", `已发起微奇遇「${quest.title}」，搭档正等待你的抉择`);
  } catch (e) {
    error.value = e?.message || "发起微奇遇失败";
  } finally {
    creatingQuest.value = false;
  }
}

async function chooseOption(quest, option) {
  if (props.readonly || choosingQuestId.value) return;
  choosingQuestId.value = `${quest.id}:${option}`;
  error.value = "";
  try {
    const res = await props.api(
      `/groups/${encodeURIComponent(props.groupId)}/town/side-quests/${encodeURIComponent(quest.id)}/choose`,
      "POST",
      { option },
    );
    if (res?.quest) emit("side-quest-updated", res.quest);
    if (res?.trophy) emit("trophy-claimed", res.trophy);
    emit("notice", res?.trophy ? `微奇遇圆满完成，摆件「${res.trophy.title}」已陈列上纪念架` : "微奇遇圆满收官");
  } catch (e) {
    error.value = e?.message || "微奇遇抉择提交失败";
  } finally {
    choosingQuestId.value = "";
  }
}

async function claimTaskTrophy(task) {
  if (props.readonly || claimedTaskIds.value.has(task.id) || claimingTaskIds.value.has(task.id)) return;
  const next = new Set(claimingTaskIds.value);
  next.add(task.id);
  claimingTaskIds.value = next;
  error.value = "";
  try {
    const trophy = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/trophies`, "POST", {
      taskId: task.id,
    });
    emit("trophy-claimed", trophy);
    emit("notice", `🏆 「${trophy.title}」已陈列进工作室纪念架`);
  } catch (e) {
    error.value = e?.message || "留念保存失败";
  } finally {
    const after = new Set(claimingTaskIds.value);
    after.delete(task.id);
    claimingTaskIds.value = after;
  }
}

function onBoardKeydown(e) {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
    e.preventDefault();
    void submitGoldOrder();
  }
}

function onGlobalKeydown(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    emit("close");
  }
}

onMounted(() => window.addEventListener("keydown", onGlobalKeydown, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onGlobalKeydown, true));
</script>

<template>
  <div class="town-modal-backdrop" :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'" role="presentation" @click.self="emit('close')">
    <section class="board-modal" role="dialog" aria-modal="true" aria-label="任务看板与微奇遇">
      <header class="board-header">
        <div class="board-title">
          <span class="board-emblem" aria-hidden="true">📋</span>
          <div>
            <h2>任务看板与微奇遇</h2>
            <p>A 轨发布真实交付任务并自动分单，B 轨随时发起零成本工作室微奇遇增进团队默契。</p>
          </div>
        </div>
        <button type="button" class="glass-close-btn" aria-label="关闭任务看板" title="关闭 (Esc)" @click="emit('close')">
          <Icon name="close" :size="15" />
        </button>
      </header>

      <nav class="track-tabs" role="tablist" aria-label="看板轨道切换">
        <button type="button" class="track-tab gold" :class="{ active: track === 'gold' }" @click="track = 'gold'">
          <span>📋 真实任务 (A 轨)</span>
          <span v-if="urgentTaskCount" class="tab-badge alert">{{ urgentTaskCount }} 待处理</span>
          <span v-else-if="activeRealTasks.length" class="tab-badge">{{ activeRealTasks.length }} 进行中</span>
        </button>
        <button type="button" class="track-tab side" :class="{ active: track === 'side' }" @click="track = 'side'">
          <span>🧭 工作室微奇遇 (B 轨)</span>
          <span v-if="awaitingSideQuestCount" class="tab-badge choice">{{ awaitingSideQuestCount }} 待抉择</span>
        </button>
      </nav>

      <p v-if="error" class="board-error" role="alert">{{ error }}</p>

      <div class="board-body">
        <!-- Live Board Reactions Strip -->
        <section v-if="latestBoardReactions?.items?.length" class="reactions-strip" aria-live="polite">
          <div class="reactions-head">
            <span>📌 看板认领实况</span>
            <small>{{ latestBoardReactions.phase === "routed" ? "分单完成" : "团队正在评估…" }} · {{ latestBoardReactions.promptExcerpt }}</small>
          </div>
          <div class="reactions-list">
            <div
              v-for="item in latestBoardReactions.items"
              :key="item.employeeId + '-' + item.stateVersion"
              class="reaction-chip"
              :class="{ picked: item.picked }"
            >
              <span class="reaction-emote" aria-hidden="true">{{ TOWN_EMOTE_GLYPHS[item.emote] || "✨" }}</span>
              <strong>{{ item.employeeName }}</strong>
              <span v-if="item.picked" class="picked-tag">已认领</span>
              <span v-if="item.comment" class="reaction-quote">「{{ item.comment }}」</span>
            </div>
          </div>
        </section>

        <!-- TRACK A: REAL TASKS -->
        <template v-if="track === 'gold'">
          <form v-if="!readonly" class="glass-composer" @submit.prevent="submitGoldOrder">
            <div class="composer-head">
              <h3>发布新任务</h3>
              <span class="route-hint">
                {{ selectedAssignees.length ? `直派模式：已指定 ${selectedAssignees.length} 位同事` : "默认：按群公告与智能路由自动分单" }}
              </span>
            </div>
            <textarea
              v-model="boardText"
              rows="3"
              maxlength="4000"
              placeholder="描述真实任务需求… 不选人将自动匹配最合适的同事；选中下方成员或 @名字 可零延迟直派（Ctrl+Enter 发布）"
              @keydown="onBoardKeydown"
            ></textarea>
            <div class="assignee-bar">
              <span class="assignee-label">指派成员：</span>
              <button
                type="button"
                class="chip-btn"
                :class="{ active: !selectedAssignees.length }"
                @click="selectedAssignees = []"
              >
                ✨ 自动分单
              </button>
              <button
                v-for="emp in awakeEmployees"
                :key="emp.id"
                type="button"
                class="chip-btn"
                :class="{ active: selectedAssignees.includes(emp.id) }"
                @click="toggleAssignee(emp.id)"
              >
                <span class="chip-ava"><EmployeeAvatar :employee-id="emp.id" :name="emp.name" :avatar="emp.avatar" /></span>
                <span>{{ emp.name }}</span>
              </button>
            </div>
            <div class="composer-foot">
              <small>同步写入群聊主时间线，所有认领与交付完整留存。</small>
              <button type="submit" class="primary-submit-btn" :disabled="posting || !boardText.trim()">
                {{ posting ? "正在发布…" : "发布任务" }}
              </button>
            </div>
          </form>

          <section class="quest-section">
            <h3 class="section-title">进行中与待处理 ({{ activeRealTasks.length }})</h3>
            <p v-if="!activeRealTasks.length" class="board-empty">当前没有正在执行的真实任务，随时在上方新建任务，或前往 B 轨发起一个轻松微奇遇。</p>
            <div v-else class="real-task-grid">
              <article
                v-for="task in activeRealTasks"
                :key="task.employeeId + ':' + task.id"
                class="task-slip"
                :class="{ urgent: needsAttention(task.status) }"
                @click="emit('open-task', { employeeId: task.employeeId, taskId: task.id, title: task.displayTitle })"
              >
                <div class="slip-top">
                  <span class="slip-actor">
                    <span class="chip-ava"><EmployeeAvatar :employee-id="task.employeeId" :name="task.employeeName" :avatar="task.employeeAvatar" /></span>
                    <strong>{{ task.employeeName }}</strong>
                  </span>
                  <span class="slip-status" :class="'tone-' + taskTone(task.status)">
                    <template v-if="needsAttention(task.status)">[!] </template>{{ taskLabel(task.status) }}
                  </span>
                </div>
                <p class="slip-title">{{ task.displayTitle }}</p>
                <div class="slip-foot">
                  <span>{{ formatRelativeAge(task.updatedAt || task.createdAt) }}</span>
                  <span class="slip-action">{{ needsAttention(task.status) ? "立即处理 →" : "查看详情 →" }}</span>
                </div>
              </article>
            </div>
          </section>

          <section v-if="completedRealTasks.length" class="quest-section">
            <h3 class="section-title">近期已完成（可一键留念入纪念架）</h3>
            <div class="done-list">
              <div v-for="task in completedRealTasks" :key="'done-' + task.employeeId + ':' + task.id" class="done-row">
                <button
                  type="button"
                  class="done-main"
                  @click="emit('open-task', { employeeId: task.employeeId, taskId: task.id, title: task.displayTitle })"
                >
                  <span class="chip-ava"><EmployeeAvatar :employee-id="task.employeeId" :name="task.employeeName" :avatar="task.employeeAvatar" /></span>
                  <span class="done-text truncate"><strong>{{ task.employeeName }}</strong> · {{ task.displayTitle }}</span>
                </button>
                <button
                  v-if="!readonly"
                  type="button"
                  class="trophy-claim-btn"
                  :class="{ claimed: claimedTaskIds.has(task.id) }"
                  :disabled="claimedTaskIds.has(task.id) || claimingTaskIds.has(task.id)"
                  @click="claimTaskTrophy(task)"
                >
                  {{ claimedTaskIds.has(task.id) ? "🏆 已入架" : claimingTaskIds.has(task.id) ? "镌刻中…" : "🏆 留念" }}
                </button>
              </div>
            </div>
          </section>
        </template>

        <!-- TRACK B: WHIMSICAL SIDE QUESTS -->
        <template v-else>
          <section v-if="!readonly" class="glass-composer">
            <div class="composer-head">
              <h3>发起工作室微奇遇（零真实成本 · 含幽默二选一）</h3>
              <button type="button" class="link-toggle" @click="customQuestOpen = !customQuestOpen">
                {{ customQuestOpen ? "← 选精选模板" : "✏️ 自定义脑洞" }}
              </button>
            </div>

            <div v-if="!customQuestOpen" class="preset-grid">
              <button
                v-for="p in SIDE_QUEST_PRESETS"
                :key="p.templateIndex"
                type="button"
                class="preset-card"
                :class="{ active: selectedPreset === p.templateIndex }"
                @click="selectedPreset = p.templateIndex"
              >
                <span class="preset-emoji" aria-hidden="true">{{ p.emoji }}</span>
                <div class="preset-copy">
                  <strong>{{ p.title }}</strong>
                  <small>{{ p.premise }}</small>
                </div>
              </button>
            </div>

            <div v-else class="custom-quest-form">
              <input v-model="customQuestTitle" maxlength="40" placeholder="奇遇标题，例如：寻找失踪的机械键盘 ESC 键帽" />
              <textarea v-model="customQuestPremise" rows="2" maxlength="120" placeholder="简短背景（选填）…"></textarea>
            </div>

            <div class="assignee-bar">
              <span class="assignee-label">结伴搭档（最多 3 人，留空自动组队）：</span>
              <button
                v-for="emp in awakeEmployees"
                :key="'sq-' + emp.id"
                type="button"
                class="chip-btn"
                :class="{ active: sideAssignees.includes(emp.id) }"
                @click="toggleSideAssignee(emp.id)"
              >
                <span class="chip-ava"><EmployeeAvatar :employee-id="emp.id" :name="emp.name" :avatar="emp.avatar" /></span>
                <span>{{ emp.name }}</span>
              </button>
            </div>

            <div class="composer-foot">
              <small>结算产出趣味战报、升温搭档关系，并带回一件摆件入工作室纪念架。</small>
              <button
                type="button"
                class="emerald-submit-btn"
                :disabled="creatingQuest || (customQuestOpen && !customQuestTitle.trim())"
                @click="submitSideQuest"
              >
                {{ creatingQuest ? "正在集结…" : "🧭 发起微奇遇" }}
              </button>
            </div>
          </section>

          <section class="quest-section">
            <h3 class="section-title">微奇遇档案 ({{ sortedSideQuests.length }})</h3>
            <p v-if="!sortedSideQuests.length" class="board-empty">还没有微奇遇记录，挑一个上面的趣味事件让同事们组队出发吧！</p>
            <div v-else class="side-quest-list">
              <article
                v-for="q in sortedSideQuests"
                :key="q.id"
                class="sq-card"
                :class="'sq-' + q.status"
              >
                <div class="sq-head">
                  <div class="sq-title-row">
                    <span class="sq-badge" :class="'st-' + q.status">
                      {{ q.status === "awaiting_choice" ? "⚡ 待你拍板" : q.status === "completed" ? "✅ 已完成" : "进行中" }}
                    </span>
                    <h4>{{ q.title }}</h4>
                  </div>
                  <span class="sq-zone">📍 {{ getZoneLabel(q.zone) }}</span>
                </div>
                <p class="sq-premise">{{ q.premise }}</p>
                <div class="sq-team">
                  <span>参与小队：</span>
                  <span v-for="eid in q.assignedEmployeeIds || []" :key="eid" class="team-pill">
                    {{ empMap.get(eid)?.name || "成员" }}
                  </span>
                </div>

                <!-- Interactive 1-step humorous binary choice -->
                <div v-if="q.status === 'awaiting_choice' && q.dilemma" class="dilemma-box">
                  <p class="dilemma-prompt">🎭 {{ q.dilemma.prompt }}</p>
                  <div class="dilemma-options">
                    <button
                      v-for="opt in q.dilemma.options"
                      :key="opt.id"
                      type="button"
                      class="choice-btn"
                      :disabled="readonly || !!choosingQuestId"
                      @click="chooseOption(q, opt.id)"
                    >
                      <strong>{{ opt.id.toUpperCase() }}. {{ opt.label }}</strong>
                      <small>{{ choosingQuestId === q.id + ':' + opt.id ? "正在结算…" : opt.hint }}</small>
                    </button>
                  </div>
                </div>

                <!-- Outcome report -->
                <div v-else-if="q.outcome" class="outcome-box">
                  <p class="outcome-story">📖 {{ q.outcome.story }}</p>
                  <div class="outcome-rewards">
                    <span v-if="q.outcome.bondSummary" class="reward-pill bond">💛 {{ q.outcome.bondSummary }}</span>
                    <span v-if="q.outcome.trophyTitle" class="reward-pill trophy">🏆 带回摆件：{{ q.outcome.trophyTitle }}</span>
                  </div>
                </div>
              </article>
            </div>
          </section>
        </template>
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
  background: rgba(15, 23, 42, 0.36);
  backdrop-filter: blur(10px);
}
.town-modal-backdrop[data-town-theme="dark"] {
  background: rgba(5, 8, 18, 0.64);
}
.board-modal {
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  max-height: min(88vh, 790px);
  overflow: hidden;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.94);
  color: #15181e;
  box-shadow: 0 24px 68px rgba(15, 23, 42, 0.2), 0 4px 16px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(22px) saturate(160%);
}
.board-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 14px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.86);
}
.board-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.board-emblem {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid rgba(40, 96, 225, 0.2);
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(235, 241, 255, 0.96) 0%, rgba(245, 248, 255, 0.98) 100%);
  font-size: 20px;
  flex: none;
}
.board-header h2 {
  margin: 0;
  font-size: 16.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #15181e;
}
.board-header p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #64748b;
}
.glass-close-btn {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.82);
  color: #475569;
}
.glass-close-btn:hover {
  background: #ffffff;
  color: #15181e;
}
.track-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 6px;
  margin: 12px 18px 0;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.04);
}
.track-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 35px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #525b6d;
  font-size: 13px;
  font-weight: 600;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}
.track-tab.gold.active {
  background: #ffffff;
  color: #1c4cbc;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
}
.track-tab.side.active {
  background: #ffffff;
  color: #15803d;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
}
.tab-badge {
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.07);
  color: #475569;
  font-size: 10.5px;
  font-weight: 600;
}
.tab-badge.alert {
  background: #dc2626;
  color: #ffffff;
}
.tab-badge.choice {
  background: rgba(217, 119, 6, 0.16);
  color: #b45309;
}
.board-error {
  margin: 10px 18px 0;
  padding: 8px 12px;
  border: 1px solid rgba(220, 38, 38, 0.3);
  border-radius: 10px;
  background: rgba(254, 242, 242, 0.92);
  color: #b91c1c;
  font-size: 12px;
  font-weight: 500;
}
.board-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 16px;
  padding: 14px 18px 20px;
}
.reactions-strip {
  padding: 11px 14px;
  border: 1px solid rgba(40, 96, 225, 0.18);
  border-radius: 13px;
  background: rgba(235, 241, 255, 0.55);
}
.reactions-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 7px;
  font-size: 12px;
  font-weight: 600;
  color: #1c4cbc;
}
.reactions-head small {
  font-weight: 500;
  color: #64748b;
}
.reactions-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.reaction-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: #ffffff;
  font-size: 12px;
  color: #15181e;
}
.reaction-chip.picked {
  border-color: rgba(40, 96, 225, 0.4);
  background: rgba(235, 241, 255, 0.92);
}
.picked-tag {
  padding: 1px 6px;
  border-radius: 999px;
  background: #2860e1;
  color: #ffffff;
  font-size: 10px;
  font-weight: 600;
}
.reaction-quote {
  color: #64748b;
}
.glass-composer {
  display: grid;
  gap: 10px;
  padding: 15px 16px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 14px;
  background: rgba(248, 250, 252, 0.85);
}
.composer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.composer-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: #15181e;
}
.route-hint {
  font-size: 11.5px;
  font-weight: 500;
  color: #64748b;
}
.glass-composer textarea,
.glass-composer input {
  width: 100%;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 10px;
  background: #ffffff;
  color: #15181e;
  font-size: 13px;
}
.assignee-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.assignee-label {
  font-size: 11.5px;
  font-weight: 600;
  color: #64748b;
}
.chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 2px 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: #ffffff;
  color: #334155;
  font-size: 12px;
  font-weight: 500;
}
.chip-btn.active {
  border-color: rgba(40, 96, 225, 0.42);
  background: rgba(235, 241, 255, 0.9);
  color: #1c4cbc;
  font-weight: 600;
}
.chip-ava {
  display: inline-grid;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  overflow: hidden;
  flex: none;
}
.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.composer-foot small {
  font-size: 11.5px;
  color: #64748b;
}
.primary-submit-btn {
  min-height: 34px;
  padding: 0 16px;
  border: 1px solid #2860e1;
  border-radius: 10px;
  background: #2860e1;
  color: #ffffff;
  font-weight: 600;
}
.primary-submit-btn:hover:not(:disabled) {
  background: #1f51c4;
  border-color: #1f51c4;
  color: #ffffff;
}
.emerald-submit-btn {
  min-height: 34px;
  padding: 0 16px;
  border: 1px solid #16834a;
  border-radius: 10px;
  background: #16834a;
  color: #ffffff;
  font-weight: 600;
}
.emerald-submit-btn:hover:not(:disabled) {
  background: #15803d;
  border-color: #15803d;
  color: #ffffff;
}
.link-toggle {
  min-height: 26px;
  padding: 0 9px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 8px;
  background: #ffffff;
  color: #334155;
  font-size: 11.5px;
  font-weight: 500;
}
.preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 8px;
}
.preset-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  background: #ffffff;
  text-align: left;
  white-space: normal;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.preset-card.active {
  border-color: rgba(22, 131, 74, 0.45);
  background: rgba(230, 245, 236, 0.65);
}
.preset-emoji {
  font-size: 20px;
  line-height: 1.1;
}
.preset-copy {
  display: grid;
  gap: 3px;
}
.preset-copy strong {
  font-size: 12.5px;
  font-weight: 600;
  color: #15181e;
}
.preset-copy small {
  font-size: 11px;
  color: #64748b;
  line-height: 1.45;
}
.custom-quest-form {
  display: grid;
  gap: 8px;
}
.quest-section {
  display: grid;
  gap: 9px;
}
.section-title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: #475569;
  letter-spacing: 0.01em;
}
.board-empty {
  padding: 20px 16px;
  border: 1px dashed rgba(15, 23, 42, 0.16);
  border-radius: 12px;
  background: rgba(248, 250, 252, 0.68);
  color: #64748b;
  font-size: 12px;
  text-align: center;
}
.real-task-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(244px, 1fr));
  gap: 10px;
}
.task-slip {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 13px;
  background: #ffffff;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
  cursor: pointer;
  transition: transform 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}
.task-slip:hover {
  transform: translateY(-2px);
  border-color: rgba(40, 96, 225, 0.34);
  box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08);
}
.task-slip.urgent {
  border-color: rgba(220, 38, 38, 0.34);
  background: rgba(254, 242, 242, 0.65);
}
.slip-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.slip-actor {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: #15181e;
}
.slip-status {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  background: rgba(15, 23, 42, 0.06);
  color: #475569;
}
.slip-status.tone-warn {
  background: #dc2626;
  color: #ffffff;
}
.slip-status.tone-info {
  background: rgba(40, 96, 225, 0.12);
  color: #1c4cbc;
}
.slip-status.tone-ok {
  background: rgba(22, 131, 74, 0.12);
  color: #15803d;
}
.slip-title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #15181e;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.slip-foot {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #64748b;
  margin-top: auto;
}
.slip-action {
  font-weight: 600;
  color: #2860e1;
}
.done-list {
  display: grid;
  gap: 6px;
}
.done-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 11px;
  background: #ffffff;
}
.done-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  min-height: 24px;
  justify-content: flex-start;
  color: #15181e;
  font-size: 12.5px;
}
.done-text {
  text-align: left;
}
.trophy-claim-btn {
  flex: none;
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(217, 119, 6, 0.28);
  border-radius: 8px;
  background: rgba(254, 243, 199, 0.72);
  color: #92400e;
  font-size: 11.5px;
  font-weight: 600;
}
.trophy-claim-btn.claimed {
  background: rgba(15, 23, 42, 0.05);
  color: #64748b;
  border-color: rgba(15, 23, 42, 0.08);
}
.side-quest-list {
  display: grid;
  gap: 10px;
}
.sq-card {
  display: grid;
  gap: 9px;
  padding: 14px 16px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}
.sq-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.sq-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.sq-title-row h4 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: #15181e;
}
.sq-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: rgba(15, 23, 42, 0.06);
  color: #475569;
}
.sq-badge.st-awaiting_choice {
  background: rgba(217, 119, 6, 0.14);
  color: #b45309;
}
.sq-badge.st-completed {
  background: rgba(22, 131, 74, 0.12);
  color: #15803d;
}
.sq-zone {
  font-size: 11.5px;
  font-weight: 500;
  color: #64748b;
}
.sq-premise {
  margin: 0;
  font-size: 12.5px;
  color: #475569;
  line-height: 1.55;
}
.sq-team {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 11.5px;
  color: #64748b;
}
.team-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(248, 250, 252, 0.9);
  border: 1px solid rgba(15, 23, 42, 0.08);
  color: #334155;
  font-weight: 500;
}
.dilemma-box {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px dashed rgba(217, 119, 6, 0.42);
  border-radius: 12px;
  background: rgba(255, 251, 235, 0.72);
}
.dilemma-prompt {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: #15181e;
}
.dilemma-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.choice-btn {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 10px 12px;
  border: 1px solid rgba(217, 119, 6, 0.3);
  border-radius: 10px;
  background: #ffffff;
  color: #15181e;
  text-align: left;
  white-space: normal;
  transition: border-color 0.14s ease, transform 0.14s ease, box-shadow 0.14s ease;
}
.choice-btn:hover:not(:disabled) {
  border-color: rgba(217, 119, 6, 0.65);
  box-shadow: 0 4px 14px rgba(217, 119, 6, 0.14);
  transform: translateY(-1px);
}
.choice-btn strong {
  font-size: 12.5px;
  font-weight: 600;
}
.choice-btn small {
  font-size: 11px;
  color: #64748b;
}
.outcome-box {
  display: grid;
  gap: 6px;
  padding: 11px 13px;
  border: 1px solid rgba(22, 131, 74, 0.24);
  border-radius: 11px;
  background: rgba(230, 245, 236, 0.62);
}
.outcome-story {
  margin: 0;
  font-size: 12.5px;
  color: #14532d;
  line-height: 1.55;
}
.outcome-rewards {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.reward-pill {
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.reward-pill.bond {
  background: rgba(217, 119, 6, 0.14);
  color: #92400e;
}
.reward-pill.trophy {
  background: rgba(40, 96, 225, 0.12);
  color: #1c4cbc;
}

/* Dark Glass Theme (ink-dark) */
[data-town-theme="dark"] .board-modal {
  background: rgba(18, 24, 41, 0.94);
  border-color: rgba(148, 174, 240, 0.18);
  color: #eef2ff;
  box-shadow: 0 28px 72px rgba(2, 5, 14, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.05);
}
[data-town-theme="dark"] .board-header {
  background: rgba(14, 19, 34, 0.88);
  border-bottom-color: rgba(148, 174, 240, 0.13);
}
[data-town-theme="dark"] .board-emblem {
  border-color: rgba(122, 162, 255, 0.3);
  background: rgba(122, 162, 255, 0.16);
}
[data-town-theme="dark"] .board-header h2,
[data-town-theme="dark"] .composer-head h3,
[data-town-theme="dark"] .slip-actor,
[data-town-theme="dark"] .slip-title,
[data-town-theme="dark"] .done-main,
[data-town-theme="dark"] .sq-title-row h4,
[data-town-theme="dark"] .dilemma-prompt,
[data-town-theme="dark"] .preset-copy strong {
  color: #eef2ff;
}
[data-town-theme="dark"] .board-header p,
[data-town-theme="dark"] .route-hint,
[data-town-theme="dark"] .assignee-label,
[data-town-theme="dark"] .composer-foot small,
[data-town-theme="dark"] .preset-copy small,
[data-town-theme="dark"] .sq-premise,
[data-town-theme="dark"] .sq-zone,
[data-town-theme="dark"] .sq-team,
[data-town-theme="dark"] .slip-foot,
[data-town-theme="dark"] .board-empty {
  color: #94a3c4;
}
[data-town-theme="dark"] .glass-close-btn,
[data-town-theme="dark"] .link-toggle {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(148, 174, 240, 0.16);
  color: #cbd5f0;
}
[data-town-theme="dark"] .track-tabs {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(148, 174, 240, 0.14);
}
[data-town-theme="dark"] .track-tab {
  color: #9aa6c4;
}
[data-town-theme="dark"] .track-tab.gold.active {
  background: rgba(122, 162, 255, 0.2);
  color: #dce7ff;
}
[data-town-theme="dark"] .track-tab.side.active {
  background: rgba(74, 222, 128, 0.18);
  color: #86efac;
}
[data-town-theme="dark"] .section-title {
  color: #b4c3e6;
}
[data-town-theme="dark"] .reactions-strip {
  background: rgba(40, 62, 114, 0.28);
  border-color: rgba(122, 162, 255, 0.24);
}
[data-town-theme="dark"] .reactions-head,
[data-town-theme="dark"] .slip-action {
  color: #7aa2ff;
}
[data-town-theme="dark"] .glass-composer,
[data-town-theme="dark"] .task-slip,
[data-town-theme="dark"] .sq-card,
[data-town-theme="dark"] .done-row,
[data-town-theme="dark"] .board-empty {
  background: rgba(26, 34, 56, 0.78);
  border-color: rgba(148, 174, 240, 0.14);
  color: #eef2ff;
}
[data-town-theme="dark"] .task-slip.urgent {
  background: rgba(220, 38, 38, 0.14);
  border-color: rgba(248, 113, 113, 0.36);
}
[data-town-theme="dark"] .glass-composer textarea,
[data-town-theme="dark"] .glass-composer input,
[data-town-theme="dark"] .preset-card,
[data-town-theme="dark"] .choice-btn {
  background: rgba(14, 19, 34, 0.86);
  border-color: rgba(148, 174, 240, 0.18);
  color: #eef2ff;
}
[data-town-theme="dark"] .preset-card.active {
  background: rgba(22, 131, 74, 0.2);
  border-color: rgba(74, 222, 128, 0.45);
}
[data-town-theme="dark"] .chip-btn,
[data-town-theme="dark"] .team-pill,
[data-town-theme="dark"] .reaction-chip {
  background: rgba(14, 19, 34, 0.78);
  border-color: rgba(148, 174, 240, 0.16);
  color: #cbd5f0;
}
[data-town-theme="dark"] .chip-btn.active,
[data-town-theme="dark"] .reaction-chip.picked {
  background: rgba(122, 162, 255, 0.2);
  border-color: rgba(122, 162, 255, 0.45);
  color: #dce7ff;
}
[data-town-theme="dark"] .trophy-claim-btn {
  background: rgba(245, 196, 105, 0.16);
  border-color: rgba(245, 196, 105, 0.34);
  color: #fde68a;
}
[data-town-theme="dark"] .dilemma-box {
  background: rgba(245, 196, 105, 0.08);
  border-color: rgba(245, 196, 105, 0.34);
}
[data-town-theme="dark"] .outcome-box {
  background: rgba(74, 222, 128, 0.1);
  border-color: rgba(74, 222, 128, 0.28);
}
[data-town-theme="dark"] .outcome-story {
  color: #bbf7d0;
}

@media (max-width: 640px) {
  .track-tabs,
  .dilemma-options {
    grid-template-columns: 1fr;
  }
}
</style>

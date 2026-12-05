<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Icon from "./Icon.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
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
        employeeName: member.name || empMap.value.get(member.id)?.name || "市民",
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
    emit("notice", payload.targetEmployeeIds?.length ? "已钉上金色直派悬赏单，指定市民正奔赴工坊！" : "已钉上金色悬赏单，市民们正围拢公告板自主接单！");
  } catch (e) {
    error.value = e?.message || "发布金色悬赏失败";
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
    emit("notice", `已贴出微奇遇「${quest.title}」，出征搭档正在等待你的抉择！`);
  } catch (e) {
    error.value = e?.message || "发布微奇遇失败";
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
    emit("notice", res?.trophy ? `奇遇凯旋！带回摆件「${res.trophy.title}」已入镇史架！` : "微奇遇圆满收官！");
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
    emit("notice", `🏆 「${trophy.title}」已陈列进镇史纪念架！`);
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
  <div class="town-modal-backdrop" role="presentation" @click.self="emit('close')">
    <section class="board-modal" role="dialog" aria-modal="true" aria-label="公会软木公告板">
      <header class="board-header">
        <div class="board-title">
          <span class="board-emblem" aria-hidden="true">📜</span>
          <div>
            <h2>织星公会 · 软木公告板</h2>
            <p>看板娘星璃值守：发金色真任务走群聊与旁白自动接单，闲暇时也可贴原木微奇遇单！</p>
          </div>
        </div>
        <button type="button" class="wood-close-btn" aria-label="关闭公告板" title="关闭 (Esc)" @click="emit('close')">
          <Icon name="close" :size="16" />
        </button>
      </header>

      <nav class="track-tabs" role="tablist" aria-label="委托轨道切换">
        <button type="button" class="track-tab gold" :class="{ active: track === 'gold' }" @click="track = 'gold'">
          <span>🏅 金色真实委托 (A 轨)</span>
          <span v-if="urgentTaskCount" class="tab-badge alert">{{ urgentTaskCount }} 急报</span>
          <span v-else-if="activeRealTasks.length" class="tab-badge">{{ activeRealTasks.length }} 进行中</span>
        </button>
        <button type="button" class="track-tab wood" :class="{ active: track === 'side' }" @click="track = 'side'">
          <span>🪵 原木微奇遇单 (B 轨)</span>
          <span v-if="awaitingSideQuestCount" class="tab-badge choice">{{ awaitingSideQuestCount }} 待抉择</span>
        </button>
      </nav>

      <p v-if="error" class="board-error" role="alert">{{ error }}</p>

      <div class="cork-body">
        <!-- Live Board Reactions Strip -->
        <section v-if="latestBoardReactions?.items?.length" class="reactions-strip" aria-live="polite">
          <div class="reactions-head">
            <span>📌 公告板前围观实况</span>
            <small>{{ latestBoardReactions.phase === "routed" ? "接单落定" : "正在围观评估…" }} · {{ latestBoardReactions.promptExcerpt }}</small>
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
              <span v-if="item.picked" class="picked-tag">已接单</span>
              <span v-if="item.comment" class="reaction-quote">「{{ item.comment }}」</span>
            </div>
          </div>
        </section>

        <!-- TRACK A: REAL GOLD TASKS -->
        <template v-if="track === 'gold'">
          <form v-if="!readonly" class="parchment-composer gold-card" @submit.prevent="submitGoldOrder">
            <div class="card-pin" aria-hidden="true"></div>
            <div class="composer-head">
              <h3>钉上新的金色悬赏单</h3>
              <span class="route-hint">
                {{ selectedAssignees.length ? `直派模式：已指定 ${selectedAssignees.length} 位市民` : "默认：群公告 + 旁白 (narrator) 自动路由接单" }}
              </span>
            </div>
            <textarea
              v-model="boardText"
              rows="3"
              maxlength="4000"
              placeholder="写下你的真实任务需求… 不选人将自动交给最合适的市民抢单；选中下方市民或使用 @名字 可零延迟直派（Ctrl+Enter 发布）"
              @keydown="onBoardKeydown"
            ></textarea>
            <div class="assignee-bar">
              <span class="assignee-label">指派人选（可选）：</span>
              <button
                type="button"
                class="chip-btn"
                :class="{ active: !selectedAssignees.length }"
                @click="selectedAssignees = []"
              >
                ✨ 旁白自动接单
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
              <small>同步写入群聊主时间线，所有接单与回报均完整留存。</small>
              <button type="submit" class="gold-submit-btn" :disabled="posting || !boardText.trim()">
                {{ posting ? "正在钉上公告板…" : "📌 钉上金色悬赏单" }}
              </button>
            </div>
          </form>

          <section class="quest-section">
            <h3 class="section-title">⚔️ 进行中与急报任务 ({{ activeRealTasks.length }})</h3>
            <p v-if="!activeRealTasks.length" class="cork-empty">当前没有正在执行的真实金单，随时钉上一张新悬赏，或者去隔壁 B 轨发个微奇遇乐一乐！</p>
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
                  <span class="slip-action">{{ needsAttention(task.status) ? "立即支援 →" : "查看详情 →" }}</span>
                </div>
              </article>
            </div>
          </section>

          <section v-if="completedRealTasks.length" class="quest-section">
            <h3 class="section-title">🎉 近期凯旋金单（可一键留念入镇史架）</h3>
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
                  {{ claimedTaskIds.has(task.id) ? "🏆 已入镇史架" : claimingTaskIds.has(task.id) ? "镌刻中…" : "🏆 留念" }}
                </button>
              </div>
            </div>
          </section>
        </template>

        <!-- TRACK B: WHIMSICAL SIDE QUESTS -->
        <template v-else>
          <section v-if="!readonly" class="parchment-composer wood-card">
            <div class="composer-head">
              <h3>贴一张小镇微奇遇单（零真实成本 · 含幽默二选一）</h3>
              <button type="button" class="link-toggle" @click="customQuestOpen = !customQuestOpen">
                {{ customQuestOpen ? "← 选精选趣闻模板" : "✏️ 自定义脑洞奇遇" }}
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
              <input v-model="customQuestTitle" maxlength="40" placeholder="奇遇标题，例如：帮铁匠找回会唱歌的扳手" />
              <textarea v-model="customQuestPremise" rows="2" maxlength="120" placeholder="简短背景（选填）…"></textarea>
            </div>

            <div class="assignee-bar">
              <span class="assignee-label">结伴出征（最多 3 人，留空自动组队）：</span>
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
              <small>结算产出趣味战报、升温搭档关系，并带回一件摆件入镇史架！</small>
              <button
                type="button"
                class="wood-submit-btn"
                :disabled="creatingQuest || (customQuestOpen && !customQuestTitle.trim())"
                @click="submitSideQuest"
              >
                {{ creatingQuest ? "正在集结出征…" : "🧭 贴出微奇遇单" }}
              </button>
            </div>
          </section>

          <section class="quest-section">
            <h3 class="section-title">🗺️ 小镇微奇遇档案 ({{ sortedSideQuests.length }})</h3>
            <p v-if="!sortedSideQuests.length" class="cork-empty">还没有微奇遇记录，挑一个上面的趣味委托让市民们组队出发吧！</p>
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
                      {{ q.status === "awaiting_choice" ? "⚡ 待你拍板" : q.status === "completed" ? "✅ 已凯旋" : "出征中" }}
                    </span>
                    <h4>{{ q.title }}</h4>
                  </div>
                  <span class="sq-zone">📍 {{ getZoneLabel(q.zone) }}</span>
                </div>
                <p class="sq-premise">{{ q.premise }}</p>
                <div class="sq-team">
                  <span>出征小队：</span>
                  <span v-for="eid in q.assignedEmployeeIds || []" :key="eid" class="team-pill">
                    {{ empMap.get(eid)?.name || "市民" }}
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
                      <small>{{ choosingQuestId === q.id + ':' + opt.id ? "正在演艺结算…" : opt.hint }}</small>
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
  background: rgba(30, 20, 31, 0.58);
  backdrop-filter: blur(2px);
}
.board-modal {
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  max-height: min(88vh, 790px);
  overflow: hidden;
  border: 3px solid #2a1d28;
  border-radius: 14px;
  background: #c78f52;
  color: #2a1d28;
  box-shadow: 0 12px 0 #78472b, 0 24px 48px rgba(30, 20, 31, 0.5), inset 0 0 0 4px #a46a3a;
}
.board-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 3px solid #2a1d28;
  background: linear-gradient(180deg, #9a3730 0%, #6b252a 100%);
  color: #fff7e6;
}
.board-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.board-emblem {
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
.board-header h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 900;
  color: #fff9d6;
}
.board-header p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #f3e3c6;
}
.wood-close-btn {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  min-height: 32px;
  padding: 0;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
}
.track-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 2px solid #78472b;
  background: #a46a3a;
}
.track-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 38px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: #f3e3c6;
  color: #5c3a23;
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 2px 0 #2a1d28;
}
.track-tab.gold.active {
  background: linear-gradient(180deg, #fff1a8 0%, #ffd972 100%);
  color: #2a1d28;
}
.track-tab.wood.active {
  background: linear-gradient(180deg, #c9e2a4 0%, #9bc27c 100%);
  color: #2a1d28;
}
.tab-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: #78472b;
  color: #fff7e6;
  font-size: 11px;
}
.tab-badge.alert {
  background: #e64848;
  color: #fff;
}
.tab-badge.choice {
  background: #e87a58;
  color: #fff;
}
.board-error {
  margin: 10px 16px 0;
  padding: 8px 12px;
  border: 2px solid #9a3730;
  border-radius: 8px;
  background: #fdeceb;
  color: #9a3730;
  font-size: 12px;
  font-weight: 700;
}
.cork-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 14px;
  padding: 14px 16px 18px;
  background:
    radial-gradient(rgba(120, 71, 43, 0.22) 1px, transparent 1px) 0 0 / 12px 12px,
    #d49b60;
}
.reactions-strip {
  padding: 10px 12px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: #fff9d6;
  box-shadow: 0 3px 0 #78472b;
}
.reactions-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
  font-size: 12px;
  font-weight: 800;
  color: #78472b;
}
.reactions-head small {
  font-weight: 600;
  color: #8c6a52;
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
  padding: 4px 9px;
  border: 1.5px solid #c78f52;
  border-radius: 999px;
  background: #fff7e6;
  font-size: 12px;
  color: #2a1d28;
}
.reaction-chip.picked {
  border-color: #2a1d28;
  background: #ffd972;
}
.picked-tag {
  padding: 0 5px;
  border-radius: 4px;
  background: #c9543e;
  color: #fff7e6;
  font-size: 10.5px;
  font-weight: 800;
}
.reaction-quote {
  color: #5c4232;
}
.parchment-composer {
  position: relative;
  display: grid;
  gap: 10px;
  padding: 14px 16px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: #fff7e6;
  box-shadow: 0 4px 0 #78472b;
}
.gold-card {
  background: linear-gradient(180deg, #fffcf2 0%, #fff4d8 100%);
}
.wood-card {
  background: linear-gradient(180deg, #fffaf0 0%, #f3e3c6 100%);
}
.card-pin {
  position: absolute;
  top: -7px;
  left: 50%;
  transform: translateX(-50%);
  width: 14px;
  height: 14px;
  border: 2px solid #2a1d28;
  border-radius: 50%;
  background: #e87a58;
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
  font-weight: 900;
  color: #2a1d28;
}
.route-hint {
  font-size: 11.5px;
  font-weight: 700;
  color: #a46a3a;
}
.parchment-composer textarea,
.parchment-composer input {
  width: 100%;
  border: 2px solid #c78f52;
  border-radius: 8px;
  background: #fffcf5;
  color: #2a1d28;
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
  font-weight: 700;
  color: #6b4e38;
}
.chip-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 28px;
  padding: 2px 9px;
  border: 1.5px solid #c78f52;
  border-radius: 999px;
  background: #fff7e6;
  color: #4a352a;
  font-size: 12px;
  font-weight: 700;
}
.chip-btn.active {
  border-color: #2a1d28;
  background: #ffd972;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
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
  color: #78563c;
}
.gold-submit-btn {
  min-height: 34px;
  padding: 0 16px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: linear-gradient(180deg, #f0a341 0%, #e87a58 100%);
  color: #fff7e6;
  font-weight: 900;
  box-shadow: 0 3px 0 #2a1d28;
}
.wood-submit-btn {
  min-height: 34px;
  padding: 0 16px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: linear-gradient(180deg, #7ab84d 0%, #5e9941 100%);
  color: #fff7e6;
  font-weight: 900;
  box-shadow: 0 3px 0 #2a1d28;
}
.link-toggle {
  min-height: 26px;
  padding: 0 8px;
  border: 1.5px solid #c78f52;
  border-radius: 6px;
  background: #fff7e6;
  color: #78472b;
  font-size: 11.5px;
  font-weight: 700;
}
.preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
  gap: 8px;
}
.preset-card {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 10px;
  border: 2px solid #d9c2a0;
  border-radius: 8px;
  background: #fffcf5;
  text-align: left;
  white-space: normal;
}
.preset-card.active {
  border-color: #2a1d28;
  background: #e9f5d8;
  box-shadow: 0 2px 0 #2a1d28;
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
  color: #2a1d28;
}
.preset-copy small {
  font-size: 11px;
  color: #6b4e38;
  line-height: 1.4;
}
.custom-quest-form {
  display: grid;
  gap: 8px;
}
.quest-section {
  display: grid;
  gap: 8px;
}
.section-title {
  margin: 0;
  font-size: 13px;
  font-weight: 900;
  color: #2a1d28;
  text-shadow: 0 1px 0 rgba(255, 247, 230, 0.6);
}
.cork-empty {
  padding: 14px;
  border: 2px dashed #78472b;
  border-radius: 10px;
  background: rgba(255, 247, 230, 0.72);
  color: #5c3a23;
  font-size: 12px;
  text-align: center;
}
.real-task-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 10px;
}
.task-slip {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 11px 12px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #fff7e6;
  box-shadow: 0 3px 0 #78472b;
  cursor: pointer;
  transition: transform 0.12s ease;
}
.task-slip:hover {
  transform: translateY(-2px);
}
.task-slip.urgent {
  border-color: #9a3730;
  background: #fff1ec;
  box-shadow: 0 3px 0 #9a3730;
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
  gap: 5px;
  font-size: 12px;
  color: #2a1d28;
}
.slip-status {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 800;
  background: #f3e3c6;
  color: #5c3a23;
}
.slip-status.tone-warn {
  background: #e64848;
  color: #fff;
}
.slip-status.tone-info {
  background: #467c7e;
  color: #fff;
}
.slip-status.tone-ok {
  background: #5e9941;
  color: #fff;
}
.slip-title {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: #2a1d28;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.slip-foot {
  display: flex;
  justify-content: space-between;
  font-size: 11px;
  color: #78563c;
  margin-top: auto;
}
.slip-action {
  font-weight: 800;
  color: #c9543e;
}
.done-list {
  display: grid;
  gap: 6px;
}
.done-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border: 2px solid #78472b;
  border-radius: 8px;
  background: rgba(255, 247, 230, 0.92);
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
  color: #2a1d28;
  font-size: 12.5px;
}
.done-text {
  text-align: left;
}
.trophy-claim-btn {
  flex: none;
  min-height: 26px;
  padding: 0 10px;
  border: 1.5px solid #2a1d28;
  border-radius: 6px;
  background: #ffd972;
  color: #2a1d28;
  font-size: 11.5px;
  font-weight: 800;
}
.trophy-claim-btn.claimed {
  background: #e5d7c3;
  color: #6b4e38;
  border-color: #a59282;
}
.side-quest-list {
  display: grid;
  gap: 10px;
}
.sq-card {
  display: grid;
  gap: 8px;
  padding: 13px 14px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: #fff7e6;
  box-shadow: 0 3px 0 #78472b;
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
  font-weight: 900;
  color: #2a1d28;
}
.sq-badge {
  padding: 2px 7px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
}
.sq-badge.st-awaiting_choice {
  background: #ffd972;
  color: #2a1d28;
}
.sq-badge.st-completed {
  background: #9bc27c;
  color: #2a1d28;
}
.sq-zone {
  font-size: 11.5px;
  font-weight: 700;
  color: #78472b;
}
.sq-premise {
  margin: 0;
  font-size: 12.5px;
  color: #4a352a;
}
.sq-team {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 11.5px;
  color: #6b4e38;
}
.team-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: #f3e3c6;
  border: 1px solid #c78f52;
  color: #2a1d28;
  font-weight: 700;
}
.dilemma-box {
  display: grid;
  gap: 8px;
  padding: 10px 12px;
  border: 2px dashed #e87a58;
  border-radius: 8px;
  background: #fff3e6;
}
.dilemma-prompt {
  margin: 0;
  font-size: 12.5px;
  font-weight: 800;
  color: #2a1d28;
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
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #ffd972;
  color: #2a1d28;
  text-align: left;
  white-space: normal;
  box-shadow: 0 3px 0 #78472b;
}
.choice-btn:hover:not(:disabled) {
  background: #fff1a8;
  transform: translateY(-1px);
}
.choice-btn strong {
  font-size: 12.5px;
  font-weight: 900;
}
.choice-btn small {
  font-size: 11px;
  color: #5c3a23;
}
.outcome-box {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1.5px solid #6b965c;
  border-radius: 8px;
  background: #f2f9e9;
}
.outcome-story {
  margin: 0;
  font-size: 12.5px;
  color: #2f4a28;
  line-height: 1.55;
}
.outcome-rewards {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.reward-pill {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
}
.reward-pill.bond {
  background: #ffe9c2;
  color: #78472b;
}
.reward-pill.trophy {
  background: #ffd972;
  color: #2a1d28;
}

/* Harmonious Dark Lantern-Wood Theme */
:global(:root[data-theme="ink-dark"]) .board-modal {
  background: #2b202d;
  border-color: #c78f52;
  color: #f6ead4;
  box-shadow: 0 12px 0 #4d2e1e, 0 24px 48px rgba(0, 0, 0, 0.68), inset 0 0 0 3px #6b462b;
}
:global(:root[data-theme="ink-dark"]) .track-tabs {
  background: #352736;
  border-bottom-color: #6b462b;
}
:global(:root[data-theme="ink-dark"]) .track-tab {
  background: #231a25;
  border-color: #8c5a37;
  color: #e6cba8;
}
:global(:root[data-theme="ink-dark"]) .track-tab.gold.active {
  background: #ffd972;
  color: #2a1d28;
}
:global(:root[data-theme="ink-dark"]) .track-tab.wood.active {
  background: #9bc27c;
  color: #2a1d28;
}
:global(:root[data-theme="ink-dark"]) .cork-body {
  background: #1f1722;
}
:global(:root[data-theme="ink-dark"]) .section-title {
  color: #ffd972;
  text-shadow: none;
}
:global(:root[data-theme="ink-dark"]) .parchment-composer,
:global(:root[data-theme="ink-dark"]) .task-slip,
:global(:root[data-theme="ink-dark"]) .sq-card,
:global(:root[data-theme="ink-dark"]) .done-row,
:global(:root[data-theme="ink-dark"]) .reactions-strip {
  background: #2b202e;
  border-color: #8c5a37;
  color: #f6ead4;
  box-shadow: 0 3px 0 #4d2e1e;
}
:global(:root[data-theme="ink-dark"]) .composer-head h3,
:global(:root[data-theme="ink-dark"]) .slip-actor,
:global(:root[data-theme="ink-dark"]) .slip-title,
:global(:root[data-theme="ink-dark"]) .done-main,
:global(:root[data-theme="ink-dark"]) .sq-title-row h4,
:global(:root[data-theme="ink-dark"]) .dilemma-prompt {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .parchment-composer textarea,
:global(:root[data-theme="ink-dark"]) .parchment-composer input,
:global(:root[data-theme="ink-dark"]) .preset-card {
  background: #1d1520;
  border-color: #78472b;
  color: #f6ead4;
}
:global(:root[data-theme="ink-dark"]) .preset-card.active {
  background: #354731;
  border-color: #9bc27c;
}
:global(:root[data-theme="ink-dark"]) .preset-copy strong {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .preset-copy small,
:global(:root[data-theme="ink-dark"]) .sq-premise,
:global(:root[data-theme="ink-dark"]) .composer-foot small,
:global(:root[data-theme="ink-dark"]) .assignee-label {
  color: #cbb59c;
}
:global(:root[data-theme="ink-dark"]) .chip-btn,
:global(:root[data-theme="ink-dark"]) .team-pill,
:global(:root[data-theme="ink-dark"]) .reaction-chip {
  background: #1d1520;
  border-color: #78472b;
  color: #ebd5b7;
}
:global(:root[data-theme="ink-dark"]) .chip-btn.active,
:global(:root[data-theme="ink-dark"]) .reaction-chip.picked {
  background: #ffd972;
  color: #2a1d28;
}
:global(:root[data-theme="ink-dark"]) .dilemma-box {
  background: #35242e;
  border-color: #e87a58;
}
:global(:root[data-theme="ink-dark"]) .outcome-box {
  background: #233224;
  border-color: #6b965c;
}
:global(:root[data-theme="ink-dark"]) .outcome-story {
  color: #d6efc9;
}

@media (max-width: 640px) {
  .track-tabs,
  .dilemma-options {
    grid-template-columns: 1fr;
  }
}
</style>

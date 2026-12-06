<script setup vapor>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import Icon from "./Icon.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import ChatMessage from "./ChatMessage.vue";
import { theme } from "./theme.js";
import {
  TAVERN_TOPIC_CHIPS,
  TOWN_EMOTE_GLYPHS,
  formatRelativeAge,
} from "./town-ui.js";

const props = defineProps({
  api: Function,
  groupId: String,
  groupName: String,
  employees: { type: Array, default: () => [] },
  tavernTopics: { type: Array, default: () => [] },
  // Classic group log props (read-only view + quick group message composer)
  messages: { type: Array, default: () => [] },
  avatars: Object,
  viewerId: String,
  taskStatus: Object,
  workTaskLookup: Object,
  initialTab: { type: String, default: "topic" }, // "topic" | "log"
  readonly: Boolean,
});

const emit = defineEmits([
  "close",
  "topic-created",
  "promote-to-board",
  "send-group-message",
  "open-classic",
  "open-task",
  "open-employee",
  "notice",
]);

const activeTab = ref(props.initialTab === "log" ? "log" : "topic");
const promptInput = ref("");
const selectedParticipants = ref([]);
const generating = ref(false);
const error = ref("");
const logDraft = ref("");
const sendingLog = ref(false);
const logScroll = ref(null);

const empMap = computed(() => new Map((props.employees || []).map((e) => [e.id, e])));
const awakeEmployees = computed(() => (props.employees || []).filter((e) => !e.sleeping));
const recentMessages = computed(() => (props.messages || []).slice(-60));

function toggleParticipant(id) {
  if (selectedParticipants.value.includes(id)) {
    selectedParticipants.value = selectedParticipants.value.filter((x) => x !== id);
  } else if (selectedParticipants.value.length < 4) {
    selectedParticipants.value = [...selectedParticipants.value, id];
  }
}

async function startTopic(random = false) {
  if (props.readonly || generating.value) return;
  if (!random && !promptInput.value.trim()) {
    random = true;
  }
  generating.value = true;
  error.value = "";
  try {
    const topic = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/tavern-topic`, "POST", {
      ...(random ? { random: true } : { prompt: promptInput.value.trim() }),
      ...(selectedParticipants.value.length ? { participantIds: selectedParticipants.value } : {}),
    });
    promptInput.value = "";
    emit("topic-created", topic);
    emit("notice", "茶水间圆桌已开聊，同事们正围坐咖啡吧各抒己见");
  } catch (e) {
    error.value = e?.message || "发起茶水间话题失败";
  } finally {
    generating.value = false;
  }
}

function promoteTopic(topic) {
  const summary = topic.consensusHint
    ? `【茶水间圆桌共识】${topic.prompt}\n落地方向：${topic.consensusHint}`
    : `【来自茶水间讨论】${topic.prompt}`;
  emit("promote-to-board", {
    prompt: summary,
    participantIds: topic.participantIds || [],
  });
}

async function submitLogMessage() {
  const text = logDraft.value.trim();
  if (props.readonly || sendingLog.value || !text) return;
  sendingLog.value = true;
  error.value = "";
  try {
    await props.api(`/groups/${encodeURIComponent(props.groupId)}/messages`, "POST", { text });
    logDraft.value = "";
    emit("send-group-message", text);
    await nextTick();
    if (logScroll.value) logScroll.value.scrollTop = logScroll.value.scrollHeight;
  } catch (e) {
    error.value = e?.message || "群消息发送失败";
  } finally {
    sendingLog.value = false;
  }
}

function onLogKeydown(e) {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    void submitLogMessage();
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
  if (activeTab.value === "log") {
    void nextTick(() => {
      if (logScroll.value) logScroll.value.scrollTop = logScroll.value.scrollHeight;
    });
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown, true);
});
</script>

<template>
  <div class="town-modal-backdrop" :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'" role="presentation" @click.self="emit('close')">
    <section class="tavern-modal" role="dialog" aria-modal="true" aria-label="茶水间话题与日志">
      <header class="tavern-head">
        <div class="tavern-title">
          <span class="tavern-emblem" aria-hidden="true">☕</span>
          <div>
            <h2>茶水间话题与日志</h2>
            <p>意式咖啡吧 · 抛出话题卡让团队即兴脑暴，或翻阅群聊完整日志；灵感火花一键转成正式任务。</p>
          </div>
        </div>
        <div class="head-actions">
          <button type="button" class="classic-jump-btn" @click="emit('open-classic')">
            切至分栏群聊
          </button>
          <button type="button" class="glass-close-btn" aria-label="关闭茶水间" title="关闭 (Esc)" @click="emit('close')">
            <Icon name="close" :size="15" />
          </button>
        </div>
      </header>

      <nav class="tavern-tabs" role="tablist" aria-label="茶水间页签">
        <button type="button" class="t-tab" :class="{ active: activeTab === 'topic' }" @click="activeTab = 'topic'">
          ☕ 话题卡 / 圆桌脑暴
        </button>
        <button type="button" class="t-tab" :class="{ active: activeTab === 'log' }" @click="activeTab = 'log'">
          💬 群聊日志 ({{ messages.length }})
        </button>
      </nav>

      <p v-if="error" class="tavern-error" role="alert">{{ error }}</p>

      <!-- TAB 1: COFFEE BAR TOPIC ROUNDTABLE -->
      <div v-if="activeTab === 'topic'" class="tavern-body">
        <section v-if="!readonly" class="topic-composer">
          <div class="chips-row">
            <span class="chips-label">灵感话题卡</span>
            <button
              v-for="(chip, idx) in TAVERN_TOPIC_CHIPS"
              :key="idx"
              type="button"
              class="prompt-chip"
              @click="promptInput = chip"
            >
              {{ chip }}
            </button>
          </div>

          <div class="topic-input-row">
            <input
              v-model="promptInput"
              maxlength="240"
              placeholder="输入今天想聊的热点、脑洞或方案权衡，或点右侧随机抽卡…"
              @keydown.enter.prevent="startTopic(false)"
            />
            <button type="button" class="dice-btn" :disabled="generating" @click="startTopic(true)">
              🎲 随机抽卡
            </button>
            <button type="button" class="start-btn" :disabled="generating || !promptInput.trim()" @click="startTopic(false)">
              {{ generating ? "正在邀请入座…" : "发起讨论" }}
            </button>
          </div>

          <div class="seat-row">
            <span class="seat-label">邀请入座（选填，最多 4 人）：</span>
            <button
              v-for="emp in awakeEmployees"
              :key="emp.id"
              type="button"
              class="seat-chip"
              :class="{ active: selectedParticipants.includes(emp.id) }"
              @click="toggleParticipant(emp.id)"
            >
              <span class="mini-ava"><EmployeeAvatar :employee-id="emp.id" :name="emp.name" :avatar="emp.avatar" /></span>
              <span>{{ emp.name }}</span>
            </button>
          </div>
        </section>

        <section class="roundtable-list">
          <div v-if="!tavernTopics.length" class="tavern-empty">
            <span class="empty-mug">☕</span>
            <strong>咖啡吧长桌刚备好手冲</strong>
            <p>点上方「🎲 随机抽卡」或丢一个你感兴趣的话题，2–4 位不同性格的同事会立刻围坐开聊。</p>
          </div>

          <article v-for="topic in tavernTopics" :key="topic.id" class="roundtable-card">
            <header class="rt-head">
              <div>
                <span class="rt-kicker">☕ 圆桌话题</span>
                <h3>{{ topic.prompt }}</h3>
              </div>
              <time>{{ formatRelativeAge(topic.createdAt) }}</time>
            </header>

            <div class="rt-turns">
              <div v-for="(turn, idx) in topic.turns || []" :key="turn.employeeId + '-' + idx" class="rt-turn">
                <span class="rt-ava">
                  <EmployeeAvatar
                    :employee-id="turn.employeeId"
                    :name="turn.employeeName"
                    :avatar="empMap.get(turn.employeeId)?.avatar || ''"
                  />
                </span>
                <div class="rt-bubble">
                  <div class="rt-speaker">
                    <strong>{{ turn.employeeName }}</strong>
                    <span v-if="turn.emote" class="rt-emote">{{ TOWN_EMOTE_GLYPHS[turn.emote] || "" }}</span>
                  </div>
                  <p>{{ turn.text }}</p>
                </div>
              </div>
            </div>

            <footer class="rt-foot">
              <p v-if="topic.consensusHint" class="rt-consensus">💡 共识火花：{{ topic.consensusHint }}</p>
              <button v-if="!readonly" type="button" class="promote-btn" @click="promoteTopic(topic)">
                📋 转为看板正式任务
              </button>
            </footer>
          </article>
        </section>
      </div>

      <!-- TAB 2: CLASSIC GROUP CHAT LOG -->
      <div v-else class="tavern-log-pane">
        <div ref="logScroll" class="log-scroll">
          <p v-if="!recentMessages.length" class="tavern-empty-line">群聊日志还是空的，发第一句消息打个招呼吧！</p>
          <div v-for="msg in recentMessages" :key="msg.clientMessageId || msg.seq" class="log-row">
            <p v-if="msg.notice" class="log-notice">{{ msg.text }}</p>
            <ChatMessage
              v-else
              :message="msg"
              :avatars="avatars"
              :viewer-id="viewerId"
              :group-id="groupId"
              :task-status="taskStatus"
              :task-by-id="workTaskLookup"
              :open-author="msg.author?.kind === 'employee' && !!empMap.get(msg.author.id)?.mine"
              @author="emit('open-employee', $event)"
              @task="emit('open-task', { message: msg, taskId: $event })"
            />
          </div>
        </div>
        <form v-if="!readonly" class="log-composer" @submit.prevent="submitLogMessage">
          <textarea
            v-model="logDraft"
            rows="2"
            maxlength="8000"
            placeholder="直接在群聊日志发言（支持 @ 同事，Enter 发送，Shift+Enter 换行）…"
            @keydown="onLogKeydown"
          ></textarea>
          <button type="submit" class="start-btn" :disabled="sendingLog || !logDraft.trim()">
            {{ sendingLog ? "发送中…" : "发送" }}
          </button>
        </form>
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
.tavern-modal {
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  max-height: min(88vh, 800px);
  overflow: hidden;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.94);
  color: #15181e;
  box-shadow: 0 24px 68px rgba(15, 23, 42, 0.2), 0 4px 16px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(22px) saturate(160%);
}
.tavern-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px 14px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.86);
}
.tavern-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.tavern-emblem {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border: 1px solid rgba(217, 119, 6, 0.2);
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(254, 243, 199, 0.88) 0%, rgba(255, 247, 237, 0.96) 100%);
  font-size: 20px;
  flex: none;
}
.tavern-head h2 {
  margin: 0;
  font-size: 16.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #15181e;
}
.tavern-head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #64748b;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.classic-jump-btn {
  min-height: 30px;
  padding: 0 11px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.86);
  color: #334155;
  font-size: 12px;
  font-weight: 500;
}
.classic-jump-btn:hover {
  background: #ffffff;
  border-color: rgba(40, 96, 225, 0.3);
  color: #1c4cbc;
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
.tavern-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  padding: 6px;
  margin: 12px 18px 0;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.04);
}
.t-tab {
  min-height: 34px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #525b6d;
  font-size: 13px;
  font-weight: 600;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}
.t-tab.active {
  background: #ffffff;
  color: #1c4cbc;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.1);
}
.tavern-error {
  margin: 10px 18px 0;
  padding: 8px 12px;
  border: 1px solid rgba(220, 38, 38, 0.3);
  border-radius: 10px;
  background: rgba(254, 242, 242, 0.92);
  color: #b91c1c;
  font-size: 12px;
  font-weight: 500;
}
.tavern-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 14px;
  padding: 14px 18px 20px;
}
.topic-composer {
  display: grid;
  gap: 11px;
  padding: 14px 16px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 14px;
  background: rgba(248, 250, 252, 0.85);
}
.chips-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.chips-label,
.seat-label {
  font-size: 11.5px;
  font-weight: 600;
  color: #64748b;
}
.prompt-chip {
  min-height: 26px;
  padding: 3px 10px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: #ffffff;
  color: #334155;
  font-size: 11.5px;
  font-weight: 500;
  white-space: normal;
  text-align: left;
}
.prompt-chip:hover {
  border-color: rgba(40, 96, 225, 0.34);
  background: rgba(235, 241, 255, 0.65);
  color: #1c4cbc;
}
.topic-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.topic-input-row input {
  flex: 1 1 240px;
  min-height: 36px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 10px;
  background: #ffffff;
  color: #15181e;
}
.dice-btn {
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 10px;
  background: #ffffff;
  color: #334155;
  font-weight: 600;
}
.dice-btn:hover:not(:disabled) {
  border-color: rgba(40, 96, 225, 0.34);
  color: #1c4cbc;
}
.start-btn {
  min-height: 36px;
  padding: 0 15px;
  border: 1px solid #2860e1;
  border-radius: 10px;
  background: #2860e1;
  color: #ffffff;
  font-weight: 600;
}
.start-btn:hover:not(:disabled) {
  background: #1f51c4;
  border-color: #1f51c4;
  color: #ffffff;
}
.seat-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.seat-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 27px;
  padding: 2px 10px 2px 3px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: #ffffff;
  color: #334155;
  font-size: 11.5px;
  font-weight: 500;
}
.seat-chip.active {
  border-color: rgba(40, 96, 225, 0.42);
  background: rgba(235, 241, 255, 0.9);
  color: #1c4cbc;
  font-weight: 600;
}
.mini-ava {
  display: inline-grid;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  overflow: hidden;
}
.roundtable-list {
  display: grid;
  gap: 12px;
}
.tavern-empty {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 36px 16px;
  border: 1px dashed rgba(15, 23, 42, 0.16);
  border-radius: 14px;
  background: rgba(248, 250, 252, 0.72);
  text-align: center;
}
.empty-mug {
  font-size: 30px;
}
.tavern-empty strong {
  font-size: 14px;
  color: #15181e;
}
.tavern-empty p {
  max-width: 400px;
  font-size: 12px;
  color: #64748b;
}
.roundtable-card {
  display: grid;
  gap: 11px;
  padding: 15px 16px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 14px;
  background: #ffffff;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
}
.rt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.rt-kicker {
  display: inline-block;
  margin-bottom: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(217, 119, 6, 0.11);
  color: #b45309;
  font-size: 10.5px;
  font-weight: 600;
}
.rt-head h3 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
  color: #15181e;
}
.rt-head time {
  font-family: var(--mono);
  font-size: 11px;
  color: #64748b;
  white-space: nowrap;
}
.rt-turns {
  display: grid;
  gap: 8px;
}
.rt-turn {
  display: flex;
  align-items: flex-start;
  gap: 9px;
}
.rt-ava {
  display: inline-grid;
  width: 30px;
  height: 30px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 9px;
  overflow: hidden;
  flex: none;
  background: rgba(248, 250, 252, 0.9);
}
.rt-bubble {
  flex: 1;
  min-width: 0;
  padding: 8px 12px;
  border: 1px solid rgba(15, 23, 42, 0.07);
  border-radius: 4px 12px 12px 12px;
  background: rgba(248, 250, 252, 0.9);
}
.rt-speaker {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
  font-size: 12px;
  color: #334155;
}
.rt-bubble p {
  margin: 0;
  font-size: 12.5px;
  color: #15181e;
  line-height: 1.58;
}
.rt-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 9px;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
}
.rt-consensus {
  flex: 1;
  min-width: 200px;
  margin: 0;
  font-size: 12px;
  font-weight: 500;
  color: #475569;
}
.promote-btn {
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid rgba(40, 96, 225, 0.28);
  border-radius: 9px;
  background: rgba(235, 241, 255, 0.85);
  color: #1c4cbc;
  font-size: 12px;
  font-weight: 600;
}
.promote-btn:hover {
  background: rgba(219, 232, 255, 0.96);
}
.tavern-log-pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  margin-top: 10px;
  border-top: 1px solid rgba(15, 23, 42, 0.07);
  background: var(--surface, #ffffff);
}
.log-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 20px;
}
.tavern-empty-line {
  text-align: center;
  padding: 32px 12px;
  color: var(--muted);
  font-size: 12.5px;
}
.log-notice {
  margin: 8px auto;
  text-align: center;
  font-size: 11px;
  color: var(--muted);
}
.log-composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.85);
}
.log-composer textarea {
  flex: 1;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 10px;
  background: #ffffff;
  color: #15181e;
  resize: none;
}

/* Dark Glass Theme (ink-dark) */
[data-town-theme="dark"] .tavern-modal {
  background: rgba(18, 24, 41, 0.94);
  color: #eef2ff;
  border-color: rgba(148, 174, 240, 0.18);
  box-shadow: 0 28px 72px rgba(2, 5, 14, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.05);
}
[data-town-theme="dark"] .tavern-head {
  background: rgba(14, 19, 34, 0.88);
  border-bottom-color: rgba(148, 174, 240, 0.13);
}
[data-town-theme="dark"] .tavern-emblem {
  border-color: rgba(245, 196, 105, 0.28);
  background: rgba(245, 196, 105, 0.14);
}
[data-town-theme="dark"] .tavern-head h2,
[data-town-theme="dark"] .rt-head h3,
[data-town-theme="dark"] .tavern-empty strong,
[data-town-theme="dark"] .rt-bubble p {
  color: #eef2ff;
}
[data-town-theme="dark"] .tavern-head p,
[data-town-theme="dark"] .chips-label,
[data-town-theme="dark"] .seat-label,
[data-town-theme="dark"] .rt-head time,
[data-town-theme="dark"] .tavern-empty p {
  color: #94a3c4;
}
[data-town-theme="dark"] .classic-jump-btn,
[data-town-theme="dark"] .glass-close-btn,
[data-town-theme="dark"] .dice-btn {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(148, 174, 240, 0.18);
  color: #cbd5f0;
}
[data-town-theme="dark"] .tavern-tabs {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(148, 174, 240, 0.14);
}
[data-town-theme="dark"] .t-tab {
  color: #9aa6c4;
}
[data-town-theme="dark"] .t-tab.active {
  background: rgba(122, 162, 255, 0.2);
  color: #dce7ff;
  box-shadow: inset 0 0 0 1px rgba(122, 162, 255, 0.34);
}
[data-town-theme="dark"] .topic-composer,
[data-town-theme="dark"] .log-composer {
  background: rgba(14, 19, 34, 0.72);
  border-color: rgba(148, 174, 240, 0.14);
}
[data-town-theme="dark"] .prompt-chip,
[data-town-theme="dark"] .seat-chip {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(148, 174, 240, 0.16);
  color: #cbd5f0;
}
[data-town-theme="dark"] .seat-chip.active,
[data-town-theme="dark"] .promote-btn {
  background: rgba(122, 162, 255, 0.18);
  border-color: rgba(122, 162, 255, 0.4);
  color: #c7d9ff;
}
[data-town-theme="dark"] .topic-input-row input,
[data-town-theme="dark"] .log-composer textarea {
  background: rgba(14, 19, 34, 0.88);
  border-color: rgba(148, 174, 240, 0.18);
  color: #eef2ff;
}
[data-town-theme="dark"] .roundtable-card,
[data-town-theme="dark"] .tavern-empty {
  background: rgba(26, 34, 56, 0.78);
  border-color: rgba(148, 174, 240, 0.14);
}
[data-town-theme="dark"] .rt-kicker {
  background: rgba(245, 196, 105, 0.16);
  color: #fde68a;
}
[data-town-theme="dark"] .rt-ava {
  border-color: rgba(148, 174, 240, 0.18);
  background: rgba(14, 19, 34, 0.8);
}
[data-town-theme="dark"] .rt-bubble {
  background: rgba(14, 19, 34, 0.72);
  border-color: rgba(148, 174, 240, 0.12);
}
[data-town-theme="dark"] .rt-speaker,
[data-town-theme="dark"] .rt-consensus {
  color: #b7c4e0;
}
[data-town-theme="dark"] .rt-foot,
[data-town-theme="dark"] .tavern-log-pane {
  border-color: rgba(148, 174, 240, 0.12);
}
</style>

<script setup vapor>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import Icon from "./Icon.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import ChatMessage from "./ChatMessage.vue";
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
    emit("notice", "酒馆圆桌开聊啦！市民们正围坐在露天长桌各抒己见~");
  } catch (e) {
    error.value = e?.message || "发起酒馆话题失败";
  } finally {
    generating.value = false;
  }
}

function promoteTopic(topic) {
  const summary = topic.consensusHint
    ? `【酒馆圆桌共识】${topic.prompt}\n落地方向：${topic.consensusHint}`
    : `【来自酒馆讨论】${topic.prompt}`;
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
  <div class="town-modal-backdrop" role="presentation" @click.self="emit('close')">
    <section class="tavern-modal" role="dialog" aria-modal="true" aria-label="星辉酒馆">
      <header class="tavern-head">
        <div class="tavern-title">
          <span class="tavern-emblem" aria-hidden="true">🍺</span>
          <div>
            <h2>星辉酒馆 · 老板老麦的值班吧台</h2>
            <p>丢张话题卡让热心市民即兴脑暴，或者翻阅酒馆群聊日志；聊出火花一键转成正式委托！</p>
          </div>
        </div>
        <div class="head-actions">
          <button type="button" class="classic-jump-btn" @click="emit('open-classic')">
            切至经典群聊
          </button>
          <button type="button" class="wood-close-btn" aria-label="关闭酒馆" title="关闭 (Esc)" @click="emit('close')">
            <Icon name="close" :size="16" />
          </button>
        </div>
      </header>

      <nav class="tavern-tabs" role="tablist" aria-label="酒馆页签">
        <button type="button" class="t-tab" :class="{ active: activeTab === 'topic' }" @click="activeTab = 'topic'">
          🍻 酒馆话题卡 / 圆桌闲聊
        </button>
        <button type="button" class="t-tab" :class="{ active: activeTab === 'log' }" @click="activeTab = 'log'">
          💬 酒馆日志 ({{ messages.length }})
        </button>
      </nav>

      <p v-if="error" class="tavern-error" role="alert">{{ error }}</p>

      <!-- TAB 1: TAVERN TOPIC ROUNDTABLE -->
      <div v-if="activeTab === 'topic'" class="tavern-body">
        <section v-if="!readonly" class="topic-composer">
          <div class="chips-row">
            <span class="chips-label">灵感话题卡：</span>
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
              placeholder="输入今天想聊的热点、脑洞、方案纠结，或直接点右侧随机抽卡…"
              @keydown.enter.prevent="startTopic(false)"
            />
            <button type="button" class="dice-btn" :disabled="generating" @click="startTopic(true)">
              🎲 随机抽卡
            </button>
            <button type="button" class="start-btn" :disabled="generating || !promptInput.trim()" @click="startTopic(false)">
              {{ generating ? "摇铃召唤中…" : "🍻 开桌闲聊" }}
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
            <strong>露天长桌还热乎着呢</strong>
            <p>点上方「🎲 随机抽卡」或丢一个你感兴趣的话题，2–4 位不同性格的市民会立刻围坐开聊！</p>
          </div>

          <article v-for="topic in tavernTopics" :key="topic.id" class="roundtable-card">
            <header class="rt-head">
              <div>
                <span class="rt-kicker">🍻 圆桌话题</span>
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
                📌 转成公告板正式委托
              </button>
            </footer>
          </article>
        </section>
      </div>

      <!-- TAB 2: CLASSIC GROUP CHAT LOG -->
      <div v-else class="tavern-log-pane">
        <div ref="logScroll" class="log-scroll">
          <p v-if="!recentMessages.length" class="tavern-empty-line">酒馆日志还是空白的，发第一句消息打个招呼吧！</p>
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
            placeholder="直接在酒馆日志发言（支持 @ 热心市民，Enter 发送，Shift+Enter 换行）…"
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
  background: rgba(30, 20, 31, 0.58);
  backdrop-filter: blur(2px);
}
.tavern-modal {
  display: flex;
  flex-direction: column;
  width: min(880px, 100%);
  max-height: min(88vh, 800px);
  overflow: hidden;
  border: 3px solid #2a1d28;
  border-radius: 14px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: 0 12px 0 #78472b, 0 24px 48px rgba(30, 20, 31, 0.5), inset 0 0 0 3px #e6b97a;
}
.tavern-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 3px solid #2a1d28;
  background: linear-gradient(180deg, #b8662e 0%, #78472b 100%);
  color: #fff7e6;
}
.tavern-title {
  display: flex;
  align-items: center;
  gap: 12px;
}
.tavern-emblem {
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
.tavern-head h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 900;
  color: #fff9d6;
}
.tavern-head p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #f3e3c6;
}
.head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.classic-jump-btn {
  min-height: 30px;
  padding: 0 10px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #ffd972;
  color: #2a1d28;
  font-size: 12px;
  font-weight: 800;
  box-shadow: 0 2px 0 #2a1d28;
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
.tavern-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 2px solid #d9c2a0;
  background: #f3e3c6;
}
.t-tab {
  min-height: 36px;
  border: 2px solid #c78f52;
  border-radius: 10px;
  background: #fff7e6;
  color: #5c3a23;
  font-size: 13px;
  font-weight: 800;
}
.t-tab.active {
  border-color: #2a1d28;
  background: #ffd972;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
}
.tavern-error {
  margin: 10px 16px 0;
  padding: 8px 12px;
  border: 2px solid #9a3730;
  border-radius: 8px;
  background: #fdeceb;
  color: #9a3730;
  font-size: 12px;
  font-weight: 700;
}
.tavern-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 14px;
  padding: 14px 16px 18px;
}
.topic-composer {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 2px solid #c78f52;
  border-radius: 12px;
  background: #f3e3c6;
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
  font-weight: 800;
  color: #78472b;
}
.prompt-chip {
  min-height: 26px;
  padding: 3px 9px;
  border: 1.5px solid #c78f52;
  border-radius: 999px;
  background: #fff7e6;
  color: #4a352a;
  font-size: 11.5px;
  font-weight: 600;
  white-space: normal;
  text-align: left;
}
.prompt-chip:hover {
  border-color: #2a1d28;
  background: #fff9d6;
}
.topic-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.topic-input-row input {
  flex: 1 1 240px;
  border: 2px solid #c78f52;
  border-radius: 8px;
  background: #fffcf5;
  color: #2a1d28;
}
.dice-btn {
  min-height: 34px;
  padding: 0 12px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #ffd972;
  color: #2a1d28;
  font-weight: 800;
  box-shadow: 0 2px 0 #2a1d28;
}
.start-btn {
  min-height: 34px;
  padding: 0 14px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #e87a58;
  color: #fff7e6;
  font-weight: 900;
  box-shadow: 0 2px 0 #2a1d28;
}
.start-btn:hover:not(:disabled) {
  background: #c9543e;
  color: #fff7e6;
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
  min-height: 26px;
  padding: 2px 9px 2px 3px;
  border: 1.5px solid #c78f52;
  border-radius: 999px;
  background: #fff7e6;
  color: #4a352a;
  font-size: 11.5px;
  font-weight: 700;
}
.seat-chip.active {
  border-color: #2a1d28;
  background: #ffd972;
  color: #2a1d28;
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
  padding: 32px 16px;
  border: 2px dashed #c78f52;
  border-radius: 12px;
  background: #fffcf5;
  text-align: center;
}
.empty-mug {
  font-size: 32px;
}
.tavern-empty strong {
  font-size: 14px;
  color: #2a1d28;
}
.tavern-empty p {
  max-width: 400px;
  font-size: 12px;
  color: #6b4e38;
}
.roundtable-card {
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 2px solid #2a1d28;
  border-radius: 12px;
  background: #fffcf5;
  box-shadow: 0 4px 0 #d9c2a0;
}
.rt-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.rt-kicker {
  display: inline-block;
  margin-bottom: 3px;
  padding: 1px 7px;
  border-radius: 999px;
  background: #ffd972;
  border: 1.5px solid #2a1d28;
  font-size: 10.5px;
  font-weight: 800;
}
.rt-head h3 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 900;
  color: #2a1d28;
}
.rt-head time {
  font-size: 11px;
  color: #8c6a52;
  white-space: nowrap;
}
.rt-turns {
  display: grid;
  gap: 8px;
}
.rt-turn {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.rt-ava {
  display: inline-grid;
  width: 30px;
  height: 30px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  overflow: hidden;
  flex: none;
  background: #f3e3c6;
}
.rt-bubble {
  flex: 1;
  min-width: 0;
  padding: 8px 11px;
  border: 1.5px solid #d9c2a0;
  border-radius: 4px 10px 10px 10px;
  background: #f9efdc;
}
.rt-speaker {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
  font-size: 12px;
  color: #78472b;
}
.rt-bubble p {
  margin: 0;
  font-size: 12.5px;
  color: #2a1d28;
  line-height: 1.55;
}
.rt-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 8px;
  border-top: 1.5px dashed #d9c2a0;
}
.rt-consensus {
  flex: 1;
  min-width: 200px;
  margin: 0;
  font-size: 12px;
  font-weight: 700;
  color: #5c3a23;
}
.promote-btn {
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
.promote-btn:hover {
  background: #fff1a8;
}
.tavern-log-pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: var(--surface, #fff7e6);
}
.log-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 18px;
}
.tavern-empty-line {
  text-align: center;
  padding: 28px 12px;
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
  padding: 10px 14px;
  border-top: 2px solid #d9c2a0;
  background: #f3e3c6;
}
.log-composer textarea {
  flex: 1;
  border: 2px solid #c78f52;
  border-radius: 8px;
  background: #fffcf5;
  color: #2a1d28;
  resize: none;
}

:global(:root[data-theme="ink-dark"]) .tavern-modal {
  background: #241b26;
  color: #f6ead4;
  border-color: #c78f52;
  box-shadow: 0 12px 0 #4d2e1e, 0 24px 48px rgba(0, 0, 0, 0.68), inset 0 0 0 2px #6b462b;
}
:global(:root[data-theme="ink-dark"]) .tavern-tabs,
:global(:root[data-theme="ink-dark"]) .topic-composer,
:global(:root[data-theme="ink-dark"]) .log-composer {
  background: #2e2230;
  border-color: #6b462b;
}
:global(:root[data-theme="ink-dark"]) .t-tab,
:global(:root[data-theme="ink-dark"]) .prompt-chip,
:global(:root[data-theme="ink-dark"]) .seat-chip {
  background: #1d1520;
  border-color: #78472b;
  color: #ebd5b7;
}
:global(:root[data-theme="ink-dark"]) .t-tab.active,
:global(:root[data-theme="ink-dark"]) .seat-chip.active {
  background: #ffd972;
  color: #2a1d28;
}
:global(:root[data-theme="ink-dark"]) .topic-input-row input,
:global(:root[data-theme="ink-dark"]) .log-composer textarea {
  background: #1d1520;
  border-color: #78472b;
  color: #f6ead4;
}
:global(:root[data-theme="ink-dark"]) .roundtable-card,
:global(:root[data-theme="ink-dark"]) .tavern-empty {
  background: #2b202e;
  border-color: #8c5a37;
  box-shadow: 0 3px 0 #4d2e1e;
}
:global(:root[data-theme="ink-dark"]) .rt-head h3,
:global(:root[data-theme="ink-dark"]) .tavern-empty strong {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .rt-bubble {
  background: #1e1622;
  border-color: #6b462b;
}
:global(:root[data-theme="ink-dark"]) .rt-speaker,
:global(:root[data-theme="ink-dark"]) .chips-label,
:global(:root[data-theme="ink-dark"]) .seat-label,
:global(:root[data-theme="ink-dark"]) .rt-consensus {
  color: #e6b97a;
}
:global(:root[data-theme="ink-dark"]) .rt-bubble p {
  color: #f6ead4;
}
</style>

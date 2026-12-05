<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import Icon from "./Icon.vue";
import PixelAvatar from "./PixelAvatar.vue";
import {
  CHRONICLE_KIND_META,
  formatShortTownDate,
  getPixelPropsForAvatar,
  getZoneLabel,
} from "./town-ui.js";

const props = defineProps({
  api: Function,
  groupId: String,
  groupName: String,
  latestChronicle: Object,
  employees: { type: Array, default: () => [] },
});

const emit = defineEmits(["close", "focus-story", "marked-read"]);

const issues = shallowRef(props.latestChronicle ? [props.latestChronicle] : []);
const activeIndex = ref(0);
const loading = ref(false);
const error = ref("");

const empMap = computed(() => new Map((props.employees || []).map((e) => [e.id, e])));
const activeIssue = computed(() => issues.value[activeIndex.value] || props.latestChronicle || null);

async function fetchChronicles() {
  if (!props.api || !props.groupId) return;
  loading.value = true;
  error.value = "";
  try {
    const list = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/chronicles?markRead=1`);
    if (Array.isArray(list)) {
      issues.value = list;
      activeIndex.value = 0;
      emit("marked-read");
    }
  } catch (e) {
    error.value = e?.message || "加载晨报失败";
  } finally {
    loading.value = false;
  }
}

function storyActors(item) {
  return (item.involvedEmployeeIds || [])
    .map((id) => {
      const emp = empMap.value.get(id);
      if (!emp) return null;
      return { id, name: emp.name, ...getPixelPropsForAvatar(emp.avatar, emp.id) };
    })
    .filter(Boolean);
}

function kindInfo(kind) {
  return CHRONICLE_KIND_META[kind] || CHRONICLE_KIND_META.quirk;
}

function clickStory(item) {
  const leadId = item.involvedEmployeeIds?.find((id) => empMap.value.has(id)) || item.involvedEmployeeIds?.[0] || "";
  const draft = item.chatPromptHint || `刚在《织星镇晨报》看到「${item.headline}」，快跟我讲讲当时怎么回事！`;
  emit("focus-story", {
    employeeId: leadId,
    zone: item.zone,
    draft,
    headline: item.headline,
  });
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
  void fetchChronicles();
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown, true);
});
</script>

<template>
  <div class="town-modal-backdrop" role="presentation" @click.self="emit('close')">
    <section class="gazette-modal" role="dialog" aria-modal="true" aria-label="织星镇晨报">
      <header class="gazette-masthead">
        <div class="masthead-top">
          <span class="edition-badge">📮 镇邮差阿羽特派</span>
          <span class="edition-meta" v-if="activeIssue">
            第 {{ activeIssue.issueNumber }} 期 · 镇历第 {{ activeIssue.townDay }} 日
            <template v-if="activeIssue.offlineHours"> · 离镇 {{ activeIssue.offlineHours }}h 精选</template>
          </span>
          <button type="button" class="close-btn" aria-label="关闭晨报" title="关闭 (Esc)" @click="emit('close')">
            <Icon name="close" :size="16" />
          </button>
        </div>
        <div class="masthead-title">
          <span class="rule-ornament" aria-hidden="true">✦ ═══</span>
          <h1>《{{ groupName || "织星佣兵镇" }} · 晨报》</h1>
          <span class="rule-ornament" aria-hidden="true">═══ ✦</span>
        </div>
        <p v-if="activeIssue" class="masthead-sub">
          <span>{{ activeIssue.subtitle || "街角趣闻、公会风声与市民日常全收录" }}</span>
          <span class="weather-strip">🌤️ {{ activeIssue.weatherSummary }}</span>
        </p>
      </header>

      <nav v-if="issues.length > 1" class="issue-rail" aria-label="往期晨报">
        <button
          v-for="(issue, idx) in issues"
          :key="issue.id"
          type="button"
          class="issue-tab"
          :class="{ active: idx === activeIndex }"
          @click="activeIndex = idx"
        >
          第 {{ issue.issueNumber }} 期 · 第 {{ issue.townDay }} 日
        </button>
      </nav>

      <div class="gazette-body">
        <p v-if="error" class="gazette-error" role="alert">{{ error }}</p>

        <div v-if="loading && !activeIssue" class="gazette-empty">
          <span class="spinner" aria-hidden="true"></span>
          <span>邮差阿羽正在翻找最新一期晨报…</span>
        </div>

        <div v-else-if="!activeIssue" class="gazette-empty">
          <span class="empty-stamp">📰</span>
          <strong>今日晨报尚未排版出炉</strong>
          <p>镇上的热心市民们正在攒趣闻与功绩！等你离开小镇一阵子回来，或完整度过一个镇日后，邮差阿羽会第一时间送来图文并茂的《织星镇晨报》。</p>
        </div>

        <div v-else class="stories-layout">
          <div class="headline-banner">
            <span class="headline-kicker">头条导读</span>
            <h2>{{ activeIssue.title }}</h2>
            <time>{{ formatShortTownDate(activeIssue.createdAt) }}</time>
          </div>

          <div class="stories-grid">
            <article
              v-for="item in activeIssue.items || []"
              :key="item.id"
              class="story-card"
              tabindex="0"
              @click="clickStory(item)"
              @keydown.enter="clickStory(item)"
            >
              <div class="story-top">
                <span class="story-kind" :class="'tone-' + kindInfo(item.kind).tone">
                  {{ kindInfo(item.kind).icon }} {{ kindInfo(item.kind).label }}
                </span>
                <span class="story-zone">📍 {{ getZoneLabel(item.zone) }}</span>
              </div>

              <h3 class="story-headline">{{ item.headline }}</h3>
              <p class="story-body">{{ item.body }}</p>

              <footer class="story-foot">
                <div class="story-portraits">
                  <div v-for="actor in storyActors(item)" :key="actor.id" class="portrait-pill">
                    <span class="mini-pixel">
                      <PixelAvatar :role="actor.role" :hex="actor.hex" />
                    </span>
                    <span>{{ actor.name }}</span>
                  </div>
                </div>
                <span class="chat-link-cta">
                  飞镜去聊当事人
                  <Icon name="right" :size="12" />
                </span>
              </footer>
            </article>
          </div>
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
.gazette-modal {
  display: flex;
  flex-direction: column;
  width: min(820px, 100%);
  max-height: min(86vh, 760px);
  overflow: hidden;
  border: 3px solid #2a1d28;
  border-radius: 12px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: 0 10px 0 #78472b, 0 22px 44px rgba(30, 20, 31, 0.45), inset 0 0 0 3px #d9c2a0;
}
.gazette-masthead {
  padding: 14px 20px 12px;
  border-bottom: 3px double #78472b;
  background: linear-gradient(180deg, #f3e3c6 0%, #fff7e6 100%);
}
.masthead-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}
.edition-badge {
  padding: 2px 8px;
  border: 1.5px solid #2a1d28;
  border-radius: 6px;
  background: #476296;
  color: #fff7e6;
  font-size: 11px;
  font-weight: 800;
}
.edition-meta {
  font-size: 11.5px;
  font-weight: 700;
  color: #78472b;
}
.close-btn {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
}
.masthead-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  text-align: center;
}
.masthead-title h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 900;
  letter-spacing: 0.06em;
  color: #2a1d28;
}
.rule-ornament {
  color: #a46a3a;
  font-size: 12px;
  font-weight: 700;
  user-select: none;
}
.masthead-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin: 8px 0 0;
  padding-top: 8px;
  border-top: 1px solid #c78f52;
  font-size: 12px;
  color: #5c4232;
}
.weather-strip {
  font-weight: 700;
  color: #78472b;
}
.issue-rail {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 18px;
  overflow-x: auto;
  border-bottom: 1.5px solid #d9c2a0;
  background: #f3e3c6;
}
.issue-tab {
  flex: none;
  min-height: 26px;
  padding: 0 10px;
  border: 1.5px solid #c78f52;
  border-radius: 6px;
  background: #fff7e6;
  color: #5c3a23;
  font-size: 11.5px;
  font-weight: 700;
}
.issue-tab.active {
  border-color: #2a1d28;
  background: #e87a58;
  color: #fff7e6;
  box-shadow: 0 2px 0 #2a1d28;
}
.gazette-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 20px;
}
.gazette-error {
  margin: 0 0 12px;
  padding: 8px 12px;
  border: 2px solid #9a3730;
  border-radius: 8px;
  background: #fdeceb;
  color: #9a3730;
  font-size: 12px;
}
.gazette-empty {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 36px 20px;
  text-align: center;
  color: #6b4e38;
}
.empty-stamp {
  font-size: 36px;
}
.gazette-empty strong {
  font-size: 15px;
  color: #2a1d28;
}
.gazette-empty p {
  max-width: 420px;
  font-size: 12.5px;
  line-height: 1.6;
}
.stories-layout {
  display: grid;
  gap: 14px;
}
.headline-banner {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: #ffd972;
  box-shadow: 0 3px 0 #78472b;
}
.headline-kicker {
  padding: 1px 7px;
  border-radius: 4px;
  background: #9a3730;
  color: #fff7e6;
  font-size: 11px;
  font-weight: 800;
}
.headline-banner h2 {
  flex: 1;
  min-width: 0;
  margin: 0;
  font-size: 16px;
  font-weight: 900;
  color: #2a1d28;
}
.headline-banner time {
  font-size: 11px;
  color: #5c3a23;
  font-weight: 700;
}
.stories-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 12px;
}
.story-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  border: 2px solid #c78f52;
  border-radius: 10px;
  background: #fffcf4;
  box-shadow: 0 3px 0 #d9c2a0;
  cursor: pointer;
  transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease;
}
.story-card:hover,
.story-card:focus-visible {
  transform: translateY(-2px);
  border-color: #2a1d28;
  box-shadow: 0 5px 0 #78472b;
  outline: none;
}
.story-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.story-kind {
  padding: 2px 8px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  color: #2a1d28;
}
.story-kind.tone-gold { background: #ffd972; }
.story-kind.tone-rose { background: #f6b4c8; }
.story-kind.tone-amber { background: #f0a341; }
.story-kind.tone-teal { background: #94e2f0; }
.story-kind.tone-sage { background: #9bc27c; }
.story-zone {
  font-size: 11px;
  font-weight: 700;
  color: #78472b;
}
.story-headline {
  margin: 0;
  font-size: 14.5px;
  font-weight: 800;
  color: #2a1d28;
  line-height: 1.35;
}
.story-body {
  margin: 0;
  font-size: 12.5px;
  color: #4a352a;
  line-height: 1.6;
  flex: 1;
}
.story-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px dashed #d9c2a0;
}
.story-portraits {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
}
.portrait-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px 2px 3px;
  border: 1.5px solid #c78f52;
  border-radius: 999px;
  background: #f3e3c6;
  font-size: 11px;
  font-weight: 700;
  color: #2a1d28;
}
.mini-pixel {
  display: inline-grid;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  overflow: hidden;
}
.chat-link-cta {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11.5px;
  font-weight: 800;
  color: #c9543e;
  white-space: nowrap;
}

:global(:root[data-theme="ink-dark"]) .gazette-modal {
  background: #241b26;
  color: #f6ead4;
  border-color: #c78f52;
  box-shadow: 0 10px 0 #4d2e1e, 0 22px 48px rgba(0, 0, 0, 0.65), inset 0 0 0 2px #6b462b;
}
:global(:root[data-theme="ink-dark"]) .gazette-masthead {
  background: linear-gradient(180deg, #322434 0%, #261c28 100%);
  border-bottom-color: #8c5a37;
}
:global(:root[data-theme="ink-dark"]) .masthead-title h1 {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .edition-meta,
:global(:root[data-theme="ink-dark"]) .weather-strip,
:global(:root[data-theme="ink-dark"]) .masthead-sub {
  color: #d9c2a0;
}
:global(:root[data-theme="ink-dark"]) .issue-rail {
  background: #2d2230;
  border-bottom-color: #5c3c28;
}
:global(:root[data-theme="ink-dark"]) .issue-tab {
  background: #241b26;
  border-color: #78472b;
  color: #ebd5b7;
}
:global(:root[data-theme="ink-dark"]) .story-card {
  background: #2d2230;
  border-color: #78472b;
  box-shadow: 0 3px 0 #4d2e1e;
}
:global(:root[data-theme="ink-dark"]) .story-card:hover {
  border-color: #ffd972;
}
:global(:root[data-theme="ink-dark"]) .story-headline {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .story-body {
  color: #d8c3a8;
}
:global(:root[data-theme="ink-dark"]) .story-zone {
  color: #e6b97a;
}
:global(:root[data-theme="ink-dark"]) .portrait-pill {
  background: #1d1520;
  border-color: #78472b;
  color: #f6ead4;
}
:global(:root[data-theme="ink-dark"]) .chat-link-cta {
  color: #ff9c7a;
}
:global(:root[data-theme="ink-dark"]) .gazette-empty strong {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .gazette-empty p {
  color: #cbb59c;
}
</style>

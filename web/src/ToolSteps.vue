<script setup vapor>
import { computed, ref } from "vue";
import { groupToolSteps, processLiveLines, processSummary, toolCaption, toolExecutionTarget, toolKind } from "./conversation";
import { formatToolText } from "./tool-format";
const props = defineProps({
  items: { type: Array, default: () => [] },
  active: { type: Array, default: () => [] },
  live: { type: Boolean, default: false },
});
const expanded = ref(false);
const allItems = computed(() => [
  ...props.items.map((item) => {
    const liveTool = item.pending ? props.active.find((tool) => tool.id === item.id) : null;
    if (!liveTool) return item;
    return {
      ...item,
      active: true,
      ...(liveTool.batchSize > (item.batchSize || 0) ? { batchSize: liveTool.batchSize } : {}),
      ...(!item.batchId && liveTool.batchId ? { batchId: liveTool.batchId } : {}),
    };
  }),
  ...props.active.filter((tool) => !props.items.some((item) => (item.callId || item.id) === tool.id)).map((item) => ({ ...item, role: "tool", active: true })),
]);
const summary = computed(() => processSummary(allItems.value));
const lines = computed(() => processLiveLines(allItems.value));
const groups = computed(() => groupToolSteps(allItems.value));
const hasBody = (item) => !!(item.text || item.images?.length);
const icons = { read: "⌕", edit: "±", delete: "−", search: "⌕", execute: "$", think: "●", fetch: "↗", tool: "⚙" };
const icon = (item) => icons[toolKind(item.name)];
const caption = (item) => toolCaption(item);
const targetOf = (item) => toolExecutionTarget(item);
</script>
<template>
  <section class="tool-steps" :class="{ open: expanded }">
    <button
      type="button"
      class="tool-steps-summary"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <span v-if="!live" class="steps-summary-line" :title="summary">
        <span class="steps-summary-text">{{ summary }}</span>
        <span class="steps-chevron" aria-hidden="true">{{ expanded ? "▾" : "▸" }}</span>
      </span>
      <span v-else class="steps-live-preview" :title="lines.join('\n')">
        <span class="steps-live-lines">
          <span v-for="(line, i) in lines" :key="i" class="steps-live-line">
            {{ line }}<span v-if="i === lines.length - 1" class="steps-live-chevron" aria-hidden="true">{{ expanded ? "▾" : "▸" }}</span>
          </span>
        </span>
      </span>
    </button>
    <div v-show="expanded" class="tool-steps-body">
      <div
        v-for="group in groups"
        :key="group.key"
        :class="group.parallel ? ['tool-parallel-group', { active: group.active }] : 'tool-step-single'"
      >
        <div v-if="group.parallel" class="tool-parallel-head" :title="`同轮并发 ${group.batchSize} 项`">
          <span class="tool-parallel-badge">
            <svg class="tool-parallel-icon" viewBox="0 0 12 12" aria-hidden="true">
              <path d="M1.5 3.75h8.5M7.5 1.75 10 3.75 7.5 5.75M1.5 8.25h8.5M7.5 6.25 10 8.25 7.5 10.25" />
            </svg>
            并发 ×{{ group.batchSize }}
          </span>
        </div>
        <template v-for="(m, i) in group.items" :key="`${m.role}-${m.callId || m.id || m.seq || i}`">
          <details v-if="m.role === 'thought'" class="reasoning tool-thought">
            <summary>思考过程</summary>
            <pre>{{ m.text }}</pre>
          </details>
          <div v-else-if="m.active || m.pending" class="tool-step" :class="{ active: m.active, pending: m.pending && !m.active }">
            <span class="step-icon" aria-hidden="true">{{ icon(m) }}</span>
            <span v-if="targetOf(m)" class="step-target" :class="targetOf(m).side">{{ targetOf(m).label }}</span>
            <span class="step-name" :title="caption(m)">{{ caption(m) }}</span>
            <span v-if="m.active" class="spinner" role="status" aria-label="进行中"></span>
            <span v-else class="hint">结果未确认</span>
          </div>
          <details v-else class="tool-step" :class="{ failed: m.error }">
            <summary>
              <span class="step-icon" aria-hidden="true">{{ icon(m) }}</span>
              <span v-if="targetOf(m)" class="step-target" :class="targetOf(m).side">{{ targetOf(m).label }}</span>
              <span class="step-name" :title="caption(m)">{{ caption(m) }}</span>
              <span v-if="m.error" class="step-failed" role="img" aria-label="失败"></span>
              <span v-if="hasBody(m)" class="step-chevron" aria-hidden="true">▸</span>
            </summary>
            <pre v-if="m.text">{{ formatToolText(m.text) }}</pre>
            <img
              v-for="(image, n) in m.images || []"
              :key="n"
              :src="image.url || (image.blobId ? `/api/blobs/${image.blobId}` : `data:${image.mime};base64,${image.data}`)"
              alt="工具返回的图片"
              loading="lazy"
              decoding="async"
            />
          </details>
        </template>
      </div>
    </div>
  </section>
</template>

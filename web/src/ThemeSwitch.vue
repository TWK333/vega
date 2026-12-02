<script setup vapor>
import { computed } from "vue";
import { theme, toggleTheme } from "./theme.js";

defineProps({
  /** "sm" (32px) for sidebar footer, "md" (36px) for login corner. */
  size: { type: String, default: "sm" },
});

const isDark = computed(() => theme.value === "ink-dark");
const label = computed(() => (isDark.value ? "切换到浅色模式" : "切换到深色模式"));
const tip = computed(() => (isDark.value ? "深色模式 · 点击切换浅色" : "浅色模式 · 点击切换深色"));
</script>

<template>
  <button
    type="button"
    role="switch"
    :class="['vega-theme-btn', `is-${size}`, { 'is-dark': isDark }]"
    :aria-checked="isDark"
    :aria-label="label"
    :title="tip"
    @click="toggleTheme"
  >
    <span class="btn-stars" aria-hidden="true">
      <i class="s1"></i>
      <i class="s2"></i>
    </span>
    <span class="btn-icon" aria-hidden="true">
      <svg class="sun-svg" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="4.2" fill="currentColor" />
        <g stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M12 2.6v2M12 19.4v2M2.6 12h2M19.4 12h2M5.35 5.35l1.42 1.42M17.23 17.23l1.42 1.42M18.65 5.35l-1.42 1.42M6.77 17.23l-1.42 1.42" />
        </g>
      </svg>
      <svg class="moon-svg" viewBox="0 0 24 24" fill="none">
        <path d="M19.6 14.1A7.6 7.6 0 0 1 9.9 4.4a7.6 7.6 0 1 0 9.7 9.7Z" fill="currentColor" />
      </svg>
    </span>
  </button>
</template>

<style scoped>
:where(.vega-theme-btn) {
  position: relative;
}

.vega-theme-btn {
  --ts-spring: cubic-bezier(0.34, 1.38, 0.64, 1);
  --ts-ease: cubic-bezier(0.22, 1, 0.36, 1);
  display: inline-grid;
  place-items: center;
  flex: none;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--surface);
  box-shadow: var(--sh-xs);
  cursor: pointer;
  overflow: hidden;
  transition:
    background-color .32s var(--ts-ease),
    border-color .24s ease,
    box-shadow .28s var(--ts-ease),
    transform .2s var(--ts-spring);
}

.vega-theme-btn.is-sm {
  width: 32px;
  height: 32px;
  min-height: 32px;
}

.vega-theme-btn.is-md {
  width: 36px;
  height: 36px;
  min-height: 36px;
}

.vega-theme-btn:hover:not(:disabled) {
  background: var(--surface);
  border-color: color-mix(in srgb, #f59e0b 38%, var(--border-strong));
  box-shadow: var(--sh-sm);
  transform: translateY(-0.5px);
}

.vega-theme-btn:active:not(:disabled) {
  background: var(--surface-2);
  transform: scale(0.92);
}

/* Dark mode: Vega Starlight surface + hairline */
.vega-theme-btn.is-dark {
  border-color: var(--border-light);
  background: var(--surface);
  box-shadow: var(--sh-sm), var(--inset-hi);
}

.vega-theme-btn.is-dark:hover:not(:disabled) {
  background: var(--card-surface-hover);
  border-color: color-mix(in srgb, var(--accent) 46%, var(--border-light));
  box-shadow:
    var(--sh-sm),
    0 0 12px color-mix(in srgb, var(--accent) 24%, transparent),
    var(--inset-hi);
  transform: translateY(-0.5px);
}

.vega-theme-btn.is-dark:active:not(:disabled) {
  background: var(--bg-active);
  transform: scale(0.92);
}

/* Centered Sun / Moon iOS-style morph */
.btn-icon {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 16px;
  height: 16px;
  pointer-events: none;
}

.vega-theme-btn.is-md .btn-icon {
  width: 18px;
  height: 18px;
}

.sun-svg,
.moon-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}

/* Warm amber 8-ray sun (Light mode) */
.sun-svg {
  color: #e6910a;
  opacity: 1;
  transform: scale(1) rotate(0deg);
  transition:
    opacity .22s var(--ts-ease) .06s,
    transform .4s var(--ts-spring) .04s,
    color .2s ease,
    filter .2s ease;
}

.vega-theme-btn:hover .sun-svg {
  color: #f59e0b;
  transform: scale(1.06) rotate(20deg);
  filter: drop-shadow(0 0 4px rgba(245, 158, 11, 0.30));
}

.vega-theme-btn.is-dark .sun-svg {
  opacity: 0;
  transform: scale(0.4) rotate(55deg);
  transition: opacity .16s var(--ts-ease), transform .3s var(--ts-ease);
}

/* Crisp moon-white crescent (Dark mode) */
.moon-svg {
  color: var(--text);
  opacity: 0;
  transform: scale(0.45) rotate(-42deg);
  transition:
    opacity .16s var(--ts-ease),
    transform .3s var(--ts-ease),
    color .2s ease,
    filter .2s ease;
}

.vega-theme-btn.is-dark .moon-svg {
  opacity: 1;
  transform: scale(1) rotate(0deg);
  transition:
    opacity .24s var(--ts-ease) .08s,
    transform .42s var(--ts-spring) .05s,
    color .2s ease,
    filter .2s ease;
}

.vega-theme-btn.is-dark:hover .moon-svg {
  color: #ffffff;
  transform: scale(1.06) rotate(-10deg);
  filter: drop-shadow(0 0 6px color-mix(in srgb, var(--accent) 55%, transparent));
}

/* Subtle pinpoint stars contained cleanly inside the button in dark mode */
.btn-stars {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.btn-stars i {
  position: absolute;
  border-radius: 50%;
  background: #e2e8f0;
  opacity: 0;
  transform: scale(0.3);
  transition: opacity .12s ease, transform .14s ease;
}

.btn-stars .s1 { width: 2px; height: 2px; top: 7px; right: 7px; box-shadow: 0 0 3px var(--accent); }
.btn-stars .s2 { width: 1.5px; height: 1.5px; bottom: 7px; left: 7px; background: var(--accent); }

.vega-theme-btn.is-dark .btn-stars i {
  transform: scale(1);
  transition: opacity .32s ease, transform .38s var(--ts-spring);
}
.vega-theme-btn.is-dark .btn-stars .s1 { opacity: 0.78; transition-delay: .12s; }
.vega-theme-btn.is-dark .btn-stars .s2 { opacity: 0.55; transition-delay: .22s; }
.vega-theme-btn.is-dark:hover .btn-stars .s1 { opacity: 1; }
.vega-theme-btn.is-dark:hover .btn-stars .s2 { opacity: 0.85; }

@media (prefers-reduced-motion: reduce) {
  .vega-theme-btn,
  .vega-theme-btn *,
  .btn-stars i {
    transition-duration: 0.01ms !important;
    transition-delay: 0ms !important;
  }
}
</style>

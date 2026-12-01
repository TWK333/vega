<script setup vapor>
import Icon from "./Icon.vue";
import EmployeeAvatarPicker from "./EmployeeAvatarPicker.vue";
defineProps({ employee: Object, api: Function, saving: Boolean, sleepSaving: Boolean, deleting: Boolean, resetting: String });
const emit = defineEmits(["save", "toggle-sleep", "delete", "reset", "avatar", "cancel"]);
</script>
<template>
  <div class="page-scroll settings-page">
    <div class="settings-grid">
      <div class="main-col">
        <form class="card profile" @submit.prevent="emit('save')">
          <div class="card-head"><h3>热心市民资料</h3><p class="hint">专属工作原则仅适用于这位热心市民，会补充在公共工作原则之后，不会替换或隐藏公共内容。保存后，续做、重新派发和新任务均使用当前原则。</p></div>
          <div class="form-grid">
            <label>姓名<input v-model="employee.name" maxlength="80" required /></label>
            <label>私有工作原则<textarea v-model="employee.instruction" rows="6" maxlength="8000" placeholder="例如：负责项目开发，先检查现有实现，完成后验证并汇报结果。"></textarea></label>
          </div>
          <div class="actions end form-actions"><button type="button" class="ghost" @click="emit('cancel')">返回对话</button><button class="primary" :disabled="saving">{{ saving ? '保存中…' : '保存修改' }}</button></div>
        </form>
        <section class="card sleep-card" :class="{ active: !!employee.sleeping }">
          <div class="sleep-row">
            <div class="card-head sleep-head">
              <h3>睡眠模式 <span v-if="employee.sleeping" class="sleep-badge">睡眠中</span></h3>
              <p class="hint">开启后，这位热心市民进入完全休眠：发送私聊或群聊消息不会触发回复，定时任务与待办任务不会启动，思绪也不会生成。关闭后自动唤醒。</p>
            </div>
            <button
              type="button"
              role="switch"
              class="sleep-switch"
              :aria-checked="!!employee.sleeping"
              :aria-label="employee.sleeping ? '关闭睡眠模式' : '开启睡眠模式'"
              :disabled="sleepSaving || deleting || !!resetting"
              @click="emit('toggle-sleep', !employee.sleeping)"
            >
              <span class="switch-track" :class="{ on: !!employee.sleeping }" aria-hidden="true"><span class="switch-thumb"></span></span>
              <span>{{ sleepSaving ? '切换中…' : employee.sleeping ? '已开启' : '已关闭' }}</span>
            </button>
          </div>
        </section>
      </div>
      <div class="side">
        <EmployeeAvatarPicker :key="employee.id" :api="api" :employee-id="employee.id" :name="employee.name" :avatar="employee.avatar" @change="emit('avatar', $event)" />
        <section class="card danger-zone">
          <div class="card-head"><h3>危险操作</h3><p class="hint">清空聊天只删除对话记录。重置会停止并清空所有会话和任务，保留记忆、工作原则、热心市民设置、密码本和浏览器登录。删除会彻底清理定时任务、思绪、任务、会话、记忆、技能/MCP 与仅授权给这位热心市民的密码本条目，保留 Token 统计记录。项目文件不会删除。</p></div>
          <div class="danger-actions">
            <button type="button" class="danger" :disabled="!!resetting || deleting" @click="emit('reset', 'chat')"><Icon name="trash" :size="15" />{{ resetting === 'chat' ? '正在清空…' : '清空聊天记录' }}</button>
            <button type="button" class="danger" :disabled="!!resetting || deleting" @click="emit('reset', 'all')"><Icon name="trash" :size="15" />{{ resetting === 'all' ? '正在重置…' : '重置热心市民' }}</button>
            <button type="button" class="danger" :disabled="deleting || !!resetting" @click="emit('delete')"><Icon name="trash" :size="15" />{{ deleting ? '正在删除…' : '永久删除热心市民' }}</button>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
<style scoped>
.settings-grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(300px, 1fr); gap: 16px; align-items: start; max-width: 1100px; }
.main-col, .side { display: grid; gap: 16px; }
.main-col > .card + .card, .side > .card + .card { margin-top: 0; }
.card-head { display: grid; gap: 2px; margin-bottom: 14px; }
.card-head h3 { display: flex; align-items: center; gap: 8px; font-size: 14px; }
.form-actions { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border); }
.sleep-card.active { border-color: var(--accent); background: color-mix(in srgb, var(--accent-soft) 35%, var(--surface)); }
.sleep-row { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.sleep-head { margin-bottom: 0; }
.sleep-badge { padding: 1px 7px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); font-size: 11px; font-weight: 500; }
.sleep-switch { display: inline-flex; align-items: center; gap: 8px; flex: none; padding: 6px 10px; border: 1px solid var(--border); border-radius: var(--r-md); background: var(--surface); color: var(--text-2); font-size: 12px; font-weight: 500; }
.sleep-switch:hover:not(:disabled) { border-color: var(--border-strong); color: var(--text); }
.switch-track { position: relative; display: inline-flex; align-items: center; width: 32px; height: 18px; padding: 2px; border-radius: 999px; background: var(--border-strong); transition: background .16s ease; }
.switch-track.on { background: var(--accent); }
.switch-thumb { width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgb(15 23 42 / 22%); transition: transform .16s ease; }
.switch-track.on .switch-thumb { transform: translateX(14px); }
.danger-zone { border-color: var(--danger-border); }
.danger-zone h3 { color: var(--danger); }
.danger-actions { display: grid; gap: 8px; }
@media (max-width: 1023px) { .settings-grid { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 639px) { .sleep-row { flex-direction: column; align-items: flex-start; } }
</style>

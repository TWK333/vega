<script setup vapor>
import { ref, onMounted } from "vue";
import { formatBytes } from "./workspace-files.js";
const props = defineProps({ api: Function });
const input = ref("/"), result = ref(null), busy = ref(false), error = ref("");
async function load(path) {
  if (busy.value) return;
  busy.value = true; input.value = path; error.value = "";
  try { result.value = await props.api(`/container-directory?path=${encodeURIComponent(path)}`); }
  catch (e) { error.value = e.message; result.value = null; }
  finally { busy.value = false; }
}
function parent() { return input.value.replace(/\/+$/, "").replace(/\/[^/]*$/, "") || "/"; }
onMounted(() => load("/"));
</script>
<template>
  <section class="container-dir" aria-label="容器目录检查">
    <p>查看当前服务实例的文件名、大小、属主和权限；不会读取文件内容。参数路径可直接粘贴任务回执中的绝对路径。</p>
    <form @submit.prevent="load(input)">
      <button type="button" :disabled="busy || input === '/'" @click="load(parent())">上一级</button>
      <input v-model="input" aria-label="容器内绝对路径" placeholder="/data/files" />
      <button :disabled="busy">{{ busy ? '读取中…' : '查看' }}</button>
    </form>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="result">
      <p>实例：<code>{{ result.instance }}</code>　归档目录：<button type="button" :disabled="busy" @click="load(result.archiveRoot)">{{ result.archiveRoot }}</button></p>
      <table><caption>{{ result.path }}</caption><thead><tr><th>名称</th><th>类型</th><th>大小</th><th>UID:GID</th><th>权限</th></tr></thead>
        <tbody><tr v-for="item in result.items" :key="item.path"><td><button v-if="item.accessible" type="button" :disabled="busy" @click="load(item.path)">{{ item.name }}</button><span v-else>{{ item.name }}</span></td><td>{{ {dir:'目录',file:'文件',link:'链接',special:'特殊文件'}[item.kind] }}</td><td>{{ item.kind === 'file' ? formatBytes(item.size) : '—' }}</td><td>{{ item.uid }}:{{ item.gid }}</td><td>{{ item.mode }}</td></tr></tbody>
      </table>
      <p v-if="!result.items.length">空目录</p><p v-if="result.truncated">仅显示前 500 项，可输入完整路径直接定位。</p>
    </template>
  </section>
</template>
<style scoped>
.container-dir { padding: 1rem; overflow: auto; min-height: 0; }
form { display: flex; gap: .5rem; } input { flex: 1; min-width: 0; }
table { border-collapse: collapse; width: 100%; } caption,td,th { text-align: left; padding: .4rem; overflow-wrap: anywhere; }
</style>

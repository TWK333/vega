import { reactive } from "vue";
import { clearAttachments } from "./attachments.js";

const STORAGE_KEY = "vega:group-drafts:v1";
const PERSIST_DEBOUNCE_MS = 250;
const MAX_STORED_GROUPS = 30;
const MAX_SUB_DRAFTS_PER_GROUP = 20;

const buckets = new Map();
let hydratedFromStorage = false;
let persistTimer = null;

function createComposerState(seed) {
  return reactive({
    text: typeof seed?.text === "string" ? seed.text : "",
    attachments: [],
    quote: seed?.quote && typeof seed.quote === "object" ? { ...seed.quote } : undefined,
    taskRefs: Array.isArray(seed?.taskRefs) ? seed.taskRefs.map((item) => ({ ...item })) : [],
  });
}

function isPersistableEmpty(state) {
  if (!state) return true;
  const text = String(state.text || "");
  return !text && !state.quote && !(state.taskRefs?.length > 0);
}

function serializeComposer(state) {
  if (isPersistableEmpty(state)) return null;
  const out = {};
  if (state.text) out.text = String(state.text);
  if (state.quote) {
    out.quote = {
      seq: state.quote.seq,
      text: state.quote.text,
      role: state.quote.role,
      ...(state.quote.author ? { author: { ...state.quote.author } } : {}),
    };
  }
  if (state.taskRefs?.length) {
    out.taskRefs = state.taskRefs.slice(-5).map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      ...(item.chainId ? { chainId: item.chainId } : {}),
      ...(item.chainSeq != null ? { chainSeq: item.chainSeq } : {}),
      ...(item.intent ? { intent: item.intent } : {}),
    }));
  }
  return out;
}

function getStorage() {
  try {
    if (typeof sessionStorage !== "undefined") return sessionStorage;
  } catch {}
  return null;
}

function bucketKey(groupId, userId = "") {
  return `${String(userId || "")}\x1f${String(groupId || "")}`;
}

function ensureBucket(key, seed) {
  let entry = buckets.get(key);
  if (!entry) {
    const main = createComposerState(seed?.main);
    const topics = new Map();
    const bots = new Map();
    if (seed?.topics && typeof seed.topics === "object") {
      for (const [taskId, draft] of Object.entries(seed.topics)) {
        if (taskId) topics.set(taskId, createComposerState(draft));
      }
    }
    if (seed?.bots && typeof seed.bots === "object") {
      for (const [botId, draft] of Object.entries(seed.bots)) {
        if (botId) bots.set(botId, createComposerState(draft));
      }
    }
    entry = {
      key,
      touchedAt: Number(seed?.touchedAt) || Date.now(),
      main,
      topics,
      bots,
      getTopic(taskId) {
        const id = String(taskId || "");
        if (!id) return main;
        let state = topics.get(id);
        if (!state) {
          state = createComposerState();
          topics.set(id, state);
        }
        entry.touchedAt = Date.now();
        return state;
      },
      getBot(botId) {
        const id = String(botId || "");
        if (!id) return main;
        let state = bots.get(id);
        if (!state) {
          state = createComposerState();
          bots.set(id, state);
        }
        entry.touchedAt = Date.now();
        return state;
      },
    };
    buckets.set(key, entry);
  }
  return entry;
}

function hydrateFromStorage() {
  if (hydratedFromStorage) return;
  hydratedFromStorage = true;
  const storage = getStorage();
  if (!storage) return;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return;
    for (const [key, seed] of Object.entries(parsed)) {
      if (key && seed && typeof seed === "object") ensureBucket(key, seed);
    }
  } catch {}
}

/** Immediately serialize all non-empty group drafts (text, quote, taskRefs) to sessionStorage. */
export function flushGroupDrafts() {
  clearTimeout(persistTimer);
  persistTimer = null;
  const storage = getStorage();
  if (!storage) return;
  try {
    const entries = [...buckets.values()]
      .sort((a, b) => (b.touchedAt || 0) - (a.touchedAt || 0));
    const payload = {};
    let count = 0;
    for (const entry of entries) {
      if (count >= MAX_STORED_GROUPS) break;
      const main = serializeComposer(entry.main);
      const topics = {};
      let topicCount = 0;
      for (const [taskId, state] of entry.topics) {
        if (topicCount >= MAX_SUB_DRAFTS_PER_GROUP) break;
        const serialized = serializeComposer(state);
        if (serialized) {
          topics[taskId] = serialized;
          topicCount++;
        }
      }
      const bots = {};
      let botCount = 0;
      for (const [botId, state] of entry.bots) {
        if (botCount >= MAX_SUB_DRAFTS_PER_GROUP) break;
        const serialized = serializeComposer(state);
        if (serialized) {
          bots[botId] = serialized;
          botCount++;
        }
      }
      if (!main && !topicCount && !botCount) continue;
      payload[entry.key] = {
        touchedAt: entry.touchedAt || Date.now(),
        ...(main ? { main } : {}),
        ...(topicCount ? { topics } : {}),
        ...(botCount ? { bots } : {}),
      };
      count++;
    }
    if (count === 0) storage.removeItem(STORAGE_KEY);
    else storage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {}
}

/** Schedule a debounced write of group drafts to sessionStorage. */
export function persistGroupDraftsSoon(groupId, userId = "") {
  if (groupId) {
    const entry = buckets.get(bucketKey(groupId, userId));
    if (entry) entry.touchedAt = Date.now();
  }
  clearTimeout(persistTimer);
  persistTimer = setTimeout(flushGroupDrafts, PERSIST_DEBOUNCE_MS);
}

/**
 * Retrieve (or create) the persistent composer draft bucket for a group.
 * Text, quote, and taskRefs survive group switches, view switches, and page reloads via sessionStorage;
 * binary attachments survive in-memory switches without exceeding sessionStorage quotas.
 */
export function getGroupDrafts(groupId, userId = "") {
  hydrateFromStorage();
  const key = bucketKey(groupId || "__empty__", userId);
  const entry = ensureBucket(key);
  entry.touchedAt = Date.now();
  return entry;
}

/** Clear one group's drafts (or all groups when `groupId` is omitted), revoking any local preview URLs. */
export function clearGroupDrafts(groupId, userId = "") {
  const clearEntry = (entry) => {
    entry.main.text = "";
    clearAttachments(entry.main.attachments);
    entry.main.quote = undefined;
    entry.main.taskRefs = [];
    for (const state of entry.topics.values()) clearAttachments(state.attachments);
    entry.topics.clear();
    for (const state of entry.bots.values()) clearAttachments(state.attachments);
    entry.bots.clear();
  };
  if (groupId) {
    const key = bucketKey(groupId, userId);
    const entry = buckets.get(key);
    if (entry) {
      clearEntry(entry);
      buckets.delete(key);
    }
  } else {
    for (const entry of buckets.values()) clearEntry(entry);
    buckets.clear();
  }
  flushGroupDrafts();
}

/** Reset internal hydration flag (primarily for test isolation). */
export function resetGroupDraftsForTest() {
  clearTimeout(persistTimer);
  persistTimer = null;
  for (const entry of buckets.values()) {
    clearAttachments(entry.main.attachments);
    for (const state of entry.topics.values()) clearAttachments(state.attachments);
    for (const state of entry.bots.values()) clearAttachments(state.attachments);
  }
  buckets.clear();
  hydratedFromStorage = false;
}

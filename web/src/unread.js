import { getCurrentInstance, onBeforeUnmount, onMounted, ref, watch } from "vue";
// Unread badges for employee chats and groups. The server keeps one read marker per user and conversation
// (POST …/read); a conversation on screen is marked read, other new messages update counts incrementally
// (when `options.incremental` is enabled or event carries `data.unread`) or refresh on demand.
// `app()` returns the App state lazily, so this can be set up before that state is declared.
export function useUnread(app, options = {}) {
  const incremental = Boolean(options?.incremental);
  const visible = ref(typeof document === "undefined" || !document.hidden);
  const viewing = (id) => {
    const a = app();
    return visible.value && a.view.value === "employee" && !a.creatingEmployee.value && !a.employeeSession.value && a.employeeTab.value === "chat" && a.selectedEmployee.value === id;
  };
  const viewingGroup = (id) => {
    const a = app();
    return visible.value && a.view.value === "group" && a.selectedGroup?.value === id;
  };
  const entry = (id) => app().employees.value.find((e) => e.id === id);
  const entryBySession = (session) => app().employees.value.find((e) => e.chatSession === session);
  const groupEntry = (id) => app().groups.value.find((g) => g.id === id);

  let refreshing = null, again = false;
  async function refresh() {
    if (refreshing) { again = true; return refreshing; }
    refreshing = (async () => {
      try {
        do {
          again = false;
          for (const row of await app().api("/employees")) {
            const e = entry(row.id);
            if (e) Object.assign(e, { unread: viewing(row.id) ? 0 : row.unread, chatSession: row.chatSession });
          }
        } while (again);
      } finally { refreshing = null; }
    })();
    return refreshing;
  }

  let marking = false;
  async function markEmployee(targetId) {
    const id = targetId ?? app().selectedEmployee.value;
    if (marking || !id || !viewing(id)) return;
    marking = true;
    try { await app().api(`/employees/${id}/chat/read`, "POST", {}); const e = entry(id); if (e) e.unread = 0; }
    finally { marking = false; }
  }

  /** Increment one employee's unread count locally (+delta) without refetching `/api/employees`. */
  function incrementEmployee(idOrSession, delta = 1) {
    const e = entry(idOrSession) || entryBySession(idOrSession);
    if (!e) return 0;
    if (viewing(e.id)) {
      e.unread = 0;
      app().background(markEmployee(e.id));
      return 0;
    }
    const next = Math.max(0, (Number(e.unread) || 0) + (Number(delta) || 0));
    e.unread = next;
    return next;
  }

  /** Set a single employee's unread count (and optional chatSession) locally. */
  function setEmployeeUnread(id, count, chatSession) {
    const e = entry(id);
    if (!e) return;
    e.unread = viewing(e.id) ? 0 : Math.max(0, Number(count) || 0);
    if (chatSession !== undefined) e.chatSession = chatSession;
  }

  /** Patch a single employee's unread/chatSession fields from an incremental SSE payload or detail response. */
  function updateEmployee(patch) {
    if (!patch?.id) return;
    const e = entry(patch.id);
    if (!e) return;
    if (typeof patch.unread === "number") e.unread = viewing(e.id) ? 0 : Math.max(0, patch.unread);
    if (patch.chatSession !== undefined) e.chatSession = patch.chatSession;
  }

  /** Increment one group's unread count locally unless it is currently visible on screen. */
  function incrementGroup(id, delta = 1) {
    const g = groupEntry(id);
    if (!g) return 0;
    if (viewingGroup(id)) {
      g.unread = 0;
      return 0;
    }
    const next = Math.max(0, (Number(g.unread) || 0) + (Number(delta) || 0));
    g.unread = next;
    return next;
  }

  /** Set one group's unread count locally. */
  function setGroupUnread(id, count) {
    const g = groupEntry(id);
    if (!g) return;
    g.unread = viewingGroup(id) ? 0 : Math.max(0, Number(count) || 0);
  }

  /** A new message: mark the employee chat on screen read, else apply local +1 / authoritative count or refresh. */
  function onEvent(event) {
    if (!event || event.type !== "message_end" || !event.session) return;
    const a = app();
    if (event.session === a.employee.value?.chatSession && viewing(a.selectedEmployee.value)) {
      a.background(markEmployee());
      return;
    }
    const target = entryBySession(event.session);
    if (!target) return;
    if (typeof event.data?.unread === "number") {
      setEmployeeUnread(target.id, event.data.unread);
      return;
    }
    if (incremental || event.local === true) {
      incrementEmployee(target.id, 1);
      return;
    }
    a.background(refresh());
  }

  function groupRead(id) {
    const g = groupEntry(id);
    if (g) g.unread = 0;
  }

  // Opening an employee chat (or coming back to the tab) marks it read.
  watch(() => { const a = app(); return [a.selectedEmployee.value, a.view.value, a.employeeTab.value, a.employeeSession.value, visible.value, entry(a.selectedEmployee.value)?.unread]; }, () => {
    const a = app();
    if (viewing(a.selectedEmployee.value) && entry(a.selectedEmployee.value)?.unread) a.background(markEmployee());
  });

  const track = () => { visible.value = !document.hidden; };
  if (getCurrentInstance() && typeof document !== "undefined") {
    onMounted(() => document.addEventListener("visibilitychange", track));
    onBeforeUnmount(() => document.removeEventListener("visibilitychange", track));
  }

  return {
    onEvent,
    groupRead,
    incrementEmployee,
    setEmployeeUnread,
    updateEmployee,
    incrementGroup,
    setGroupUnread,
    markEmployee,
    refresh,
  };
}

import { mount, signal, computed, host, View, Text, Scroll } from "nsh";
import { Button, Checkbox, Input } from "nsh/base";
import { cond, each } from "nsh:rt";

// Official Vibex Workspace TODO plugin (nsh/js 0.11 + @vibex/api HostChannel).
// Renders natively through GPUI using semantic theme classes so it adapts
// automatically to Light, Dark, and custom plugin themes.

const PRIORITIES = ["low", "medium", "high"];
const PRIORITY_LABELS = { low: "LOW", medium: "MED", high: "HIGH" };
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

const workspaceId = signal("global");
const workspaceName = signal("Workspace");
const tasks = signal([]);
const draft = signal("");
const filter = signal("all"); // "all" | "active" | "done"
const draftPriority = signal("medium");
const loading = signal(true);
const statusMessage = signal("");

let persistSeq = 0;

function storageKeyFor(wsId) {
  return `todos:v1:${wsId || "global"}`;
}

function nextPriority(current) {
  const idx = PRIORITIES.indexOf(current);
  return PRIORITIES[(idx + 1) % PRIORITIES.length];
}

function sortTasks(list) {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    const ra = PRIORITY_RANK[a.priority] ?? 1;
    const rb = PRIORITY_RANK[b.priority] ?? 1;
    if (ra !== rb) return ra - rb;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

const openCount = computed(() => tasks().filter((t) => !t.done).length);
const doneCount = computed(() => tasks().filter((t) => t.done).length);
const totalCount = computed(() => tasks().length);

const filteredTasks = computed(() => {
  const mode = filter();
  const list = sortTasks(tasks());
  if (mode === "active") return list.filter((t) => !t.done);
  if (mode === "done") return list.filter((t) => t.done);
  return list;
});

async function syncStatusBadge(list) {
  const remaining = list.filter((t) => !t.done).length;
  try {
    await host.call("vibex.ui.setStatusBadge", {
      text: remaining > 0 ? `TODO ${remaining}` : null,
    });
  } catch {
    // Badge sync is optional when notifications capability is revoked.
  }
}

async function persistTasks(nextList) {
  const seq = ++persistSeq;
  const key = storageKeyFor(workspaceId());
  tasks.set(nextList);
  await syncStatusBadge(nextList);
  try {
    await host.call("vibex.storage.kv.set", {
      key,
      value: { items: nextList, updatedAt: Date.now() },
    });
    if (seq === persistSeq) {
      statusMessage.set("");
    }
  } catch (err) {
    if (seq === persistSeq) {
      statusMessage.set(`Save failed: ${err?.message || "storage unavailable"}`);
    }
  }
}

async function loadWorkspaceTasks() {
  loading.set(true);
  statusMessage.set("");
  let ws = null;
  try {
    ws = await host.call("vibex.workspace.activeWorkspace", {});
  } catch {
    ws = null;
  }

  const wsId = ws?.workspaceId || ws?.id || "global";
  const wsTitle = ws?.projectName || ws?.name || "Workspace";
  workspaceId.set(wsId);
  workspaceName.set(wsTitle);

  try {
    const saved = await host.call("vibex.storage.kv.get", {
      key: storageKeyFor(wsId),
    });
    const storedItems = Array.isArray(saved?.value?.items)
      ? saved.value.items
      : Array.isArray(saved?.items)
        ? saved.items
        : null;

    if (storedItems) {
      tasks.set(storedItems);
      await syncStatusBadge(storedItems);
    } else {
      const seeded = [
        {
          id: `seed-1-${Date.now()}`,
          title: "Review workspace changes and open tasks",
          done: false,
          priority: "high",
          createdAt: Date.now(),
        },
        {
          id: `seed-2-${Date.now() + 1}`,
          title: "Add your next milestone above",
          done: false,
          priority: "medium",
          createdAt: Date.now() - 1000,
        },
      ];
      await persistTasks(seeded);
    }
  } catch {
    tasks.set([]);
  } finally {
    loading.set(false);
  }
}

function addTask(rawTitle) {
  const title = String(rawTitle ?? draft()).trim();
  if (!title) return;
  const item = {
    id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title,
    done: false,
    priority: draftPriority(),
    createdAt: Date.now(),
  };
  draft.set("");
  persistTasks([item, ...tasks()]).catch(() => {});
}

function toggleTask(id, nextDone) {
  const next = tasks().map((t) =>
    t.id === id ? { ...t, done: typeof nextDone === "boolean" ? nextDone : !t.done } : t,
  );
  persistTasks(next).catch(() => {});
}

function cycleTaskPriority(id) {
  const next = tasks().map((t) =>
    t.id === id ? { ...t, priority: nextPriority(t.priority || "medium") } : t,
  );
  persistTasks(next).catch(() => {});
}

function removeTask(id) {
  const next = tasks().filter((t) => t.id !== id);
  persistTasks(next).catch(() => {});
}

function clearCompleted() {
  const completed = doneCount();
  if (completed === 0) return;
  const next = tasks().filter((t) => !t.done);
  persistTasks(next).catch(() => {});
  host
    .call("vibex.ui.toast", {
      title: "Workspace TODO",
      message: `Cleared ${completed} completed task${completed === 1 ? "" : "s"}`,
      level: "info",
    })
    .catch(() => {});
}

function filterPill(id, labelFn) {
  return Button({
    get selected() {
      return filter() === id;
    },
    get class() {
      return filter() === id
        ? "px-2.5 py-1 rounded-md bg-primary"
        : "px-2.5 py-1 rounded-md bg-muted";
    },
    onPress: () => filter.set(id),
    children: Text({
      get class() {
        return filter() === id
          ? "text-xs font-medium text-primary-foreground"
          : "text-xs font-medium text-muted-foreground";
      },
      children: labelFn,
    }),
  });
}

function priorityBadge(item) {
  return Button({
    class: "px-1.5 py-0.5 rounded border border-border bg-secondary",
    accessibilityLabel: "Cycle task priority",
    onPress: () => cycleTaskPriority(item().id),
    children: Text({
      class: "text-[10px] font-semibold text-secondary-foreground",
      children: () => PRIORITY_LABELS[item().priority] || "MED",
    }),
  });
}

function taskRow(item) {
  return View({
    class: "flex-row items-center gap-2 px-2.5 py-2 rounded-md border border-border bg-card",
    children: [
      Checkbox({
        get checked() {
          return Boolean(item().done);
        },
        accessibilityLabel: "Toggle task completion",
        indicatorClass:
          "w-4 h-4 rounded border border-border items-center justify-center bg-background checked:bg-primary checked:border-primary",
        indicator: cond(
          () => Boolean(item().done),
          () => Text({ class: "text-[10px] font-bold text-primary-foreground", children: "✓" }),
          () => null,
        ),
        onChange: (event) => {
          const checked = typeof event === "boolean" ? event : Boolean(event?.checked);
          toggleTask(item().id, checked);
        },
      }),
      View({
        class: "flex-1 min-w-0",
        children: Text({
          get class() {
            return item().done
              ? "text-sm text-muted-foreground line-through"
              : "text-sm text-foreground";
          },
          children: () => item().title,
        }),
      }),
      priorityBadge(item),
      Button({
        class: "px-1.5 py-0.5 rounded bg-muted",
        accessibilityLabel: "Delete task",
        onPress: () => removeTask(item().id),
        children: Text({
          class: "text-xs text-muted-foreground",
          children: "×",
        }),
      }),
    ],
  });
}

function App() {
  return View({
    class: "flex-1 flex-col bg-background p-3 gap-3",
    children: [
      // Header bar
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          View({
            class: "flex-col gap-0.5 flex-1 min-w-0",
            children: [
              Text({
                class: "text-sm font-semibold text-foreground",
                children: "Workspace TODO",
              }),
              Text({
                class: "text-xs text-muted-foreground",
                children: () => `${workspaceName()} · ${openCount()} open / ${totalCount()} total`,
              }),
            ],
          }),
          Button({
            class: "px-2 py-1 rounded-md border border-border bg-secondary",
            accessibilityLabel: "Cycle default priority",
            onPress: () => draftPriority.set(nextPriority(draftPriority())),
            children: Text({
              class: "text-xs font-medium text-secondary-foreground",
              children: () => `Priority: ${PRIORITY_LABELS[draftPriority()]}`,
            }),
          }),
        ],
      }),

      // Add task input row
      View({
        class: "flex-row items-center gap-2",
        children: [
          Input({
            class:
              "flex-1 h-8 px-2.5 rounded-md border border-input bg-card text-sm text-foreground",
            placeholder: "Add a workspace task",
            get value() {
              return draft();
            },
            onChange: (event) => {
              const nextVal = typeof event === "string" ? event : String(event?.value ?? "");
              draft.set(nextVal);
            },
            onSubmit: (event) => {
              addTask(event?.text ?? draft());
            },
          }),
          Button({
            class: "h-8 px-3 rounded-md bg-primary items-center justify-center",
            onPress: () => addTask(draft()),
            children: Text({
              class: "text-xs font-semibold text-primary-foreground",
              children: "Add",
            }),
          }),
        ],
      }),

      // Filter toolbar
      View({
        class: "flex-row items-center justify-between gap-2",
        children: [
          View({
            class: "flex-row items-center gap-1.5",
            children: [
              filterPill("all", () => `All (${totalCount()})`),
              filterPill("active", () => `Open (${openCount()})`),
              filterPill("done", () => `Done (${doneCount()})`),
            ],
          }),
          cond(
            () => doneCount() > 0,
            () =>
              Button({
                class: "px-2 py-1 rounded-md bg-muted",
                onPress: () => clearCompleted(),
                children: Text({
                  class: "text-xs text-muted-foreground",
                  children: "Clear done",
                }),
              }),
            () => null,
          ),
        ],
      }),

      // Optional inline error status
      cond(
        () => statusMessage().length > 0,
        () =>
          View({
            class: "px-2.5 py-1.5 rounded-md border border-border bg-muted",
            children: Text({
              class: "text-xs text-destructive",
              children: () => statusMessage(),
            }),
          }),
        () => null,
      ),

      // Task list body
      Scroll({
        class: "flex-1",
        contentClass: "flex-col gap-1.5 pb-2",
        children: cond(
          () => loading(),
          () =>
            View({
              class: "py-6 items-center justify-center",
              children: Text({
                class: "text-xs text-muted-foreground",
                children: "Loading tasks",
              }),
            }),
          () =>
            cond(
              () => filteredTasks().length === 0,
              () =>
                View({
                  class: "py-8 px-4 rounded-md border border-border bg-card items-center gap-1",
                  children: [
                    Text({
                      class: "text-sm font-medium text-foreground",
                      children: "All caught up",
                    }),
                    Text({
                      class: "text-xs text-muted-foreground",
                      children: "Add a task above to track work in this workspace.",
                    }),
                  ],
                }),
              () =>
                each(
                  () => filteredTasks(),
                  (item) => taskRow(item),
                  (item) => item.id,
                ),
            ),
        ),
      }),
    ],
  });
}

host.on("workspace.changed", () => {
  loadWorkspaceTasks().catch(() => {});
});

host.on("visibility", (state) => {
  if (state === "visible") {
    loadWorkspaceTasks().catch(() => {});
  }
});

mount(() => App());
loadWorkspaceTasks().catch(() => {});

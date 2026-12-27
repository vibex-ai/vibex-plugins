import { host, vibex } from "@vibex-ai/api";
import { mount, signal, View, Text, Button } from "@vibex-ai/ui";

const mode = signal("redact");
const locale = signal("en");

async function refresh() {
  const [locRes, setRes] = await Promise.allSettled([
    vibex.app.locale(),
    vibex.app.settings(),
  ]);
  if (locRes.status === "fulfilled" && locRes.value) {
    const raw = String(locRes.value.locale || locRes.value.bcp47 || "en").toLowerCase();
    locale.set(raw.startsWith("zh") ? "zh-CN" : "en");
  }
  if (setRes.status === "fulfilled" && setRes.value && setRes.value.values) {
    mode.set(setRes.value.values.mode === "block" ? "block" : "redact");
  }
}

host.on("settings.changed", () => {
  refresh().catch(() => {});
});

function App() {
  return View({
    class: "size-full p-3 bg-background flex-col gap-2.5",
    children: [
      Text({
        class: "text-sm font-semibold text-foreground",
        children: () => (locale() === "zh-CN" ? "模型网关脱敏守卫" : "PII & Secret Guard"),
      }),
      Text({
        class: "text-xs text-muted-foreground",
        children: () =>
          locale() === "zh-CN"
            ? "当前模式：" + (mode() === "block" ? "HTTP 403 拦截" : "实时脱敏放行")
            : "Active mode: " + (mode() === "block" ? "Block (HTTP 403)" : "In-flight Redact"),
      }),
      Button({
        class: "h-8 px-3 rounded-lg bg-primary items-center justify-center",
        onPress: () => vibex.ui.openSlot({ viewId: "pii-guard-console" }),
        children: Text({
          class: "text-xs font-semibold text-primary-foreground",
          children: () => (locale() === "zh-CN" ? "打开守卫面板" : "Open Console"),
        }),
      }),
    ],
  });
}

mount(() => App());
refresh().catch(() => {});

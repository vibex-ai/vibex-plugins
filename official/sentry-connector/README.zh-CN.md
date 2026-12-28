# Sentry

在 Vibex 里直接查看 Sentry 的线上报错、错误堆栈和发生位置，一键交给 Agent 排查修复，支持云端版和自托管版。

## 你可以用它做什么

- **快速定位报错**：按项目、状态和关键词筛选异常，直接查看错误级别、发生次数、堆栈信息和发布版本。
- **一键交给 Agent 修 Bug**：把报错详情和堆栈直接发送到当前会话，让 Agent 帮你找原因、写修复补丁。
- **闭环处理**：修完可以直接把问题标为「已解决」或「已忽略」，也可以在异常下补充排查笔记。
- **新报错提醒**：支持接收实时告警，也支持开启定时自动检查新增未解决报错。

## 开始使用

1. 在 Sentry 中创建一个包含 `project:read`、`event:read`、`event:write` 权限的 **Auth Token**。
2. 打开 **配置中心 → 插件 → Sentry → 配置**：
   - 填入认证令牌（`authToken`）和组织标识（`organization`），可选填项目标识（`project`）。
   - 如果使用自托管 Sentry，把服务地址（`baseUrl`）改成你的实例地址。
   - 如需接收实时告警，填写 `webhookSecret` 并将 Sentry Webhook 指向 `POST /webhooks/plugins/sentry-connector/sentry-events`。
3. 点击右侧栏 **Sentry** 图标开始排查，或直接问 Agent：*「列出当前未解决的 Sentry 报错并分析原因。」*

> **安全提示**：认证令牌保存在系统钥匙串里，插件本身看不到明文。

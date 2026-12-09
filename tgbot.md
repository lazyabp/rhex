建议第一版做成“**发帖成功后异步入队，由 worker 推送到 TG**”。业务上是同步分发，但不要在发帖请求里直接调用 Telegram API。

## 1. 推荐架构

当前所有发帖入口最终都走 `src/lib/post-create-execution.ts:60`。成功后已有 `post.create.after` hook（`post-create-execution.ts:138-148`），但它不适合直接发 TG：

- hook 默认约 2 秒超时；
- payload 只有 `postId/boardId/authorId/postType/status`，没有 `slug`、`isVirtual`、正文；
- 没有重试。

推荐落点：

1. `executePostCreation()` 成功后，只在 `!result.shouldPending` 时入队：
   `enqueueBackgroundJob("telegram.sync-post", { postId: result.post.id })`
2. 新增 handler，在 worker 中重新读库：
   - 读帖子、作者 `isVirtual`、节点、公开正文；
   - 读后台配置；
   - 关键词过滤；
   - 调 Telegram Bot API。
3. 失败交给现有 background job 重试/死信机制。

项目已有完整队列：`src/lib/background-jobs.ts`、`background-job-envelope.ts`、`scripts/worker.ts`。新 handler 只要在 `src/lib/background-job-handlers.ts` 注册即可。

## 2. 后台配置项建议

建议拆成两类存储：

| 配置 | 存放位置 | 说明 |
|---|---|---|
| `enabled` | `appStateJson.__siteSettings` | 总开关 |
| `chatId` | `appStateJson` | `@channel` 或 `-100...` 数字 ID |
| `mustKeywords` | `appStateJson` | 必须包含关键词 |
| `excludeKeywords` | `appStateJson` | 不能包含关键词 |
| `ignoreVirtualAuthors` | `appStateJson` | 忽略会员池用户 |
| `parseMode` / 是否带摘要 / 是否带链接 | `appStateJson` | 消息格式 |
| `botToken` | `sensitiveStateJson.__siteSensitiveSettings` | 不能放普通设置，不能下发前端 |

沿用现有 `resolveXxx/mergeXxx` 模式即可，无需新增数据库字段。注意：当前管理端 site-settings API 会把 `sensitiveStateJson` 原文返回给有权限的管理员，所以至少前端要掩码显示，且绝不能把 bot token 写入日志或任务 payload。

后台建议新增独立分区“**TG Bot 同步**”，并加：

- “测试连接”按钮：调 `getMe`，只返回 bot 用户名，不返回 token。
- “发送测试消息”按钮：显式点击后才发。

## 3. 过滤规则建议

直接复用 `src/lib/collector/rules.ts`：

- `parseKeywordList()`：支持逗号、中文逗号、换行。
- `matchesMustKeywords()`：当前语义是“任一命中即可”。
- `matchesExcludeKeywords()`：命中任一排除词就不推。

匹配文本建议用：

```ts
post.title + getPublicPostContentText(post.content)
```

也就是 `src/lib/post-content.ts:173` 的公开正文，绝不要用 `getAllPostContentText()`，否则可能把登录/回复/付费解锁内容推到公开频道。

第一版建议：

- 必须关键词：任一命中即可。
- 禁止关键词：任一命中即排除。
- 不做正则，避免性能和注入式配置风险。
- 标题和正文都参与匹配，统一转小写。

## 4. 关于“忽略会员池用户”

这个开关要特别说明：本项目的开放 API 发帖和采集器发帖都使用 `isVirtual: true` 的会员池作者。所以打开这个开关后，被忽略的不只是“自动生成的用户”，还包括：

- 开放 API 发的帖；
- 网站/TG 采集器发的帖。

需要你确认这是否符合预期。如果只想忽略开放 API、不忽略采集器，需要增加来源字段或按入口传参区分，不能只靠 `isVirtual`。

## 5. Telegram API 注意点

当前 Bot API 规则：

- 接口：`https://api.telegram.org/bot<TOKEN>/<METHOD>`
- `sendMessage` 文本最多 4096 字符；媒体 caption 最多 1024 字符。
- 单聊约 1 条/秒，群组约 20 条/分钟，全局约 30 条/秒；超限返回 429 和 `retry_after`。
- 公开频道可用 `@channelname`；私有频道/超级群组必须用 `-100...` 数字 ID。
- Bot 必须是频道管理员并有发消息权限，否则会报 `chat not found`。

项目已有 `safeOutboundFetch()`（`src/lib/safe-outbound-http.ts`），它做公网 IP 校验、DNS pinning、禁止内网目标，可以直接用来请求 `api.telegram.org`，不需要新增域名白名单。

但要注意：Bot Token 在 URL path 里，日志、错误堆栈、任务 payload 都不能记录完整 URL。

## 6. 幂等和限流

ativity 是第一版最容易漏的点：

- `BackgroundJobEnvelope` 有 `idempotencyKey`，但公开的 `enqueueBackgroundJob()` 目前未暴露该参数；
- 建议扩展 options，支持 `idempotencyKey: tg-sync:${postId}`；
- 更稳妥的是在数据库记录“该帖已推送”，防止重试或重复入队造成频道重复消息；
- 429 要按 `retry_after` 延迟重投；
- 400/401/403 这类配置错误应视为永久失败，直接进死信，不要反复重试。

## 7. 消息内容建议

第一版建议只发：

- 标题
- 节点名
- 作者显示名
- 公开正文摘要，按 4000 字符内截断
- “查看原帖”链接

链接用 `getConfiguredSiteOrigin()` + `getCanonicalPostPath()`，不要用 Request 的 Host 头，否则 worker 里可能生成 `localhost` 或内网域名。

封面图建议第二版再加，因为 `sendPhoto` 需要公网可访问 URL，且 caption 只有 1024 字符。第一版先做纯文本 + 原帖链接，稳定性更高。

## 8. 我建议的第一版范围

- 只推 `NORMAL` 已发布帖；`PENDING` 不推，审核通过后再补推可放第二版。
- 单个目标频道/群组。
- 纯文本 + 原帖链接，不推附件和隐藏内容。
- 必须/禁止关键词均按“任一命中”处理。
- 可配置是否忽略 `isVirtual` 作者。
- 异步队列 + 幂等 + 失败重试。
- 后台配置、测试连接、发送测试消息。

## 9. 需要你确认的点

1. 只推普通会员人工发帖，还是开放 API / 采集器也要推？
2. 待审核帖审核通过后，是否需要补推？
3. 关键词“必须包含”是任一命中，还是全部命中？
4. 目标是固定一个频道/群组，还是不同节点推不同频道？
5. 消息里是否要带封面图、作者、节点、原帖链接？
6. Bot Token 是否只允许超级管理员配置？

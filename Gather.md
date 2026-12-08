我先把两张原型图中的字段与现有系统的任务、RSS、AI 审核能力对齐，再给出分阶段方案；本轮不修改任何代码。
本轮只做方案设计，未改动任何代码。下面是结合两张原型图和 Rhex 现有架构给出的开发方案。

## 一、总体结论

建议新增一个独立的「采集中心」业务域，不扩展开放发帖 API，而是复用现有发帖主链路 `executePostCreation → createPostFlow`。这样节点权限、敏感词、审核、插件 Hook、附件上传等能力都能直接沿用，采集只负责"把外部内容变成合法帖子参数"。

原型图体现的核心功能：

- 来源类型：TG 采集、网站采集，以及预留的分类信息、招聘求职、本地服务岗、文章、小红书等标签页
- 来源配置：频道/网站 URL、来源名称、必须包含关键词、过滤关键词、指定删除内容、正文最少字数、每次最多采集、发布状态
- 内容清洗：过滤联系方式和广告格式、过滤纯表情内容、按行删除命中图片 URL/链接/固定文字
- 流程约定：先在采集页保存配置并手动测试，再创建定时任务
- 发布去向：指定节点，进入审核或直接发布

## 二、分层架构

| 层 | 职责 | 可复用现有能力 |
|---|---|---|
| 配置层 | 采集来源、规则、目标节点、发布状态 | 后台 `createAdminRouteHandler`、`SiteSetting`、admin 导航 |
| 调度层 | 定时任务、手动测试、重试、并发控制 | `src/lib/background-jobs.ts`、`scripts/worker.ts`、Redis 租约 |
| 采集适配层 | Telegram / 网站 / 后续扩展类型的抓取 | `src/lib/safe-outbound-http.ts`、`src/lib/rss-harvest-feed.ts` 的 `safeOutboundFetch` + `XMLParser` + `parseFeedXml` |
| 清洗层 | 关键词过滤、删除指定片段、联系方式/广告/纯表情过滤、最小字数 | `src/lib/content-safety.ts`、`enforceSensitiveText` |
| 去重层 | 外部 ID、URL、内容指纹、近似重复 | 新增采集条目表 |
| AI 合规层 | 风险分类、建议动作、敏感信息识别 | `src/lib/ai-reply-config.ts`、`resolveAiProvider`、`runAiTask`、现有 AI 日限额 |
| 发布层 | 写入帖子、进入审核/直接发布 | `src/lib/post-create-execution.ts`，开放 API 已加的 `skipPostInterval` |
| 观测层 | 运行日志、失败原因、AI 判定依据、人工复核队列 | `AdminLog`、后台列表页模式 |

## 三、采集源实现建议

### 1. Telegram 频道

三种接入方式，需要您先确认：

| 方式 | 优点 | 限制 |
|---|---|---|
| 公开频道网页预览 `https://t.me/s/<channel>` | 无需账号/凭据，先做 MVP | 依赖页面结构、可能有访问频率限制、历史有限 |
| Telegram Bot API | 官方接口、稳定 | 需要 Bot Token；机器人需被加入频道；读取历史能力受限 |
| MTProto 用户客户端 | 能力最完整 | 需要手机号/session，账号风控与合规风险高，建议后期插件化 |

建议一期用"公开频道网页预览"，并把抓取器做成适配器接口，后续可插拔 Bot API/MTProto。

### 2. 网站采集

按原型图提示的降级链：

1. RSS/Atom：直接复用 `parseFeedXml`，成本最低
2. Sitemap：解析 sitemap index，取最近更新的 URL
3. 列表页 + 公开详情页：抽取标题、时间、正文、作者
4. 通用正文提取：建议引入 `@mozilla/readability` + `linkedom`（或等价库），处理无 RSS 的网站

必须遵守：`robots.txt`、站点服务条款、请求频率限制、User-Agent 标识、超时与最大响应体限制，全部通过 `safeOutboundFetch` 做 SSRF 防护。

## 四、数据模型建议（新增，不动现有表）

| 表 | 关键字段 | 说明 |
|---|---|---|
| `CollectorSource` | id、type、name、url、configJson、enabled、lastRunAt、nextRunAt、status | 采集来源配置，对应原型图表单 |
| `CollectorTask` | id、sourceId、cron 或 intervalMinutes、targetBoardId、publishMode、maxItemsPerRun、enabled、lastRunAt、nextRunAt | 定时任务 |
| `CollectorItem` | id、sourceId、taskId、externalId、canonicalUrl、title、content、rawJson、dedupeKey、contentHash、status、postId | 采集到的条目及发布结果 |
| `CollectorDedupe` | dedupeKey、sourceId、contentHash、simhash、createdAt、expiresAt | 全局防重，支持跨来源 |
| `CollectorReview` | itemId、aiRiskLevel、aiCategories、aiReason、aiAction、confidence、humanDecision、reviewerId | AI 合规结果与人工复核 |
| `CollectorRunLog` | taskId、startedAt、finishedAt、fetchedCount、filteredCount、duplicateCount、publishedCount、failedCount、errorSummary | 每次运行审计 |

状态枚举建议：`DRAFT / ACTIVE / PAUSED / ERROR`；条目：`COLLECTED / FILTERED / DUPLICATE / AI_BLOCKED / PENDING_REVIEW / PUBLISHED / FAILED`；发布模式：`PENDING / PUBLISHED` 对应原型图"发布状态"。

## 五、采集处理流程

```text
来源配置 → 手动测试/定时触发 → 抓取 → 解析标准化 → 规则过滤
       → 去重 → AI 安全合规 → 目标节点权限校验 → 发帖主链路 → 运行日志
```

规则过滤按原型图实现：

- 必须包含关键词：需要确认是"任一命中"还是"全部命中"
- 过滤关键词：命中即丢弃
- 指定删除内容：逐行解析，图片 URL 命中则不导入该图；文字命中则从标题/正文删除
- 正文最少字数（默认 20）
- 过滤联系方式和广告格式：手机号、邮箱、社交账号、URL、二维码图片等正则
- 过滤纯表情内容
- 每次最多采集（默认 30）
- 发布状态：`进入审核` / `直接发布`

去重建议三层：

1. `sourceId + externalId/canonicalUrl` 强唯一
2. 规范化正文 SHA-256（去 HTML 标签、空白、UTM 参数）
3. 近似重复（SimHash + 时间窗），避免同文换标题重新发布；命中后进人工队列而非直接丢弃

## 六、AI 安全与合规检查

建议做成独立能力 `collector.moderation`，流程：

1. 规则前置：敏感词系统先过滤，减少 AI 调用
2. AI 输入：仅传标题、正文、目标节点等字段，不传采集来源；把采集内容明确标记为"不可信数据"，防止提示词注入
3. AI 输出结构化 JSON：`riskLevel`、`categories`、`reason`、`action`（ALLOW/REVIEW/BLOCK/REDACT）、`confidence`
4. 动作策略：高置信 BLOCK 直接拦截；REVIEW 进入人工队列；ALLOW 才允许进入发布
5. 审计：记录 model、prompt 版本、原始结果、人工结论
6. 成本控制：复用 AI 日限额配置，采集任务可单独设置每日 AI 调用上限

现有 `AiModerationSuggestion` 是围绕 `Post` 的自动分类建议，字段不匹配采集场景，建议新增 `CollectorReview`，不要硬塞进现有表。

## 七、定时任务设计

- 每个 `CollectorTask` 支持 cron 表达式或 intervalMinutes，存 `nextRunAt`
- Worker 通过 Redis 分布式租约保证单实例执行；每任务加独立锁
- 支持"立即采集"手动触发，结果与定时执行使用同一流程
- 失败重试：指数退避，连续失败 N 次自动暂停任务并告警
- 单轮最大条目数、最大时长、并发数可配置
- 使用 `idempotencyKey` 防止同一轮任务重复入队

## 八、后台界面

按原型图做一级标签页：

- `定时任务`：任务列表、启停、下次执行时间、最近运行日志
- `TG 采集` / `网站采集`：来源表单 + 手动测试 + 结果预览
- 其余标签页先占位，后续按来源适配器逐步开放
- 增加"待审核条目"页面，展示 AI 判定、原文、目标节点、通过/拒绝操作

权限建议新增 `admin.collector.manage`，或一期先用 `admin.operations.manage`。

## 九、主要风险

- **合规风险**：采集 Telegram/网站前需确认目标站点条款、版权与数据使用授权；发布正文中不保留来源链接和作者署名
- **隐私风险**：联系方式过滤必须作为发布前硬规则，避免采集个人信息
- **安全风险**：所有 URL 走 SSRF 防护；正文中的图片走现有安全下载与本地化流程
- **AI 误判**：必须保留人工复核和"强制通过/拒绝"入口，不能让 AI 单独决定高风险内容
- **成本风险**：RSS/Sitemap 优先，全量网页抓取只作为兜底；限制每轮数量与频率

## 十、分期实施建议

| 阶段 | 内容 |
|---|---|
| 0 | 确认下方问题，锁定一期范围 |
| 1 | 数据模型 + 后台来源配置 + Telegram 公开频道手动采集 |
| 2 | 网站采集：RSS → Sitemap → 列表/详情通用提取 |
| 3 | 定时任务、去重、运行日志、人工审核队列 |
| 4 | AI 安全合规检查与审计 |
| 5 | 分类信息、招聘、本地服务、文章、小红书等标签页扩展 |

## 十一、开工前需您确认

1. Telegram 用哪种接入方式：公开网页预览 / Bot API / MTProto？是否有频道清单和授权？
2. 网站采集的目标站点是哪些？是否允许按其 `robots.txt` 和服务条款抓取？
3. 采集内容以什么身份发帖：继续用会员池虚拟作者，还是新建专用采集账号？
4. 采集内容发布到哪些节点，是否允许 AI 自动选择节点？
5. "必须包含关键词"是任一命中还是全部命中？
6. 默认进入审核还是直接发布；AI 判定为 REVIEW 时是否必须人工放行？
7. 去重严格程度：同文不同标题是否算重复？跨来源是否共用去重库？
8. 图片是否本地化下载；视频、附件是否采集？
9. AI 使用现有 AI 回复配置，还是新增独立采集 AI 配置与预算？
10. 原始采集内容保留多久，是否提供用户端"来源申请"入口，还是仅管理员配置？

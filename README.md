<div align="center">

# Rhex

**基于 Next.js 16 + React 19 + Prisma + PostgreSQL 的现代社区系统**

适合搭建兴趣社区、知识社区、会员论坛、品牌用户社区和内部讨论平台。

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-61dafb?logo=react)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16+-336791?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma)](https://www.prisma.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.2-38bdf8?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

</div>

---

## 项目简介

Rhex 是一套面向正式部署和长期维护的论坛/社区底座。项目当前基于 `Next.js App Router`、`React 19`、`Prisma`、`PostgreSQL` 和 `Redis` 构建，已经包含：

- 前台社区站点
- 完整后台管理
- 用户成长与运营能力
- 多种内置应用
- RSS 抓取与异步任务处理
- AI 助手自动回复能力


## 当前能力

### 论坛与内容

- 分区、节点、标签、关注、热门流、最新流、搜索
- 普通帖、悬赏帖、投票帖、抽奖帖
- 匿名发帖、匿名回复、匿名马甲配置
- 楼层回复、楼中楼、点赞、收藏、关注、举报、屏蔽
- `@用户` 提及通知
- 红包帖、聚宝盆、打赏、礼物、热度权重
- 帖子可见等级/VIP 限制、登录解锁、回复解锁、积分购买解锁
- 附件上传、附件购买、附件回复解锁、外链附件
- 通过开放 API 使用全站密钥分页读取帖子、发布帖子、批量提交评论；发布与评论随机分配给会员池中的不同账号
- RSS 输出

### Markdown 与富内容

- Markdown 渲染
- 代码高亮
- KaTeX 数学公式
- Mermaid 图表
- Task List、脚注、上下标、定义列表、缩写等扩展
- 图片灯箱与媒体内容展示
- Markdown 自定义表情

### 用户体系

- 用户名密码登录
- GitHub OAuth、Google OAuth
- Passkey / WebAuthn
- 找回密码、邮箱/手机验证码
- 等级、勋章、认证、VIP
- 积分、签到、补签、邀请奖励
- 邀请码、兑换码
- 个人资料、头像裁剪、账户绑定
- 站外通知 Webhook

### 后台管理

- 总览仪表盘
- 用户管理
- 帖子管理
- 评论管理
- 分区/节点管理
- 节点申请审核
- 等级系统
- 勋章系统
- 认证系统
- 公告与帮助文档
- 举报中心
- 日志中心
- 敏感词与内容安全
- 站点设置
- 后台全局搜索

### 内置应用

| 应用 | 说明 |
|------|------|
| `AI 助手` | 配置 AI 开关、模型接口、提示词、代理账号，并在帖子/评论中被 `@` 后自动异步回复 |
| `RSS 抓取中心` | 支持 RSS/Atom 源管理、统一 worker 调度、Redis 队列快照、失败重试、日志追踪 |
| `五子棋` | 人机对战、免费次数、门票积分、AI 难度、胜利奖励 |
| `阴阳契` | 双选项积分挑战、税率配置、战绩统计 |
| `自助广告位` | 首页广告位购买、订单审核、广告展示 |

## 界面预览

<details>
<summary><b>首页与社区导航</b></summary>

![首页预览](./docs/preview/home-overview.png)

</details>

<details>
<summary><b>帖子详情</b></summary>

![帖子详情](./docs/preview/post-detail.png)

</details>

<details>
<summary><b>后台管理</b></summary>

![后台总览](./docs/preview/admin-dashboard.png)

</details>

<details>
<summary><b>站点设置</b></summary>

![后台设置](./docs/preview/admin-settings.png)

</details>

## 技术栈

| 类别 | 技术 |
|------|------|
| 前端框架 | Next.js 16.2 + React 19 |
| UI / 样式 | Tailwind CSS 4.2、Base UI、Radix UI |
| 数据库 | PostgreSQL |
| ORM | Prisma |
| 缓存 / 队列 / 锁 | Redis + ioredis |
| 鉴权 | Session Cookie、GitHub OAuth、Google OAuth、Passkey |
| 内容渲染 | markdown-it、highlight.js、KaTeX、Mermaid |
| 文件处理 | 本地存储、S3/OSS 兼容对象存储、Jimp |
| 运行环境 | Node.js 20+ |

## 运行架构

标准部署至少包含 4 个部分：

- `Web / API`：Next.js 服务
- `PostgreSQL`：主数据库
- `Redis`：异步任务、消费锁、运行时队列
- `Worker`：统一后台进程，负责异步任务和 RSS 抓取

如果你使用本地上传，还需要为 `uploads/` 准备持久化存储。

## 环境变量

```bash
cp .env.example .env
```

必填：

```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/bbs?schema=public"
SESSION_SECRET="replace-with-a-long-random-secret"
CAPTCHA_SECRET_KEY="replace-with-a-long-random-secret"
REDIS_URL="redis://127.0.0.1:6379"
```

如果 Redis 有密码或需要使用非 0 分库，可以二选一配置：

```env
# 推荐：直接写进连接串
REDIS_URL="redis://:your-password@127.0.0.1:6379/2"

# 或者保持 REDIS_URL 不含认证信息，额外设置：
REDIS_PASSWORD="your-password"
REDIS_DB="2"
```

多程序共用同一个 Redis 时，建议设置不同的 `REDIS_KEY_PREFIX`；如果使用 Docker Compose 内置 Redis，`REDIS_PASSWORD` 也会自动启用 Redis `requirepass`。建议同时设置 `SITE_URL` / `APP_URL`。其他配置按需修改 `.env.example` 里的注释即可。

## Docker Compose 部署

前置条件：Docker Engine / Docker Desktop、Docker Compose Plugin。直接拉镜像运行，不需要本地 `docker build`。

### 首次安装

```bash
git clone https://github.com/lovedevpanda/Rhex.git
cd Rhex
cp .env.example .env
```

改完 `.env` 后启动：

```bash
docker compose up -d
```

完成后访问 `http://localhost:3000`。

### 升级

```bash
docker compose pull
docker compose up -d --remove-orphans
```

备份：

```bash
docker compose --profile backup run --rm postgres-backup
tar -czf backups/rhex-files-$(date +%Y%m%d-%H%M%S).tar.gz uploads addons .env docker-compose.yml
```


## 源码运行

前置条件：Node.js 20+、PostgreSQL 16+、Redis 6+、pnpm。

### 首次启动

```bash
git clone https://github.com/lovedevpanda/Rhex.git
cd Rhex
pnpm install
cp .env.example .env
```

修改 `.env` 后启动：

```bash
pnpm run setup
pnpm run build
pnpm run start
```

另开进程启动 worker：

```bash
pnpm run worker
```

### 升级

```bash
git pull
pnpm install --frozen-lockfile
NODE_ENV=production pnpm run setup
pnpm run build
```

构建完成后，按你的进程管理方式重启 `pnpm run start` 和 `pnpm run worker`。

### 开发调试

```bash
pnpm run setup
pnpm run dev
```

默认种子管理员账号通常是：

- 用户名：`admin`
- 密码：`ChangeMe_123456`

首次登录后请立即修改密码。

## 常用脚本

| 命令 | 说明 |
|------|------|
| `pnpm run dev` | 启动开发环境 |
| `pnpm run build` | 构建生产包 |
| `pnpm run start` | 启动生产 Web 服务 |
| `pnpm run start:prod` | 构建并启动生产 Web 服务 |
| `pnpm run setup` | 同步数据库结构并按需写入基础数据 |
| `pnpm run setup:prod` | 以 `NODE_ENV=production` 执行 `pnpm run setup` |
| `pnpm run worker` | 启动统一 worker（默认 `NODE_ENV=production`），处理后台任务、延迟任务、RSS 抓取、拍卖结算、AI 回复等所有异步消费 |
| `pnpm run worker:debug` | 以更详细的堆栈信息启动 worker，方便排查 |
| `pnpm run prisma:generate` | 生成 Prisma Client |
| `pnpm run prisma:push` | 同步数据库结构 |
| `pnpm run prisma:seed` | 执行种子脚本 |
| `pnpm run lint` | 运行 ESLint |

## 开放 API

开放 API 用于从外部程序、自动化任务或其他网站读取公开帖子、发布帖子和提交评论。接口不要求论坛登录，只校验后台生成的全站 API 密钥。发帖作者从会员池随机选择；批量评论会为每条评论分配不同的会员池作者。完整接口说明另见 `docs/open-api-publishing.md`。

### 1. 配置 API 密钥与发布账号

使用有站点设置管理权限的后台账号进入：

**后台 → 站点设置 → 组件 → 开放 API**

- 选择“生成密钥”创建全站密钥。密钥只在生成时显示一次，请立即复制并保存到调用端的密钥管理系统中。
- 数据库只保存密钥的 SHA-256 哈希，不保存明文密钥。
- “重新生成密钥”会立即使旧密钥失效；“撤销密钥”会关闭开放 API，直到再次生成密钥。
- 管理页面可一次生成 5、20、50 或 100 个会员账号。资料按正常注册会员填写，包含昵称、简介、签名和性别；站点启用并配置 AI 时优先由 AI 完善资料，否则使用本地拟真资料。
- 如果可用会员少于 5 个，发帖接口会自动补充账号池至至少 50 个，再随机选择作者。
- 这些账号仅用于开放接口发帖，不能通过密码或手机验证码登录。

更新版本后，请先按项目部署流程运行 `pnpm run setup`，确保数据库结构已同步并生成 Prisma Client，再启动服务。该功能依赖 `User.isVirtual` 数据库字段。

### 2. 请求地址与 multipart 字段

```text
POST /api/open/v1/posts
Content-Type: multipart/form-data
X-Open-Api-Key: <后台生成的全站密钥>
```

请求字段：

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| `post` | JSON 字符串 | 是 | 帖子内容及发帖选项；必须包含 `title`、`content`、`boardSlug` |
| `attachments` | 文件，可重复 | 否 | 帖子附件，最多 10 个；文件扩展名、大小和上传权限遵循站点设置 |
| `cover` | 图片文件 | 否 | 封面图片文件；不能与 `post.coverPath` 同时提供 |

`post` 对象常用字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| `title` | string | 帖子标题，长度限制遵循站点设置 |
| `content` | string | Markdown 正文，长度限制遵循站点设置 |
| `boardSlug` | string | 目标节点的 slug；发布账号仍需满足节点发帖权限 |
| `postType` | string | 帖子类型：`NORMAL`、`BOUNTY`、`POLL`、`LOTTERY` 或 `AUCTION`；默认 `NORMAL` |
| `coverPath` | string | 封面图片 URL 或站内路径；远程图片会尝试本地化 |
| `isAnonymous` | boolean | 是否匿名展示 |
| `minViewLevel` | number | 最低浏览等级 |
| `minViewVipLevel` | number | 最低浏览 VIP 等级 |
| `loginUnlockContent` | string | 登录后解锁的内容 |
| `replyUnlockContent` | string | 回复后解锁的内容；可配合 `replyThreshold` |
| `purchaseUnlockContent` | string | 积分购买解锁的内容；可配合 `purchasePrice` |
| `bountyPoints` | number | 悬赏帖悬赏积分，`postType` 为 `BOUNTY` 时使用 |
| `pollOptions` | string[] | 投票帖选项，`postType` 为 `POLL` 时使用 |
| `auctionConfig` | object | 拍卖帖配置，`postType` 为 `AUCTION` 时使用 |
| `lotteryConfig` | object | 抽奖帖配置，`postType` 为 `LOTTERY` 时使用 |

不同帖子类型的专属字段会继续经过普通发帖校验；例如投票帖需要 2–8 个选项，悬赏帖需要有效的 `bountyPoints`，拍卖帖和抽奖帖需要相应配置。帖子仍会执行节点权限、内容安全、审核和插件 Hook 等现有流程。开放 API 发帖不受节点发帖间隔（`postIntervalSeconds`）限制。

### 3. 获取节点列表

发布前可先调用 `GET /api/open/v1/boards`（同样使用 `X-Open-Api-Key` 请求头）获取当前可发帖的节点：

```bash
curl --request GET 'https://forum.example/api/open/v1/boards' \
  --header 'X-Open-Api-Key: <API_KEY>'
```

`data.boards` 中每个节点包含：

| 字段 | 说明 |
|------|------|
| `slug` / `name` | 节点标识与名称；发帖时将 `slug` 作为 `boardSlug` |
| `zone` | 所属分区的 `id`、`slug`、`name`，无分区时为 `null` |
| `description` / `iconPath` / `postCount` | 节点简介、图标路径和公开帖子数 |
| `canPost` / `canPostReason` | 会员池账号能否在该节点发帖，以及不能发帖的原因 |
| `allowedPostTypes` | 该节点允许的帖子类型，对应发帖请求的 `postType` |
| `minPostPoints` / `minPostLevel` / `minPostVipLevel` / `requirePostReview` | 发帖积分/等级/VIP 门槛与是否需要审核 |
| `postPointDelta` / `postIntervalSeconds` | 发帖积分变动与发帖间隔 |

`canPost` 按会员池账号画像（普通会员、Lv.1、0 积分、无 VIP/认证/勋章）计算；列表接口不会触发自动补充会员池。

### 4. cURL 示例

```bash
curl --request POST 'https://forum.example/api/open/v1/posts' \
  --header 'X-Open-Api-Key: <API_KEY>' \
  --form 'post={"title":"欢迎使用开放 API","content":"这是一篇通过接口发布的帖子。","boardSlug":"general","postType":"NORMAL"}' \
  --form 'attachments=@./attachment.pdf' \
  --form 'cover=@./cover.jpg'
```

不上传附件或封面时，可省略对应的 `--form` 参数。上传多个附件时重复传入 `attachments`：

```bash
curl --request POST 'https://forum.example/api/open/v1/posts' \
  --header 'X-Open-Api-Key: <API_KEY>' \
  --form 'post={"title":"多个附件示例","content":"帖子正文内容","boardSlug":"general"}' \
  --form 'attachments=@./first.pdf' \
  --form 'attachments=@./second.zip'
```

`curl` 会自动生成 multipart 的 `Content-Type` 和 boundary；不要手动设置 `Content-Type: multipart/form-data`。

### 5. 图片本地化与上传限制

- 正文及隐藏内容中的远程 Markdown 图片会尝试下载后存入本站；`post.coverPath` 中的远程封面也会尝试本地化。
- 远程图片仅允许 HTTP(S)，每篇帖子最多处理 20 张远程图片；下载使用安全出网检查，并遵守站点上传格式、大小、WebP、图片水印和存储配置。
- 正文图片下载失败时会移除图片标记并保留 alt 文本；没有 alt 文本时会留下简短提示。远程封面下载失败时会忽略封面。处理后的帖子仍须满足站点正常的发帖校验，例如正文长度和节点权限。
- 单次最多上传 10 个附件，请求大小上限为 200 MB。附件上传还需满足站点的附件开关、文件扩展名、大小和发布账号上传等级设置。

### 6. 发布帖子的成功响应与常见错误

成功响应使用统一 API 包装格式，`data` 包含帖子 ID、slug、状态和随机分配的作者：

```json
{
  "code": 0,
  "message": "发布成功",
  "data": {
    "id": "帖子 ID",
    "slug": "帖子 slug",
    "status": "NORMAL",
    "coverPath": "/uploads/post-covers/post-covers-xxxx.webp",
    "author": {
      "id": 123,
      "username": "linjian2024",
      "nickname": "林间来信"
    }
  }
}
```

悬赏帖和投票帖可能进入待审核状态，响应消息会显示“帖子已提交审核”。常见错误包括：

- `401`：缺少或无效的 `X-Open-Api-Key`。
- `503`：尚未配置 API 密钥，或当前没有可用的发布会员。
- `400`：帖子字段或帖子类型配置不符合要求。
- `403`：发布会员没有节点发帖权限，或不满足附件上传权限。
- `413`：请求或文件超过大小限制；`415`：请求不是 `multipart/form-data`。

### 7. 获取帖子列表

```text
GET /api/open/v1/posts?page=1&pageSize=20
X-Open-Api-Key: <后台生成的全站密钥>
```

| 查询参数 | 类型 | 默认值 | 说明 |
|----------|------|--------|------|
| `page` | number | `1` | 页码，范围 1–1000000 |
| `pageSize` | number | `20` | 每页数量，范围 1–50 |

仅返回 `NORMAL` 和 `LOCKED` 状态的公开可读帖子。响应 `data` 包含 `posts` 和 `pagination`：

```json
{
  "code": 0,
  "data": {
    "posts": [
      {
        "id": "帖子 ID",
        "slug": "帖子 slug",
        "title": "帖子标题",
        "board": "综合讨论",
        "boardSlug": "general",
        "author": "林间来信",
        "type": "NORMAL",
        "status": "NORMAL",
        "publishedAt": "2026-01-01T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 128,
      "totalPages": 7,
      "hasPrevPage": false,
      "hasNextPage": true
    }
  }
}
```

`posts` 项还包含 `description`、`excerpt`、`contentMarkdown`、`authorId`、`authorUsername`、`isPinned`、`isFeatured`、`coverImage`、`hasAttachments`、`lastRepliedAt` 和 `createdAt`。分页参数超出范围时返回 `400`；缺少或无效密钥时返回 `401`。

```bash
curl --request GET 'https://forum.example/api/open/v1/posts?page=1&pageSize=20' \
  --header 'X-Open-Api-Key: <API_KEY>'
```

### 8. 提交评论

```text
POST /api/open/v1/posts/{postId}/comments
Content-Type: application/json
X-Open-Api-Key: <后台生成的全站密钥>
```

提交一条评论：

```json
{
  "content": "评论内容"
}
```

一次提交多条评论时，使用 `comments` 数组（最多 50 条）。每条评论会分配给会员池中不同的随机用户：

```json
{
  "comments": [
    "第一条评论",
    {
      "content": "回复某条评论",
      "parentId": 12,
      "replyToCommentId": "comment-1",
      "replyToUserName": "author",
      "privateRecipientUserId": 7,
      "useAnonymousIdentity": false,
      "commentView": "tree"
    }
  ]
}
```

对象项支持 `content`、`parentId`、`replyToCommentId`、`replyToUserName`、`privateRecipientUserId`、`useAnonymousIdentity` 和 `commentView`（`tree` 或 `flat`）。评论仍会经过内容安全、节点权限、审核状态和通知等普通评论流程。

成功响应 `data` 包含提交结果和每条评论的跳转信息：

```json
{
  "code": 0,
  "message": "评论提交成功",
  "data": {
    "postId": "帖子 ID",
    "createdCount": 2,
    "failedCount": 0,
    "created": [
      {
        "index": 1,
        "id": "评论 ID",
        "status": "NORMAL",
        "reviewRequired": false,
        "author": {
          "id": 123,
          "username": "linjian2024",
          "nickname": "林间来信"
        },
        "navigation": {
          "page": 1,
          "sort": "oldest",
          "view": "tree",
          "anchor": "comment-评论 ID"
        }
      }
    ],
    "failed": []
  }
}
```

若可用会员少于本次评论数，返回 `503`；帖子不存在返回 `404`；评论内容或参数错误返回 `400`。单条评论失败不会中断其余评论，失败详情会写入 `failed`，响应消息为“部分评论提交失败”。

```bash
curl --request POST 'https://forum.example/api/open/v1/posts/post-1/comments' \
  --header 'X-Open-Api-Key: <API_KEY>' \
  --header 'Content-Type: application/json' \
  --data '{"comments":["第一条评论","第二条评论"]}'
```

## 后台模块概览

### 管理后台

- `/admin`
- `/admin?tab=users`
- `/admin?tab=posts`
- `/admin?tab=comments`
- `/admin?tab=structure`
- `/admin?tab=levels`
- `/admin?tab=badges`
- `/admin?tab=verifications`
- `/admin?tab=announcements`
- `/admin?tab=reports`
- `/admin?tab=logs`
- `/admin?tab=security`

### 站点设置

- 展示与品牌
- 注册与邀请
- 验证码
- GitHub / Google / Passkey
- RESEND / SMTP 邮件发送（RESEND 优先，失败自动回退 SMTP）
- 节点申请
- 评论与互动
- 匿名发帖
- 打赏与礼物
- 红包与聚宝盆
- 热度算法
- 积分与 VIP
- 上传与附件
- Markdown 表情
- 页脚导航
- 头部应用导航

### 应用后台

- `/admin/apps/ai-reply`
- `/admin/apps/rss-harvest`
- `/admin/apps/gobang`
- `/admin/apps/yinyang-contract`
- `/admin/apps/self-serve-ads`

## 项目结构

```text
Rhex/
├── src/
│   ├── app/              # 页面、路由、API Route
│   ├── components/       # UI 组件和页面组件
│   ├── db/               # Prisma 查询与数据访问层
│   ├── hooks/            # 前端复用 Hook
│   ├── lib/              # 业务服务、运行时、领域逻辑
│   └── types/            # TS 类型声明
├── prisma/
│   ├── migrations/       # 数据库迁移
│   ├── schema.prisma     # Prisma 数据模型
│   └── seed.ts           # 初始化种子脚本
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
├── .env.example
├── scripts/              # setup、worker 等脚本
├── public/               # 静态资源
├── uploads/              # 本地上传目录
├── docs/                 # 项目文档和截图
├── package.json
└── README.md
```

## 适用场景

- 技术社区
- 知识论坛
- 内容沉淀型社区
- 品牌会员社区
- 内部讨论平台
- 带积分、VIP、活动和小游戏的运营型社区

## 社区支持

<div align="center">

**学 AI，上 L 站**

[![LINUX DO](https://img.shields.io/badge/LINUX%20DO-社区支持-blue?style=for-the-badge)](https://linux.do)

本项目在 [LINUX DO](https://linux.do) 社区发布与交流，感谢佬友们的支持与反馈。

</div>

## 贡献者

感谢所有通过 Pull Request 参与改进 Rhex 的贡献者。

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/momofa">
        <img src="https://avatars.githubusercontent.com/u/8967108?v=4" width="72" height="72" alt="@momofa" />
        <br />
        <sub><b>@momofa</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/Jasper4860">
        <img src="https://avatars.githubusercontent.com/u/296827475?v=4" width="72" height="72" alt="@Jasper4860" />
        <br />
        <sub><b>@Jasper4860</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/josephxzy">
        <img src="https://avatars.githubusercontent.com/u/288314161?v=4" width="72" height="72" alt="@josephxzy" />
        <br />
        <sub><b>@josephxzy</b></sub>
      </a>
    </td>
  </tr>
</table>

## 贡献

欢迎提交 Issue 和 Pull Request。

推荐流程：

1. Fork 仓库
2. 新建分支
3. 提交修改
4. 发起 PR

## License

本项目基于 [MIT License](./LICENSE) 开源。

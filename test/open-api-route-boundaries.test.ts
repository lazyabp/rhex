import assert from "node:assert/strict"
import { mock, test } from "node:test"

type PoolAuthor = {
  id: number
  username: string
  nickname: string
  status: "ACTIVE"
}

const authCalls: string[] = []
const findUniqueCalls: string[] = []
const executedAuthorIds: number[] = []

let availableAuthors: PoolAuthor[] = [
  { id: 1, username: "member1", nickname: "会员一", status: "ACTIVE" },
  { id: 2, username: "member2", nickname: "会员二", status: "ACTIVE" },
  { id: 3, username: "member3", nickname: "会员三", status: "ACTIVE" },
]

mock.module("@/lib/open-api-auth", {
  namedExports: {
    requireOpenApiKey: async (request: Request) => {
      authCalls.push(request.headers.get("x-open-api-key") ?? "")
    },
  },
})

mock.module("@/db/client", {
  namedExports: {
    prisma: {
      post: {
        findUnique: async ({ where }: { where: { id: string } }) => {
          findUniqueCalls.push(where.id)
          return { id: where.id }
        },
        count: async () => 3,
      },
    },
  },
})

mock.module("@/lib/posts", {
  namedExports: {
    getHomepagePosts: async () => [],
  },
})

mock.module("@/lib/open-api-publisher-pool", {
  namedExports: {
    getRandomVirtualPublishers: async (count: number) => availableAuthors.slice(0, count),
  },
})

mock.module("@/lib/comment-create-execution", {
  namedExports: {
    executeCommentCreation: async (
      _body: unknown,
      options: { author: { id: number } },
    ) => {
      executedAuthorIds.push(options.author.id)
      const id = `comment-${executedAuthorIds.length}`
      return {
        created: { id, status: "NORMAL" },
        reviewRequired: false,
        targetPage: 1,
        commentView: "tree",
      }
    },
  },
})

test("open API post list route checks the key and returns bounded pagination", async () => {
  authCalls.length = 0
  const { GET } = await import("../src/app/api/open/v1/posts/route")

  const response = await GET(new Request("http://localhost/api/open/v1/posts?page=2&pageSize=5", {
    headers: { "X-Open-Api-Key": "list-key" },
  }))

  assert.equal(response.status, 200)
  assert.deepEqual(authCalls, ["list-key"])
  const payload = await response.json() as { data: { pagination: Record<string, number | boolean> } }
  assert.deepEqual(payload.data.pagination, {
    page: 2,
    pageSize: 5,
    total: 3,
    totalPages: 1,
    hasPrevPage: true,
    hasNextPage: false,
  })
})

test("open API comment route assigns a distinct pool author to every comment", async () => {
  availableAuthors = [
    { id: 1, username: "member1", nickname: "会员一", status: "ACTIVE" },
    { id: 2, username: "member2", nickname: "会员二", status: "ACTIVE" },
    { id: 3, username: "member3", nickname: "会员三", status: "ACTIVE" },
  ]
  executedAuthorIds.length = 0
  findUniqueCalls.length = 0
  const { POST } = await import("../src/app/api/open/v1/posts/[id]/comments/route")

  const response = await POST(new Request("http://localhost/api/open/v1/posts/post-1/comments", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Open-Api-Key": "comment-key",
    },
    body: JSON.stringify({ comments: ["第一条", "第二条", "第三条"] }),
  }), { params: Promise.resolve({ id: "post-1" }) })

  assert.equal(response.status, 200)
  assert.deepEqual(findUniqueCalls, ["post-1"])
  assert.deepEqual(executedAuthorIds, [1, 2, 3])
  const payload = await response.json() as {
    data: {
      createdCount: number
      failedCount: number
      created: Array<{ author: { id: number }; navigation: Record<string, unknown> }>
    }
  }
  assert.equal(payload.data.createdCount, 3)
  assert.equal(payload.data.failedCount, 0)
  assert.deepEqual(payload.data.created.map((item) => item.author.id), [1, 2, 3])
  assert.deepEqual(payload.data.created[0]?.navigation, {
    page: 1,
    sort: "oldest",
    view: "tree",
    anchor: "comment-comment-1",
  })
})

test("open API comment route rejects a batch larger than the available pool", async () => {
  availableAuthors = [{ id: 1, username: "member1", nickname: "会员一", status: "ACTIVE" }]
  const { POST } = await import("../src/app/api/open/v1/posts/[id]/comments/route")

  const response = await POST(new Request("http://localhost/api/open/v1/posts/post-1/comments", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "X-Open-Api-Key": "comment-key",
    },
    body: JSON.stringify({ comments: ["第一条", "第二条"] }),
  }), { params: Promise.resolve({ id: "post-1" }) })

  assert.equal(response.status, 503)
  const payload = await response.json() as { message: string }
  assert.match(payload.message, /会员池可用用户不足/)
})

import assert from "node:assert/strict"
import test from "node:test"

import { resolveS3UploadBody } from "../src/lib/s3-upload-body"
import { resolveS3Region } from "../src/lib/s3-region"
import {
  mergeUploadStorageSensitiveConfig,
  resolveUploadStorageSensitiveConfig,
} from "../src/lib/site-settings-sensitive-state"

test("S3-compatible storage defaults an empty region to us-east-1 and preserves explicit regions", () => {
  assert.equal(resolveS3Region(""), "us-east-1")
  assert.equal(resolveS3Region("  "), "us-east-1")
  assert.equal(resolveS3Region(null), "us-east-1")
  assert.equal(resolveS3Region("auto"), "auto")
  assert.equal(resolveS3Region("ap-guangzhou"), "ap-guangzhou")
})

test("S3 credentials round-trip through sensitive settings without replacing other provider settings", () => {
  const existing = JSON.stringify({
    __siteSensitiveSettings: {
      authProviderConfig: {
        githubClientId: "existing-client",
      },
    },
  })
  const saved = mergeUploadStorageSensitiveConfig(existing, {
    accessKeyId: "minio-access",
    secretAccessKey: "minio-secret",
  })

  assert.deepEqual(resolveUploadStorageSensitiveConfig(saved), {
    accessKeyId: "minio-access",
    secretAccessKey: "minio-secret",
  })
  assert.equal(
    JSON.parse(saved).__siteSensitiveSettings.authProviderConfig.githubClientId,
    "existing-client",
  )
})

test("S3 uploads materialize streamed files into a concrete body", async () => {
  const file = {
    arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer,
  } as Pick<File, "arrayBuffer">

  const body = await resolveS3UploadBody(file as File, null)

  assert.ok(Buffer.isBuffer(body))
  assert.deepEqual([...body], [1, 2, 3, 4])
})

test("S3 uploads reuse an already prepared image buffer", async () => {
  const preparedBuffer = Buffer.from("prepared")
  const file = {
    arrayBuffer: async () => {
      throw new Error("file should not be read when a prepared buffer exists")
    },
  } as Pick<File, "arrayBuffer">

  const body = await resolveS3UploadBody(file as File, preparedBuffer)

  assert.strictEqual(body, preparedBuffer)
})

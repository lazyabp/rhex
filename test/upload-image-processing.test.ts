import assert from "node:assert/strict"
import test from "node:test"

import sharp from "sharp"

import { convertImageToWebp } from "../src/lib/upload-image-processing"

test("uploaded images are converted to WebP and resized proportionally within configured bounds", async () => {
  const horizontalImage = await sharp({
    create: {
      width: 2000,
      height: 1000,
      channels: 3,
      background: "#336699",
    },
  }).png().toBuffer()
  const horizontalResult = await convertImageToWebp(horizontalImage, 1280, 900)
  const horizontalMetadata = await sharp(horizontalResult).metadata()

  assert.equal(horizontalMetadata.format, "webp")
  assert.equal(horizontalMetadata.width, 1280)
  assert.equal(horizontalMetadata.height, 640)

  const verticalImage = await sharp({
    create: {
      width: 1000,
      height: 2000,
      channels: 3,
      background: "#336699",
    },
  }).png().toBuffer()
  const verticalResult = await convertImageToWebp(verticalImage, 1280, 900)
  const verticalMetadata = await sharp(verticalResult).metadata()

  assert.equal(verticalMetadata.width, 450)
  assert.equal(verticalMetadata.height, 900)

  const smallImage = await sharp({
    create: {
      width: 320,
      height: 240,
      channels: 3,
      background: "#336699",
    },
  }).png().toBuffer()
  const smallResult = await convertImageToWebp(smallImage, 1280, 900)
  const smallMetadata = await sharp(smallResult).metadata()

  assert.equal(smallMetadata.width, 320)
  assert.equal(smallMetadata.height, 240)
})

import sharp from "sharp"

export async function convertImageToWebp(
  buffer: Buffer,
  maxWidthPx: number,
  maxHeightPx: number,
) {
  return sharp(buffer, { animated: true })
    .rotate()
    .resize({
      width: maxWidthPx,
      height: maxHeightPx,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 60 })
    .toBuffer()
}

export function resolveS3Region(region?: string | null) {
  return region?.trim() || "us-east-1"
}

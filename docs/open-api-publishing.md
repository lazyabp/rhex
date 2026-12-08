# Open API publishing

The publishing endpoint accepts one multipart request and does not use a forum
session. Configure a shared key in **Admin → Settings → Components → Open API**.
The key is returned only when generated; the database stores its SHA-256 hash.

## Boards

`GET /api/open/v1/boards` with the `X-Open-Api-Key` header lists active boards.
Each item includes `slug`, `name`, `zone`, `description`, `postCount`, `canPost`,
`canPostReason`, and effective posting requirements (`allowedPostTypes`,
`minPostPoints`, `minPostLevel`, `minPostVipLevel`, `requirePostReview`,
`postPointDelta`, `postIntervalSeconds`). Use `slug` as `boardSlug` when
publishing. `canPost` is evaluated against a typical pool author (regular user,
level 1, no points, no VIP, badges, or verifications); the listing endpoint never
triggers automatic pool refills.

## Request

`POST /api/open/v1/posts` with the `X-Open-Api-Key` header and
`multipart/form-data` fields:

- `post`: a JSON string accepted by the regular post creation flow. Include
  fields such as `title`, `content`, and `boardSlug`.
- `attachments`: repeat this file field for each post attachment (up to 10).
- `cover`: optional cover image file. Do not send it together with
  `post.coverPath`.

Example:

```sh
curl --request POST 'https://forum.example/api/open/v1/posts' \
  --header 'X-Open-Api-Key: <API_KEY>' \
  --form 'post={"title":"发布标题","content":"帖子正文","boardSlug":"general"}' \
  --form 'attachments=@./attachment.pdf' \
  --form 'cover=@./cover.jpg'
```

Remote Markdown images in public and gated content, as well as a remote
`post.coverPath`, are downloaded through the safe outbound image pipeline and
stored using the site's upload settings. A failed inline image is removed
(its alt text is retained, or a short ignored-image note is inserted when there
is no alt text); a failed remote cover is omitted. Either failure
does not prevent post creation. Uploaded images continue to use the site's
size, WebP, watermark, and storage settings.

The response contains the created post ID, slug, review status, final `coverPath`,
and selected author. Posts continue through the existing board permission,
content safety, moderation, and add-on hook checks. The board post-interval
cooldown (`postIntervalSeconds`) is not applied to this endpoint.

## Member pool

Publishing accounts are ordinary-looking user profiles with realistic
nicknames, bios, signatures, and gender. When the site's AI integration is
enabled and configured, AI generates the profile details first; otherwise a
local realistic-profile generator is used. Accounts carry the internal
`User.isVirtual = true` flag and are excluded from password and phone-code
login. The admin page can generate batches of 5, 20, 50, or 100. If fewer than
five available accounts remain, a publishing request refills the pool to at
least 50 before selecting a random author.

Apply the Prisma migration for `User.isVirtual` before deploying this feature.

# Open API publishing

The publishing endpoint accepts one multipart request and does not use a forum
session. Configure a shared key in **Admin → Settings → Components → Open API**.
The key is returned only when generated; the database stores its SHA-256 hash.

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

The response contains the created post ID, slug, review status, and selected
virtual publisher account. Posts continue through the existing board permission,
content safety, moderation, and add-on hook checks.

## Publisher pool

Publisher pool users have `User.isVirtual = true`, are excluded from password
and phone-code login, and have profile text identifying them as system-managed
virtual accounts. The admin page can generate batches of 50 or 100. If fewer
than five active virtual accounts are available, a publishing request refills
the pool to at least 50 before selecting a random author.

Apply the Prisma migration for `User.isVirtual` before deploying this feature.

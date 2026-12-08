import assert from "node:assert/strict"
import test from "node:test"

import {
  buildPublisherUsername,
  containsPoolMarker,
  createLocalPublisherProfiles,
  normalizePublisherProfile,
} from "../src/lib/open-api-publisher-pool"

test("publisher profiles reject virtual-account wording and accept realistic data", () => {
  assert.equal(containsPoolMarker("虚拟发布账号"), true)
  assert.equal(containsPoolMarker("VIRTUAL member"), true)
  assert.equal(containsPoolMarker("喜欢爬山和看电影"), false)
  assert.equal(containsPoolMarker("喜欢爬山和看电影"), false)

  const profile = normalizePublisherProfile({
    nickname: "  林间 来信 ",
    bio: "周末常去老街拍照，记录城市里不起眼的角落。",
    signature: "慢慢来，比较快。",
    gender: "女",
  })
  assert.deepEqual(profile, {
    nickname: "林间来信",
    bio: "周末常去老街拍照，记录城市里不起眼的角落。",
    signature: "慢慢来，比较快。",
    gender: "female",
  })

  assert.equal(normalizePublisherProfile({
    nickname: "虚拟作者",
    bio: "系统生成的账号",
    signature: "随便写写",
  }), null)
  assert.equal(normalizePublisherProfile({
    nickname: "昵称@#",
    bio: "正常简介",
    signature: "正常签名",
  }), null)
})

test("local publisher profiles look like real registrations", () => {
  const profiles = createLocalPublisherProfiles(50)

  assert.equal(profiles.length, 50)
  for (const profile of profiles) {
    assert.match(profile.nickname, /^[\p{L}\p{N}_-]{2,20}$/u)
    assert.ok(profile.bio.length >= 20)
    assert.ok(profile.signature.length >= 4)
    assert.equal(containsPoolMarker(`${profile.nickname}${profile.bio}${profile.signature}`), false)
  }
})

test("publisher usernames are pinyin-based and stay within username limits", () => {
  const username = buildPublisherUsername("林间来信")

  assert.match(username, /^[a-z0-9]{3,20}$/)
  assert.ok(username.startsWith("linjianlaixin"))
  assert.match(buildPublisherUsername("林间来信", 5), /^linjianlaixin\d+$/)
})

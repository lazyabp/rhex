import assert from "node:assert/strict"
import test from "node:test"

import {
  buildNicknameFromUsername,
  buildPublisherUsername,
  containsPoolMarker,
  createLocalPublisherProfiles,
  isValidProvidedPublisherUsername,
  normalizePublisherProfile,
  parseProvidedPublisherUsernames,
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

test("provided usernames keep their exact text and deduplicate case-insensitively", () => {
  const usernames = parseProvidedPublisherUsernames(" John_Doe \r\njohn_doe\r\nMary_2026\n\nchen123")

  assert.deepEqual(usernames, [" John_Doe ", "john_doe", "Mary_2026", "chen123"])
  assert.equal(isValidProvidedPublisherUsername("John_Doe"), true)
  assert.equal(isValidProvidedPublisherUsername(" John_Doe "), false)
  assert.equal(isValidProvidedPublisherUsername("ab"), false)
  assert.deepEqual(parseProvidedPublisherUsernames(["Alpha_1", "alpha_1"]), ["Alpha_1"])
})

test("nicknames derive from supplied accounts instead of fixed word pairs", () => {
  const accounts = ["john_doe", "Mary2026", "chen123"]
  const profiles = createLocalPublisherProfiles(3, accounts)

  assert.deepEqual(
    accounts.map((account) => buildNicknameFromUsername(account).toLowerCase().includes(account.replace(/[^a-z]/gi, "").toLowerCase())),
    [true, true, true],
  )
  assert.ok(profiles[0]?.nickname.toLowerCase().includes("john"))
  assert.ok(profiles[1]?.nickname.toLowerCase().includes("mary"))
  assert.ok(profiles[2]?.nickname.toLowerCase().includes("chen"))
  assert.ok(profiles.every((profile) => !profile.nickname.includes("_")))
})

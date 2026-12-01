CREATE TYPE "UiTranslationStatus" AS ENUM ('DRAFT', 'REVIEWED');

CREATE TABLE "Locale" (
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Locale_pkey" PRIMARY KEY ("code")
);

INSERT INTO "Locale" ("code", "displayName", "enabled", "isDefault", "sortOrder", "updatedAt")
VALUES
    ('zh-CN', '简体中文', true, true, 0, CURRENT_TIMESTAMP),
    ('en', 'English', true, false, 1, CURRENT_TIMESTAMP);

CREATE UNIQUE INDEX "Locale_single_default_idx" ON "Locale" ("isDefault") WHERE "isDefault" = true;
CREATE INDEX "Locale_enabled_sortOrder_idx" ON "Locale" ("enabled", "sortOrder");

ALTER TABLE "User" ADD COLUMN "preferredLocale" TEXT;

ALTER TABLE "User"
ADD CONSTRAINT "User_preferredLocale_fkey"
FOREIGN KEY ("preferredLocale") REFERENCES "Locale"("code")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "UiTranslation" (
    "id" TEXT NOT NULL,
    "localeCode" TEXT NOT NULL,
    "namespace" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "status" "UiTranslationStatus" NOT NULL DEFAULT 'DRAFT',
    "updatedById" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "UiTranslation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UiTranslation_localeCode_namespace_key_key"
ON "UiTranslation" ("localeCode", "namespace", "key");
CREATE INDEX "UiTranslation_localeCode_status_idx"
ON "UiTranslation" ("localeCode", "status");

ALTER TABLE "UiTranslation"
ADD CONSTRAINT "UiTranslation_localeCode_fkey"
FOREIGN KEY ("localeCode") REFERENCES "Locale"("code")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UiTranslation"
ADD CONSTRAINT "UiTranslation_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "SiteSettingTranslation" (
    "id" TEXT NOT NULL,
    "siteSettingId" TEXT NOT NULL,
    "localeCode" TEXT NOT NULL,
    "siteName" TEXT,
    "siteSlogan" TEXT,
    "siteDescription" TEXT,
    "siteLogoText" TEXT,
    "siteSeoKeywords" TEXT,
    "pointName" TEXT,
    "footerCopyrightText" TEXT,
    "friendLinkAnnouncement" TEXT,
    "updatedById" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SiteSettingTranslation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SiteSettingTranslation_siteSettingId_localeCode_key"
ON "SiteSettingTranslation" ("siteSettingId", "localeCode");
CREATE INDEX "SiteSettingTranslation_localeCode_idx"
ON "SiteSettingTranslation" ("localeCode");

ALTER TABLE "SiteSettingTranslation"
ADD CONSTRAINT "SiteSettingTranslation_siteSettingId_fkey"
FOREIGN KEY ("siteSettingId") REFERENCES "SiteSetting"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SiteSettingTranslation"
ADD CONSTRAINT "SiteSettingTranslation_localeCode_fkey"
FOREIGN KEY ("localeCode") REFERENCES "Locale"("code")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SiteSettingTranslation"
ADD CONSTRAINT "SiteSettingTranslation_updatedById_fkey"
FOREIGN KEY ("updatedById") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

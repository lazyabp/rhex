ALTER TABLE "User"
ADD COLUMN "isVirtual" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "User_isVirtual_status_idx" ON "User"("isVirtual", "status");

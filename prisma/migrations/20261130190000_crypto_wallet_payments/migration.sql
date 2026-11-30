CREATE TABLE "CryptoPaymentInvoice" (
  "id" TEXT NOT NULL,
  "paymentOrderId" TEXT NOT NULL,
  "network" TEXT NOT NULL,
  "asset" TEXT NOT NULL,
  "receiveAddress" TEXT NOT NULL,
  "tokenAddress" TEXT NOT NULL,
  "amountAtomic" TEXT NOT NULL,
  "amountDisplay" TEXT NOT NULL,
  "rateCny" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "transferId" TEXT,
  "transactionHash" TEXT,
  "paidAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "CryptoPaymentInvoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PaymentCryptoScanCursor" (
  "cursorKey" TEXT NOT NULL,
  "cursorValue" TEXT NOT NULL,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "PaymentCryptoScanCursor_pkey" PRIMARY KEY ("cursorKey")
);

CREATE UNIQUE INDEX "CryptoPaymentInvoice_paymentOrderId_key"
  ON "CryptoPaymentInvoice"("paymentOrderId");
CREATE UNIQUE INDEX "CryptoPaymentInvoice_transferId_key"
  ON "CryptoPaymentInvoice"("transferId");
CREATE INDEX "CryptoPaymentInvoice_network_asset_receiveAddress_amountAtomic_expiresAt_idx"
  ON "CryptoPaymentInvoice"("network", "asset", "receiveAddress", "amountAtomic", "expiresAt");
CREATE INDEX "CryptoPaymentInvoice_network_asset_expiresAt_idx"
  ON "CryptoPaymentInvoice"("network", "asset", "expiresAt");

ALTER TABLE "CryptoPaymentInvoice"
  ADD CONSTRAINT "CryptoPaymentInvoice_paymentOrderId_fkey"
  FOREIGN KEY ("paymentOrderId") REFERENCES "PaymentOrder"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

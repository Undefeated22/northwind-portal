-- CreateTable
CREATE TABLE "StoredSecret" (
    "id" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "ciphertext" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoredSecret_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoredSecret_handle_key" ON "StoredSecret"("handle");

-- CreateIndex
CREATE INDEX "StoredSecret_createdAt_idx" ON "StoredSecret"("createdAt");

-- AlterTable
ALTER TABLE "ProjectRankRestriction" ADD COLUMN     "approvalActions" "AgentAction"[] DEFAULT ARRAY[]::"AgentAction"[];

-- CreateTable
CREATE TABLE "RunnerRequest" (
    "id" TEXT NOT NULL,
    "runnerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "payload" JSONB NOT NULL,
    "result" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "RunnerRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RunnerRequest_runnerId_status_idx" ON "RunnerRequest"("runnerId", "status");

-- AddForeignKey
ALTER TABLE "RunnerRequest" ADD CONSTRAINT "RunnerRequest_runnerId_fkey" FOREIGN KEY ("runnerId") REFERENCES "Runner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

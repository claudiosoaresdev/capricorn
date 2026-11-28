-- DropIndex
DROP INDEX "AgentPermissionException_agentId_projectId_idx";

-- AlterTable
ALTER TABLE "ApprovalRequest" ADD COLUMN     "runnerNotifiedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "AgentPermissionException_agentId_projectId_revokedAt_idx" ON "AgentPermissionException"("agentId", "projectId", "revokedAt");

-- DropIndex
DROP INDEX "Plan_proposedByRunId_key";

-- CreateIndex
CREATE INDEX "Plan_proposedByRunId_idx" ON "Plan"("proposedByRunId");

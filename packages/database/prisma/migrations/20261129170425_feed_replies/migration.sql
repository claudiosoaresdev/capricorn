-- CreateIndex
CREATE INDEX "FeedPost_runId_idx" ON "FeedPost"("runId");

-- CreateIndex
CREATE INDEX "Run_taskRole_status_idx" ON "Run"("taskRole", "status");

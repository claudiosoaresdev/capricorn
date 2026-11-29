-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('AWAITING_START', 'RUNNING', 'PAUSED', 'NO_CREDIT', 'FAILED', 'COMPLETED', 'CANCELLED', 'REPLACED');

-- CreateEnum
CREATE TYPE "TaskKind" AS ENUM ('WORK', 'VERIFY', 'DOCUMENT', 'SUBTASK');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'WAITING_LEADER', 'WAITING_REVIEWER', 'DISTRIBUTING', 'WORKING', 'REVIEWING', 'PAUSED_NO_APPROVAL', 'PAUSED_NO_CREDIT', 'FAILED', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskOutcome" AS ENUM ('DONE', 'REWORK');

-- CreateEnum
CREATE TYPE "FeedPostType" AS ENUM ('MESSAGE', 'HANDOFF', 'HELP_REQUEST', 'REPORT', 'DECISION', 'APPROVAL', 'SYSTEM');

-- CreateEnum
CREATE TYPE "FeedAuthorKind" AS ENUM ('AGENT', 'PERSON', 'SYSTEM');

-- AlterTable
ALTER TABLE "Run" ADD COLUMN     "resultText" TEXT,
ADD COLUMN     "taskId" TEXT,
ADD COLUMN     "taskRole" TEXT,
ADD COLUMN     "threadId" TEXT,
ALTER COLUMN "chatId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "Plan" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "proposedByRunId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "status" "PlanStatus" NOT NULL DEFAULT 'AWAITING_START',
    "estimateUsd" DECIMAL(12,6) NOT NULL,
    "estimateMinutes" INTEGER NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "startedByUserId" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "cancelledByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "parentId" TEXT,
    "n" INTEGER NOT NULL,
    "kind" "TaskKind" NOT NULL,
    "title" TEXT NOT NULL,
    "acceptance" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "squadId" TEXT,
    "dependsOn" INTEGER[],
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "leaderId" TEXT,
    "assigneeId" TEXT,
    "verifierId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "reworks" INTEGER NOT NULL DEFAULT 0,
    "outcome" "TaskOutcome",
    "outcomeNote" TEXT,
    "reworkNote" TEXT,
    "pendingRole" TEXT,
    "solo" BOOLEAN NOT NULL DEFAULT false,
    "round" INTEGER NOT NULL DEFAULT 0,
    "pausedApprovalId" TEXT,
    "failureReason" TEXT,
    "currentRunId" TEXT,
    "sessionId" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedThread" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "taskId" TEXT,
    "generalOf" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedPost" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "type" "FeedPostType" NOT NULL,
    "authorKind" "FeedAuthorKind" NOT NULL,
    "authorAgentId" TEXT,
    "authorUserId" TEXT,
    "text" TEXT NOT NULL,
    "targetSquadId" TEXT,
    "approvalId" TEXT,
    "runId" TEXT,
    "eventId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedMention" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "deliveredRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedMention_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plan_proposedByRunId_key" ON "Plan"("proposedByRunId");

-- CreateIndex
CREATE INDEX "Plan_projectId_createdAt_idx" ON "Plan"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "Plan_chatId_status_idx" ON "Plan"("chatId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Plan_projectId_slug_key" ON "Plan"("projectId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "Task_currentRunId_key" ON "Task"("currentRunId");

-- CreateIndex
CREATE INDEX "Task_planId_idx" ON "Task"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "Task_planId_parentId_n_key" ON "Task"("planId", "parentId", "n");

-- CreateIndex
CREATE UNIQUE INDEX "FeedThread_taskId_key" ON "FeedThread"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "FeedThread_generalOf_key" ON "FeedThread"("generalOf");

-- CreateIndex
CREATE INDEX "FeedThread_projectId_idx" ON "FeedThread"("projectId");

-- CreateIndex
CREATE UNIQUE INDEX "FeedPost_eventId_key" ON "FeedPost"("eventId");

-- CreateIndex
CREATE INDEX "FeedPost_threadId_createdAt_idx" ON "FeedPost"("threadId", "createdAt");

-- CreateIndex
CREATE INDEX "FeedMention_agentId_deliveredRunId_idx" ON "FeedMention"("agentId", "deliveredRunId");

-- CreateIndex
CREATE INDEX "Run_taskId_idx" ON "Run"("taskId");

-- CreateIndex
CREATE INDEX "Run_agentId_status_idx" ON "Run"("agentId", "status");

-- AddForeignKey
ALTER TABLE "Run" ADD CONSTRAINT "Run_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Run" ADD CONSTRAINT "Run_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "FeedThread"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_chatId_fkey" FOREIGN KEY ("chatId") REFERENCES "Chat"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Plan" ADD CONSTRAINT "Plan_proposedByRunId_fkey" FOREIGN KEY ("proposedByRunId") REFERENCES "Run"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_planId_fkey" FOREIGN KEY ("planId") REFERENCES "Plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_squadId_fkey" FOREIGN KEY ("squadId") REFERENCES "Squad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_leaderId_fkey" FOREIGN KEY ("leaderId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_verifierId_fkey" FOREIGN KEY ("verifierId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_currentRunId_fkey" FOREIGN KEY ("currentRunId") REFERENCES "Run"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedThread" ADD CONSTRAINT "FeedThread_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedThread" ADD CONSTRAINT "FeedThread_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedThread" ADD CONSTRAINT "FeedThread_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "FeedThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedPost" ADD CONSTRAINT "FeedPost_authorAgentId_fkey" FOREIGN KEY ("authorAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedMention" ADD CONSTRAINT "FeedMention_postId_fkey" FOREIGN KEY ("postId") REFERENCES "FeedPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedMention" ADD CONSTRAINT "FeedMention_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "FeedThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedMention" ADD CONSTRAINT "FeedMention_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- As tarefas do topo (sem parentId) não repetem `n` no plano: o unique (planId, parentId, n) não vale com NULL.
CREATE UNIQUE INDEX "Task_planId_n_top_key" ON "Task" ("planId", "n") WHERE "parentId" IS NULL;

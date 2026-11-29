-- CreateIndex
CREATE UNIQUE INDEX "FeedMention_postId_agentId_key" ON "FeedMention"("postId", "agentId");

-- Um só rascunho (AWAITING_START) por chat: dois `propose_plan` ao mesmo tempo não deixam dois.
CREATE UNIQUE INDEX "Plan_one_draft_per_chat" ON "Plan" ("chatId") WHERE "status" = 'AWAITING_START';

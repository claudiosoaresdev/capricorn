-- AlterTable
ALTER TABLE "ProjectRankRestriction" ADD COLUMN     "allowedActions" "AgentAction"[] DEFAULT ARRAY[]::"AgentAction"[];

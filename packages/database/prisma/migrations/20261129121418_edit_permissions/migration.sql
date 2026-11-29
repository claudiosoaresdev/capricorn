-- AlterTable
ALTER TABLE "ProjectRankRestriction" ADD COLUMN     "allowedActions" "AgentAction"[] DEFAULT ARRAY[]::"AgentAction"[];

-- Projetos já abertos: o que não está negado nem pede aprovação passa a constar como liberado.
UPDATE "ProjectRankRestriction"
SET "allowedActions" = ARRAY(
  SELECT a
  FROM unnest(ARRAY['READ', 'EDIT', 'RUN_COMMAND', 'PUSH']::"AgentAction"[]) AS a
  WHERE NOT (a = ANY ("deniedActions")) AND NOT (a = ANY ("approvalActions"))
);

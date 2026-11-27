-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "hiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "hiredByUserId" TEXT,
ADD COLUMN     "iconFace" INTEGER,
ADD COLUMN     "iconScheme" TEXT,
ADD COLUMN     "memoryProfile" JSONB,
ADD COLUMN     "memoryProfileUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "modelId" TEXT,
ADD COLUMN     "nameKey" TEXT,
ADD COLUMN     "personality" JSONB,
ADD COLUMN     "roleId" TEXT,
ADD COLUMN     "sector" TEXT,
ADD COLUMN     "squadId" TEXT,
ADD COLUMN     "workModelId" TEXT;

-- Backfill: nome normalizado como o `nameKey` de @capricorn/agents (trim, espaços colapsados, minúsculas).
UPDATE "Agent" SET "nameKey" = lower(regexp_replace(regexp_replace("name", '^\s+|\s+$', '', 'g'), '\s+', ' ', 'g'));
ALTER TABLE "Agent" ALTER COLUMN "nameKey" SET NOT NULL;

-- Backfill: as Capris do marco 1 (a única LEGEND de cada empresa) ganham função, setor e modelos.
-- O rosto fica null: a leitura cai em `agentIconFor(id)`.
UPDATE "Agent"
SET "roleId" = 'board.director',
    "sector" = 'board',
    "modelId" = 'sonnet-5.5',
    "workModelId" = 'sonnet-5.5'
WHERE "rank" = 'LEGEND';

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Squad" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Squad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgentRole" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "sector" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "responsibilities" TEXT[],
    "tools" TEXT[],
    "starterSkills" TEXT[],
    "canLeadSquad" BOOLEAN NOT NULL DEFAULT false,
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Team_companyId_sector_key" ON "Team"("companyId", "sector");

-- CreateIndex
CREATE INDEX "Squad_teamId_idx" ON "Squad"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "Squad_companyId_name_key" ON "Squad"("companyId", "name");

-- CreateIndex
CREATE INDEX "AgentRole_companyId_createdAt_idx" ON "AgentRole"("companyId", "createdAt");

-- CreateIndex
CREATE INDEX "Agent_squadId_idx" ON "Agent"("squadId");

-- CreateIndex
CREATE UNIQUE INDEX "Agent_companyId_nameKey_key" ON "Agent"("companyId", "nameKey");

-- AddForeignKey
ALTER TABLE "Agent" ADD CONSTRAINT "Agent_squadId_fkey" FOREIGN KEY ("squadId") REFERENCES "Squad"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Team" ADD CONSTRAINT "Team_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Squad" ADD CONSTRAINT "Squad_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Squad" ADD CONSTRAINT "Squad_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgentRole" ADD CONSTRAINT "AgentRole_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;


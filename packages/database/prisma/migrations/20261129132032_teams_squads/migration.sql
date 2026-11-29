-- CreateEnum
CREATE TYPE "SquadLeaderMode" AS ENUM ('AUTO', 'MANUAL');

-- AlterTable
ALTER TABLE "Squad" ADD COLUMN     "createdByUserId" TEXT,
ADD COLUMN     "leaderId" TEXT,
ADD COLUMN     "leaderMode" "SquadLeaderMode" NOT NULL DEFAULT 'AUTO',
ADD COLUMN     "leaderSetByUserId" TEXT;

-- AddForeignKey
ALTER TABLE "Squad" ADD CONSTRAINT "Squad_leaderId_fkey" FOREIGN KEY ("leaderId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Squad" ADD CONSTRAINT "Squad_leaderSetByUserId_fkey" FOREIGN KEY ("leaderSetByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Squad" ADD CONSTRAINT "Squad_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

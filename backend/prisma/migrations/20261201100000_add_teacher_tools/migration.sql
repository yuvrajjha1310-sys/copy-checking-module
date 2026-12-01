-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "holdMarks" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "recheckNote" TEXT,
ADD COLUMN     "recheckRequestedAt" TIMESTAMP(3),
ADD COLUMN     "recheckStatus" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "section" TEXT;

-- CreateTable
CREATE TABLE "KeyTemplate" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "questions" JSONB NOT NULL,
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KeyTemplate_pkey" PRIMARY KEY ("id")
);

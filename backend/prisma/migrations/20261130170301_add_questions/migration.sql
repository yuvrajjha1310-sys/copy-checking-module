-- AlterTable
ALTER TABLE "Assignment" ADD COLUMN     "latePenaltyPercent" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "AutoResult" ADD COLUMN     "aiUsed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lateDeduction" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "needsReview" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Question" (
    "id" SERIAL NOT NULL,
    "assignmentId" INTEGER NOT NULL,
    "number" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "marks" INTEGER NOT NULL DEFAULT 10,
    "correctAnswer" TEXT,
    "checklist" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionResult" (
    "id" SERIAL NOT NULL,
    "autoResultId" INTEGER NOT NULL,
    "questionId" INTEGER NOT NULL,
    "marksAwarded" DOUBLE PRECISION NOT NULL,
    "maxMarks" INTEGER NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "matchedPoints" JSONB NOT NULL,
    "missedPoints" JSONB NOT NULL,
    "feedback" TEXT,

    CONSTRAINT "QuestionResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Question_assignmentId_idx" ON "Question"("assignmentId");

-- CreateIndex
CREATE INDEX "QuestionResult_autoResultId_idx" ON "QuestionResult"("autoResultId");

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionResult" ADD CONSTRAINT "QuestionResult_autoResultId_fkey" FOREIGN KEY ("autoResultId") REFERENCES "AutoResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionResult" ADD CONSTRAINT "QuestionResult_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

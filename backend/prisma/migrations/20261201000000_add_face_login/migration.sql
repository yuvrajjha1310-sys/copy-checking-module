-- AlterTable
ALTER TABLE "User" ADD COLUMN     "faceDescriptors" JSONB,
ADD COLUMN     "faceEnrolledAt" TIMESTAMP(3);

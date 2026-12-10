-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'PM';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isProjectHead" BOOLEAN NOT NULL DEFAULT false;

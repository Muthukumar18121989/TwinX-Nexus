-- AlterTable
ALTER TABLE "Component" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "figmaUrl" TEXT,
ADD COLUMN     "states" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "Hotspot" ADD COLUMN     "order" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ScreenComponent" ADD COLUMN     "targetScreenId" TEXT;

-- AlterTable
ALTER TABLE "UserFlow" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "graphVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ownerId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "ScreenVersion" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "screenId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "note" TEXT,
    "storageKey" TEXT,
    "fileName" TEXT,
    "mimeType" TEXT,
    "sizeBytes" INTEGER,
    "checksum" TEXT,
    "width" INTEGER,
    "height" INTEGER,
    "data" BYTEA,
    "thumb" BYTEA,
    "snapshot" JSONB,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScreenVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScreenVersion_screenId_version_key" ON "ScreenVersion"("screenId", "version");

-- CreateIndex
CREATE INDEX "FlowEdge_flowId_idx" ON "FlowEdge"("flowId");

-- CreateIndex
CREATE INDEX "FlowNode_flowId_idx" ON "FlowNode"("flowId");

-- CreateIndex
CREATE INDEX "FlowNode_screenId_idx" ON "FlowNode"("screenId");

-- CreateIndex
CREATE INDEX "Hotspot_screenId_idx" ON "Hotspot"("screenId");

-- CreateIndex
CREATE INDEX "IANode_projectId_parentId_idx" ON "IANode"("projectId", "parentId");

-- CreateIndex
CREATE INDEX "ScreenComponent_screenId_idx" ON "ScreenComponent"("screenId");

-- CreateIndex
CREATE INDEX "ScreenComponent_componentId_idx" ON "ScreenComponent"("componentId");

-- AddForeignKey
ALTER TABLE "ScreenVersion" ADD CONSTRAINT "ScreenVersion_screenId_fkey" FOREIGN KEY ("screenId") REFERENCES "Screen"("id") ON DELETE CASCADE ON UPDATE CASCADE;

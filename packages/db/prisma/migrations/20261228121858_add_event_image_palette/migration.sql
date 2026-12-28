-- AlterTable
ALTER TABLE "event" ADD COLUMN     "color_palette_enabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "image_color_palette" (
    "id" TEXT NOT NULL,
    "vibrant" TEXT,
    "dark_vibrant" TEXT,
    "light_vibrant" TEXT,
    "muted" TEXT,
    "dark_muted" TEXT,
    "light_muted" TEXT,
    "event_id" TEXT,

    CONSTRAINT "image_color_palette_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "image_color_palette_event_id_key" ON "image_color_palette"("event_id");

-- AddForeignKey
ALTER TABLE "image_color_palette" ADD CONSTRAINT "image_color_palette_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

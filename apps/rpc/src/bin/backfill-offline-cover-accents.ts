import { createPrisma } from "@dotkomonline/db"
import { readCoverAccentRgb } from "../modules/offline/offline-cover-accent"

async function main() {
  const databaseUrl = process.env.DATABASE_URL
  if (databaseUrl === undefined || databaseUrl === "") {
    throw new Error("Missing DATABASE_URL")
  }

  const prisma = createPrisma(databaseUrl)
  const offlines = await prisma.offline.findMany({
    select: {
      id: true,
      title: true,
      imageUrl: true,
    },
    orderBy: {
      publishedAt: "desc",
    },
  })

  let updatedCount = 0
  let failedCount = 0

  for (const offline of offlines) {
    const coverAccentRgb = await readCoverAccentRgb(offline.imageUrl)
    await prisma.offline.update({
      where: {
        id: offline.id,
      },
      data: {
        coverAccentRgb,
      },
    })

    if (coverAccentRgb === null) {
      failedCount += 1
      console.log(`null ${offline.title}`)
    } else {
      updatedCount += 1
      console.log(`${coverAccentRgb} ${offline.title}`)
    }
  }

  console.log(`updated=${updatedCount} failed=${failedCount} total=${offlines.length}`)
  await prisma.$disconnect()
}

void main()

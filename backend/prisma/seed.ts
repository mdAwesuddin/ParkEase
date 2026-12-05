import 'dotenv/config'
import { AccountStatus, PrismaClient, Role } from '@prisma/client'
import { seedParkingAmenities } from '../src/modules/parking/amenities.catalog.js'

const prisma = new PrismaClient()

async function seed() {
  const adminEmailRaw = (process.env.SEED_ADMIN_EMAIL || 'admin@parkease.local').trim()
  const adminNormalized = adminEmailRaw.toLowerCase()

  const adminUser = await prisma.user.upsert({
    where: { normalizedEmail: adminNormalized },
    update: {
      emailVerified: true,
      accountStatus: AccountStatus.ACTIVE,
    },
    create: {
      email: adminEmailRaw,
      normalizedEmail: adminNormalized,
      emailVerified: true,
      accountStatus: AccountStatus.ACTIVE,
    },
  })

  await prisma.userRole.upsert({
    where: {
      userId_role: {
        userId: adminUser.id,
        role: Role.ADMIN,
      },
    },
    update: {},
    create: {
      userId: adminUser.id,
      role: Role.ADMIN,
    },
  })

  const amenityCount = await seedParkingAmenities(prisma)

  console.log(`[seed] Pre-provisioned ADMIN account ready: ${adminUser.normalizedEmail}`)
  console.log(`[seed] Structured parking amenities ready: ${amenityCount} items`)
}

seed()
  .catch((error) => {
    console.error('[seed] Failed to seed database:', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })

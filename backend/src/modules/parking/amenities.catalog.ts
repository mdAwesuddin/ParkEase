import type { Prisma, PrismaClient } from '@prisma/client'

export interface AmenitySeedDefinition {
  code: string
  name: string
  description: string
  category: 'STRUCTURE' | 'SECURITY' | 'EV' | 'ACCESS' | 'FACILITY'
  iconKey: string
}

export const PARKING_AMENITY_CATALOG: readonly AmenitySeedDefinition[] = [
  {
    code: 'COVERED_PARKING',
    name: 'Covered parking',
    description: 'Weather-protected roofed or indoor parking bays.',
    category: 'STRUCTURE',
    iconKey: 'warehouse',
  },
  {
    code: 'OPEN_PARKING',
    name: 'Open parking',
    description: 'Open-air surface parking bays with direct drive-in access.',
    category: 'STRUCTURE',
    iconKey: 'sun',
  },
  {
    code: 'CCTV',
    name: 'CCTV surveillance',
    description: 'Continuous camera monitoring across entrances and parking aisles.',
    category: 'SECURITY',
    iconKey: 'cctv',
  },
  {
    code: 'SECURITY_GUARD',
    name: 'Security guard',
    description: 'On-site uniformed security personnel overseeing entry and exit.',
    category: 'SECURITY',
    iconKey: 'shield-check',
  },
  {
    code: 'EV_CHARGING',
    name: 'EV charging',
    description: 'Dedicated electric vehicle charging points available on premises.',
    category: 'EV',
    iconKey: 'zap',
  },
  {
    code: 'LIGHTING',
    name: 'Lighting',
    description: 'Well-lit lanes, ramps, and pedestrian walkways after dark.',
    category: 'SECURITY',
    iconKey: 'lightbulb',
  },
  {
    code: 'WHEELCHAIR_ACCESSIBLE',
    name: 'Wheelchair accessibility',
    description: 'Accessible bays, step-free pathways, or elevator access.',
    category: 'ACCESS',
    iconKey: 'accessibility',
  },
  {
    code: 'VALET_PARKING',
    name: 'Valet parking',
    description: 'Attended vehicle drop-off and retrieval service at the entrance.',
    category: 'FACILITY',
    iconKey: 'key-round',
  },
  {
    code: 'WASHROOM',
    name: 'Washroom facilities',
    description: 'On-site restroom facilities accessible to parked motorists.',
    category: 'FACILITY',
    iconKey: 'bath',
  },
  {
    code: 'ACCESS_24_7',
    name: '24/7 access',
    description: 'Round-the-clock entry and exit access every day of the week.',
    category: 'ACCESS',
    iconKey: 'clock',
  },
] as const

export async function seedParkingAmenities(
  prisma: PrismaClient | Prisma.TransactionClient,
): Promise<number> {
  for (const amenity of PARKING_AMENITY_CATALOG) {
    await prisma.parkingAmenity.upsert({
      where: { code: amenity.code },
      update: {
        name: amenity.name,
        description: amenity.description,
        category: amenity.category,
        iconKey: amenity.iconKey,
      },
      create: {
        code: amenity.code,
        name: amenity.name,
        description: amenity.description,
        category: amenity.category,
        iconKey: amenity.iconKey,
      },
    })
  }
  return PARKING_AMENITY_CATALOG.length
}

import { motion } from 'framer-motion'
import { CheckCircle2, ShieldCheck } from 'lucide-react'
import { Reveal } from '@/components/shared/MotionPrimitives'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EASE_OUT_EXPO } from '@/lib/motion'

interface WorkflowHighlight {
  id: string
  role: 'driver' | 'owner'
  category: string
  title: string
  description: string
  capability: string
}

const WORKFLOW_HIGHLIGHTS: WorkflowHighlight[] = [
  {
    id: 'driver-search',
    role: 'driver',
    category: 'Smart Discovery',
    title: 'Find Compatible Parking Before You Drive',
    description:
      'Search by city, landmark, current location, or plain-language needs to compare covered garages, EV charging bays, and upfront INR pricing.',
    capability: 'Live availability + map & AI-assisted filtering',
  },
  {
    id: 'driver-qr',
    role: 'driver',
    category: 'Digital Access',
    title: 'Instant Booking & Cryptographic QR Entry',
    description:
      'Reserve a bay in advance with transparent cancellation terms and access your unique digital QR pass right from your booking dashboard.',
    capability: 'Verified check-in & check-out session tracking',
  },
  {
    id: 'driver-payments',
    role: 'driver',
    category: 'Flexible Checkout',
    title: 'Upfront or Pay-After-Parking Options',
    description:
      'Choose listings that support online checkout or post-parking settlement, apply eligible promotional coupons, and track full payment receipts.',
    capability: 'Transparent INR pricing & dispute protection',
  },
  {
    id: 'owner-listings',
    role: 'owner',
    category: 'Facility Setup',
    title: 'Structured Multi-Vehicle Space Management',
    description:
      'Configure capacities, hourly and daily INR pricing per vehicle type, operating hours, clearance details, and amenities from one owner portal.',
    capability: 'Administrator-reviewed quality standards',
  },
  {
    id: 'owner-gate',
    role: 'owner',
    category: 'Gate Operations',
    title: 'Fast QR Verification & Live Session Controls',
    description:
      'Verify arriving drivers with QR scanning or booking references, record accurate check-in and check-out times, and monitor active occupancy.',
    capability: 'Real-time booking & session notifications',
  },
  {
    id: 'owner-growth',
    role: 'owner',
    category: 'Business Tools',
    title: 'Earnings Ledgers, Insights & Promotions',
    description:
      'Review verified earnings and settlement records, run listing promotional campaigns, and explore demand and pricing recommendations backed by booking history.',
    capability: 'Transparent financial tracking & owner analytics',
  },
]

function HighlightGrid({ items }: { items: WorkflowHighlight[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
      {items.map((item, idx) => (
        <motion.article
          key={item.id}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          whileHover={{ y: -5 }}
          transition={{ duration: 0.4, delay: idx * 0.07, ease: EASE_OUT_EXPO }}
          className="group flex flex-col justify-between rounded-3xl border border-slate-200/85 bg-white p-6 shadow-card transition-shadow duration-300 hover:border-brand-teal/35 hover:shadow-card-hover space-y-6"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-teal-soft text-brand-teal transition-transform duration-300 group-hover:scale-110">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <Badge variant="neutral">{item.category}</Badge>
            </div>
            <h3 className="font-heading text-base font-bold text-brand-navy">{item.title}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
          </div>

          <div className="pt-4 border-t border-slate-100">
            <p className="text-xs font-semibold text-brand-teal">{item.capability}</p>
          </div>
        </motion.article>
      ))}
    </div>
  )
}

export function TestimonialsSection() {
  const driverHighlights = WORKFLOW_HIGHLIGHTS.filter((s) => s.role === 'driver')
  const ownerHighlights = WORKFLOW_HIGHLIGHTS.filter((s) => s.role === 'owner')

  return (
    <section className="py-20 lg:py-24">
      <div className="container space-y-10">
        <Reveal className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
              Built for Both Sides of the Marketplace
            </p>
            <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy">
              Designed around real-world urban parking workflows
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Parqorbit brings drivers and verified parking operators together with clear
              booking rules, reliable check-in verification, and transparent pricing.
            </p>
          </div>

          <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 max-w-md shadow-sm">
            <ShieldCheck className="h-4 w-4 shrink-0 text-brand-teal mt-0.5" />
            <span>
              <strong>Verified Reviews Only:</strong> Ratings and reviews on Parqorbit listing
              pages are submitted exclusively by customers with completed bookings.
            </span>
          </div>
        </Reveal>

        <Tabs defaultValue="drivers" className="w-full">
          <TabsList className="grid w-full grid-cols-2 sm:inline-flex sm:w-auto">
            <TabsTrigger value="drivers" className="px-3 text-xs sm:px-4 sm:text-sm">
              For Drivers
            </TabsTrigger>
            <TabsTrigger value="owners" className="px-3 text-xs sm:px-4 sm:text-sm">
              For Parking Owners
            </TabsTrigger>
          </TabsList>
          <TabsContent value="drivers">
            <HighlightGrid items={driverHighlights} />
          </TabsContent>
          <TabsContent value="owners">
            <HighlightGrid items={ownerHighlights} />
          </TabsContent>
        </Tabs>
      </div>
    </section>
  )
}

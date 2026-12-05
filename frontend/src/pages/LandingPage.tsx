import { Footer } from '@/components/layout/Footer'
import { Navbar } from '@/components/layout/Navbar'
import { BecomeOwnerSection } from '@/features/landing/components/BecomeOwnerSection'
import { CustomerBenefitsSection } from '@/features/landing/components/CustomerBenefitsSection'
import { FaqSection } from '@/features/landing/components/FaqSection'
import { FeaturedLocations } from '@/features/landing/components/FeaturedLocations'
import { HeroSection } from '@/features/landing/components/HeroSection'
import { HowItWorksSection } from '@/features/landing/components/HowItWorksSection'
import { ListingsExplorer } from '@/features/landing/components/ListingsExplorer'
import { PlatformFeaturesSection } from '@/features/landing/components/PlatformFeaturesSection'
import { TestimonialsSection } from '@/features/landing/components/TestimonialsSection'

export function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-surface-soft text-brand-navy overflow-x-clip">
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <FeaturedLocations />
        <ListingsExplorer />
        <HowItWorksSection />
        <CustomerBenefitsSection />
        <BecomeOwnerSection />
        <PlatformFeaturesSection />
        <TestimonialsSection />
        <FaqSection />
      </main>
      <Footer />
    </div>
  )
}

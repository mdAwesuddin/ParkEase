import { Reveal } from '@/components/shared/MotionPrimitives'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FAQ_ITEMS } from '@/data/mockContent'

export function FaqSection() {
  const driverFaqs = FAQ_ITEMS.filter((item) => item.audience === 'drivers')
  const ownerFaqs = FAQ_ITEMS.filter((item) => item.audience === 'owners')

  return (
    <section
      id="faq"
      className="py-20 lg:py-24 bg-white border-t border-slate-200/70 scroll-mt-20"
    >
      <div className="container max-w-4xl space-y-10">
        <Reveal className="text-center space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-teal">
            Frequently Asked Questions
          </p>
          <h2 className="font-heading text-3xl sm:text-4xl font-extrabold text-brand-navy">
            Clear answers about Parqorbit
          </h2>
          <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto">
            Learn how Phase 1 preview data works, how browser geolocation is handled, and how
            driver and owner portals are structured.
          </p>
        </Reveal>

        <Reveal delay={0.08}>
          <Tabs defaultValue="drivers" className="w-full">
            <div className="flex justify-center">
              <TabsList>
                <TabsTrigger value="drivers">For Drivers</TabsTrigger>
                <TabsTrigger value="owners">For Parking Owners</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="drivers">
              <Accordion
                type="single"
                collapsible
                defaultValue={driverFaqs[0]?.id}
                className="space-y-3"
              >
                {driverFaqs.map((faq) => (
                  <AccordionItem key={faq.id} value={faq.id}>
                    <AccordionTrigger>{faq.question}</AccordionTrigger>
                    <AccordionContent>{faq.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </TabsContent>

            <TabsContent value="owners">
              <Accordion
                type="single"
                collapsible
                defaultValue={ownerFaqs[0]?.id}
                className="space-y-3"
              >
                {ownerFaqs.map((faq) => (
                  <AccordionItem key={faq.id} value={faq.id}>
                    <AccordionTrigger>{faq.question}</AccordionTrigger>
                    <AccordionContent>{faq.answer}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </TabsContent>
          </Tabs>
        </Reveal>
      </div>
    </section>
  )
}

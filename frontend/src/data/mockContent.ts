import type { FaqEntry, IllustrativeScenario } from '@/types/parking'

export const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Search by Destination or Location',
    description:
      'Enter a neighborhood, venue, or opt in to browser geolocation, then refine by arrival window and vehicle size.',
    detail: 'Compare hourly rates, daily caps, height clearances, and EV amenities side by side.',
  },
  {
    step: '02',
    title: 'Explore Listings & Interactive Map',
    description:
      'Inspect space details, walking distance, and structure type with synchronized map price markers.',
    detail: 'Filter for covered garages, ADA-accessible bays, or EV chargers in a single click.',
  },
  {
    step: '03',
    title: 'Reserve Ahead & Arrive Calmly',
    description:
      'Review transparent booking summaries and access instructions before you leave, eliminating circling.',
    detail: 'Live reservation checkout and digital pass issuance are scheduled for upcoming release phases.',
  },
] as const

export const CUSTOMER_BENEFITS = [
  {
    title: 'Upfront Price Comparisons',
    description:
      'See sample hourly rates alongside daily maximums before you commit, so there are no gate-side pricing surprises.',
    tag: 'Transparent Rates',
  },
  {
    title: 'Vehicle & Clearance Matching',
    description:
      'Filter options for compact cars, tall SUVs, motorcycles, or electric vehicles so every bay fits your vehicle specifications.',
    tag: 'Right-Sized Bays',
  },
  {
    title: 'Synchronized Map Discovery',
    description:
      'Switch effortlessly between rich listing cards and spatial price pins to gauge walking distance to your exact destination.',
    tag: 'Spatial Clarity',
  },
  {
    title: 'EV & Accessibility Filters',
    description:
      'Surface covered structures, EV wall connectors, step-free entrances, and 24/7 monitored facilities without digging through fine print.',
    tag: 'Essential Amenities',
  },
] as const

export const PLATFORM_FEATURES = [
  {
    title: 'Interactive Spatial Search',
    description:
      'Modular map architecture supporting zoom, pan, and instant synchronization between parking cards and price markers—ready for OpenStreetMap & PostGIS geospatial queries.',
    category: 'Discovery',
  },
  {
    title: 'Flexible Time-Window Filtering',
    description:
      'Plan short urban errands, full workdays, or multi-day airport stays with automatic duration-based cost previews.',
    category: 'Planning',
  },
  {
    title: 'EV-Ready Infrastructure Tags',
    description:
      'Clear labeling for electric vehicle charging hubs, connector availability, and indoor lounge amenities.',
    category: 'Mobility',
  },
  {
    title: 'Structured Owner Listings',
    description:
      'Purpose-built workflows for commercial garages, office decks, and residential courtyards to define schedules, clearances, and pricing rules.',
    category: 'Supply Tools',
  },
  {
    title: 'Dedicated User & Owner Portals',
    description:
      'Clean separation between driver booking workflows and property owner listing management as platform modules roll out.',
    category: 'Architecture',
  },
  {
    title: 'Privacy-Respecting Location Lookup',
    description:
      'Browser geolocation is requested strictly on explicit user click—never tracked in the background.',
    category: 'Trust & Privacy',
  },
] as const

/**
 * Illustrative user-story perspectives demonstrating intended Parqorbit workflows.
 * Explicitly presented as sample design scenarios, not testimonials from real customers.
 */
export const ILLUSTRATIVE_SCENARIOS: IllustrativeScenario[] = [
  {
    id: 'scenario-commuter',
    role: 'driver',
    personaTitle: 'Downtown Commuter Scenario',
    contextLabel: 'Illustrative Driver Perspective',
    scenarioQuote:
      '“Comparing clearance height and daily max rates before heading into the financial district removes the usual 15-minute morning search for a covered bay.”',
    keyNeed: 'Fast destination search + daily cap transparency',
  },
  {
    id: 'scenario-ev-driver',
    role: 'driver',
    personaTitle: 'EV Urban Errand Scenario',
    contextLabel: 'Illustrative Driver Perspective',
    scenarioQuote:
      '“Being able to filter specifically for covered EV charging hubs near Midtown meetings lets me combine parking and charging in one predictable stop.”',
    keyNeed: 'EV vehicle filter + amenity badges',
  },
  {
    id: 'scenario-traveler',
    role: 'driver',
    personaTitle: 'Multi-Day Airport Trip Scenario',
    contextLabel: 'Illustrative Driver Perspective',
    scenarioQuote:
      '“Seeing skybridge access, walking minutes, and multi-day rate caps in one card view makes planning an early morning departure much calmer.”',
    keyNeed: 'Date-range pricing preview + access notes',
  },
  {
    id: 'scenario-office-owner',
    role: 'owner',
    personaTitle: 'Mixed-Use Building Manager Scenario',
    contextLabel: 'Illustrative Owner Perspective',
    scenarioQuote:
      '“Our building deck sits largely quiet after 6 PM and on weekends. Listing off-peak slots with clear clearance rules turns idle space into an organized neighborhood asset.”',
    keyNeed: 'Schedule-based inventory controls',
  },
  {
    id: 'scenario-courtyard-owner',
    role: 'owner',
    personaTitle: 'Waterfront Property Partner Scenario',
    contextLabel: 'Illustrative Owner Perspective',
    scenarioQuote:
      '“Having a dedicated owner portal separate from driver booking keeps pricing updates, access instructions, and space specifications easy to maintain.”',
    keyNeed: 'Dedicated Owner Portal workflow',
  },
  {
    id: 'scenario-garage-operator',
    role: 'owner',
    personaTitle: 'Boutique Garage Operator Scenario',
    contextLabel: 'Illustrative Owner Perspective',
    scenarioQuote:
      '“Clear listing photography, EV tags, and map pins help drivers discover modern indoor structures tucked just a block off busy avenues.”',
    keyNeed: 'High-craft marketplace presentation',
  },
]

export const FAQ_ITEMS: FaqEntry[] = [
  {
    id: 'faq-demo-data',
    audience: 'drivers',
    question: 'Are the parking spaces shown on this page live, bookable inventory?',
    answer:
      'No. This Phase 1 release is an interactive public marketplace preview powered by local demonstration data. Live space inventory, real-time booking confirmation, and backend reservation services will be introduced in subsequent development phases.',
  },
  {
    id: 'faq-location',
    audience: 'drivers',
    question: 'How does the "Current Location" search button work?',
    answer:
      'Browser geolocation is only requested when you explicitly click the Current Location button and grant permission in your browser. In Phase 1, your coordinates are used locally to center the demonstration search experience without sending data to paid external APIs.',
  },
  {
    id: 'faq-vehicle-types',
    audience: 'drivers',
    question: 'Why should I select my vehicle type when searching?',
    answer:
      'Urban garages vary significantly in ceiling clearance, bay width, and charging hardware. Selecting Compact, Sedan, SUV, EV, or Motorcycle filters sample listings to those configured for your vehicle profile.',
  },
  {
    id: 'faq-map',
    audience: 'drivers',
    question: 'How does the interactive map preview connect to the parking list?',
    answer:
      'Hovering over or selecting any parking card highlights its corresponding price pin on the map, and clicking a map marker brings that space into focus. The map module is built behind a clean interface so it can seamlessly transition to Leaflet and OpenStreetMap with PostGIS geo-queries in Phase 2.',
  },
  {
    id: 'faq-owner-list',
    audience: 'owners',
    question: 'Who can list parking spaces on Parqorbit once owner onboarding launches?',
    answer:
      'Parqorbit is being designed for commercial garage operators, mixed-use residential and office buildings, event venues, and authorized private lot owners looking to publish unused parking capacity on defined schedules.',
  },
  {
    id: 'faq-owner-estimator',
    audience: 'owners',
    question: 'Are the numbers in the Owner Revenue Estimator guaranteed earnings?',
    answer:
      'No. The estimator is strictly an illustrative planning calculator that multiplies your chosen space count, sample daily rate, and active days per month. Actual occupancy, pricing, and local regulations vary by market.',
  },
  {
    id: 'faq-owner-login',
    audience: 'owners',
    question: 'What is the difference between User Login and Owner Login?',
    answer:
      'User Login is dedicated to drivers searching and managing upcoming reservations, while Owner Login routes property partners to listing and space-management tools. Both login views are prepared in Phase 1 ahead of backend authentication integration.',
  },
]

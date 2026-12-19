import type { FaqEntry } from '@/types/parking'

export const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Search by Destination or Location',
    description:
      'Enter a city, neighborhood, landmark, or use your current location, then filter by arrival window, amenities, and vehicle type.',
    detail: 'Compare verified INR hourly and daily rates, security features, and EV amenities side by side.',
  },
  {
    step: '02',
    title: 'Inspect Live Availability & Map Pins',
    description:
      'Review space photos, operating hours, walking distance, and pricing details with interactive map discovery.',
    detail: 'Filter for covered garages, CCTV-monitored facilities, accessible bays, or EV chargers in one click.',
  },
  {
    step: '03',
    title: 'Book Ahead & Enter with QR Pass',
    description:
      'Lock in your bay with a transparent price breakdown, complete checkout or pay after parking where supported, and show your QR code at entry.',
    detail: 'Track live parking sessions, receipts, and support tickets directly from your Parqorbit account.',
  },
] as const

export const CUSTOMER_BENEFITS = [
  {
    title: 'Transparent Upfront Pricing',
    description:
      'See exact INR hourly rates, daily caps, and applicable coupon discounts before you confirm your booking.',
    tag: 'Clear Pricing',
  },
  {
    title: 'Vehicle Compatibility Matching',
    description:
      'Filter options for two-wheelers, hatchbacks, sedans, SUVs, electric vehicles, or commercial vehicles so every space fits your vehicle.',
    tag: 'Right-Sized Bays',
  },
  {
    title: 'Interactive Map & Smart Search',
    description:
      'Switch smoothly between listing cards, interactive maps, and plain-language search to compare proximity and pricing.',
    tag: 'Spatial Clarity',
  },
  {
    title: 'Verified Facilities & Digital QR Entry',
    description:
      'Every published space undergoes moderation review, and confirmed bookings generate a unique QR pass for smooth gate check-in.',
    tag: 'Trusted Access',
  },
] as const

export const PLATFORM_FEATURES = [
  {
    title: 'Interactive Spatial Search',
    description:
      'Explore nearby approved parking listings on an interactive map with distance sorting, radius filtering, and natural-language search.',
    category: 'Discovery',
  },
  {
    title: 'Real-Time Availability & Holds',
    description:
      'Capacity-checked reservations verify bay availability for your chosen time window and vehicle type before confirmation.',
    category: 'Booking Engine',
  },
  {
    title: 'EV & Security Amenity Filters',
    description:
      'Quickly identify covered garages, EV charging stations, CCTV monitoring, security guards, and 24/7 accessible facilities.',
    category: 'Mobility',
  },
  {
    title: 'Structured Owner Management',
    description:
      'Dedicated tools for commercial garages and property owners to configure vehicle pricing, operating schedules, promotions, and gate check-ins.',
    category: 'Owner Tools',
  },
  {
    title: 'Dedicated Driver & Owner Portals',
    description:
      'Clean separation between customer reservations, rewards, and support workflows versus owner operations, insights, and earnings.',
    category: 'Experience',
  },
  {
    title: 'Privacy-First Location Lookup',
    description:
      'Browser location is requested only when you explicitly click Current Location—never tracked silently in the background.',
    category: 'Trust & Privacy',
  },
] as const

export const FAQ_ITEMS: FaqEntry[] = [
  {
    id: 'faq-live-inventory',
    audience: 'drivers',
    question: 'Are the parking spaces shown on Parqorbit verified and bookable?',
    answer:
      'Yes. Parqorbit displays only administrator-approved parking listings submitted by registered space owners. Availability and INR pricing are checked in real time when you select your parking window.',
  },
  {
    id: 'faq-location',
    audience: 'drivers',
    question: 'How does the "Current Location" search button work?',
    answer:
      'Browser geolocation is requested strictly when you click Current Location and grant permission in your browser. Your coordinates are used to find nearby approved parking listings sorted by distance.',
  },
  {
    id: 'faq-vehicle-types',
    audience: 'drivers',
    question: 'Why should I select my vehicle type when searching?',
    answer:
      'Parking facilities maintain separate capacities and rates for two-wheelers, hatchbacks, sedans, SUVs, electric vehicles, and commercial vehicles. Selecting your vehicle type ensures accurate availability and pricing.',
  },
  {
    id: 'faq-qr-entry',
    audience: 'drivers',
    question: 'How do I enter the parking facility after booking?',
    answer:
      'Once your booking is confirmed, open My Bookings to view your digital QR entry pass and booking reference. Present the QR code to the facility operator at check-in.',
  },
  {
    id: 'faq-owner-list',
    audience: 'owners',
    question: 'Who can list parking spaces on Parqorbit?',
    answer:
      'Commercial garage operators, mixed-use residential and office buildings, event venues, and authorized private lot owners can register through Owner Login, complete verification, and submit spaces for approval.',
  },
  {
    id: 'faq-owner-estimator',
    audience: 'owners',
    question: 'Are the numbers in the Owner Earnings Planning Calculator guaranteed?',
    answer:
      'No. The calculator multiplies your chosen space count, daily rate, and active days per month purely for planning purposes. Actual earnings depend on bookings, pricing, taxes, and configured platform fees.',
  },
  {
    id: 'faq-owner-login',
    audience: 'owners',
    question: 'What is the difference between User Login and Owner Login?',
    answer:
      'User Login is for drivers searching, booking, and managing parking reservations, while Owner Login opens the owner workspace for listing management, QR gate check-in, analytics, and earnings.',
  },
]

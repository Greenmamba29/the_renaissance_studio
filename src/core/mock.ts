// Demo data. Every name, price and supplier here is sample content, labelled as such in the UI.
import type { Connection, Data, Lot, Org, Profile, Show, SupplierOption } from "./types.ts";

export const ORGS: Org[] = [
  { id: "org_harbor", name: "Harbor Lane Wholesale", kind: "seller" },
  { id: "org_brightline", name: "Brightline Foodservice", kind: "buyer" },
];

export const CATEGORIES = [
  "Food service",
  "Packaging",
  "Apparel",
  "Electronics",
  "Home goods",
  "Beauty",
  "Toys",
  "Health & wellness",
] as const;

const minutesAgo = (now: number, m: number) => new Date(now - m * 60_000).toISOString();
const minutesFromNow = (now: number, m: number) => new Date(now + m * 60_000).toISOString();

export const LOTS: Lot[] = [
  {
    id: "lot_cups",
    title: "16 oz compostable cups, case of 1,000",
    category: "Packaging",
    unitPrice: 0.11,
    floorPrice: 0.085,
    units: 240_000,
    moq: 10_000,
    unitLabel: "cup",
  },
  {
    id: "lot_bottles",
    title: "Stainless water bottles, 24 oz",
    category: "Home goods",
    unitPrice: 3.6,
    floorPrice: 2.95,
    units: 8_000,
    moq: 500,
    unitLabel: "bottle",
  },
  {
    id: "lot_gloves",
    title: "Nitrile gloves, food safe, box of 100",
    category: "Food service",
    unitPrice: 4.2,
    floorPrice: 3.4,
    units: 12_000,
    moq: 200,
    unitLabel: "box",
  },
  {
    id: "lot_hoodies",
    title: "Heavyweight blank hoodies, mixed sizes",
    category: "Apparel",
    unitPrice: 9.75,
    floorPrice: 8.1,
    units: 3_600,
    moq: 120,
    unitLabel: "hoodie",
  },
  {
    id: "lot_earbuds",
    title: "Wireless earbuds, retail boxed",
    category: "Electronics",
    unitPrice: 6.9,
    floorPrice: 5.6,
    units: 5_000,
    moq: 250,
    unitLabel: "pair",
  },
  {
    id: "lot_trays",
    title: "Kraft food trays, 2 lb",
    category: "Food service",
    unitPrice: 0.07,
    floorPrice: 0.055,
    units: 400_000,
    moq: 20_000,
    unitLabel: "tray",
  },
];

// The sourcing catalog the mock Accio adapter searches. Keyword → factory options.
export const SUPPLIER_CATALOG: { keywords: string[]; options: Omit<SupplierOption, "id">[] }[] = [
  {
    keywords: ["bottle", "bottles", "tumbler", "flask"],
    options: [
      {
        supplier: "Yongkang Everbright Drinkware",
        location: "Zhejiang, CN",
        unitPrice: 2.48,
        moq: 1000,
        leadDays: 25,
        sampleDays: 7,
        rating: 4.8,
      },
      {
        supplier: "Hangzhou Steelform Co.",
        location: "Zhejiang, CN",
        unitPrice: 2.71,
        moq: 500,
        leadDays: 20,
        sampleDays: 5,
        rating: 4.6,
      },
      {
        supplier: "Saigon Metalworks",
        location: "Ho Chi Minh City, VN",
        unitPrice: 2.95,
        moq: 300,
        leadDays: 30,
        sampleDays: 9,
        rating: 4.5,
      },
    ],
  },
  {
    keywords: ["glove", "gloves", "nitrile"],
    options: [
      {
        supplier: "Selangor Safety Products",
        location: "Selangor, MY",
        unitPrice: 2.9,
        moq: 500,
        leadDays: 21,
        sampleDays: 6,
        rating: 4.7,
      },
      {
        supplier: "Jiangsu Medguard",
        location: "Jiangsu, CN",
        unitPrice: 3.05,
        moq: 300,
        leadDays: 18,
        sampleDays: 5,
        rating: 4.4,
      },
    ],
  },
  {
    keywords: ["cup", "cups", "compostable", "lid", "lids"],
    options: [
      {
        supplier: "Xiamen Greenpack",
        location: "Fujian, CN",
        unitPrice: 0.072,
        moq: 20000,
        leadDays: 28,
        sampleDays: 6,
        rating: 4.7,
      },
      {
        supplier: "Ecoware Vietnam",
        location: "Binh Duong, VN",
        unitPrice: 0.079,
        moq: 10000,
        leadDays: 24,
        sampleDays: 8,
        rating: 4.5,
      },
    ],
  },
  {
    keywords: ["hoodie", "hoodies", "sweatshirt", "apparel", "tee", "tees", "shirt", "shirts"],
    options: [
      {
        supplier: "Dhaka Knit Composite",
        location: "Dhaka, BD",
        unitPrice: 6.85,
        moq: 300,
        leadDays: 35,
        sampleDays: 10,
        rating: 4.6,
      },
      {
        supplier: "Ningbo Fleece Works",
        location: "Zhejiang, CN",
        unitPrice: 7.4,
        moq: 200,
        leadDays: 28,
        sampleDays: 7,
        rating: 4.5,
      },
    ],
  },
  {
    keywords: ["earbud", "earbuds", "headphones", "audio"],
    options: [
      {
        supplier: "Shenzhen Sonicore",
        location: "Guangdong, CN",
        unitPrice: 4.6,
        moq: 500,
        leadDays: 20,
        sampleDays: 5,
        rating: 4.6,
      },
      {
        supplier: "Dongguan Bluetone",
        location: "Guangdong, CN",
        unitPrice: 4.95,
        moq: 300,
        leadDays: 18,
        sampleDays: 4,
        rating: 4.3,
      },
    ],
  },
  {
    keywords: ["tray", "trays", "container", "containers", "box", "boxes", "packaging"],
    options: [
      {
        supplier: "Qingdao Paperline",
        location: "Shandong, CN",
        unitPrice: 0.046,
        moq: 50000,
        leadDays: 30,
        sampleDays: 7,
        rating: 4.6,
      },
      {
        supplier: "Monterrey Empaques",
        location: "Nuevo León, MX",
        unitPrice: 0.052,
        moq: 25000,
        leadDays: 14,
        sampleDays: 4,
        rating: 4.4,
      },
    ],
  },
];

export const DEFAULT_PROFILE: Profile = {
  name: "",
  company: "",
  role: "wholesaler",
  categories: [],
  onboarded: false,
};

const CONNECTIONS: Connection[] = [
  {
    id: "zoom",
    status: "connected",
    detail: "Zoom bridge for Accio: 14 read-only tools, tested Dec 6, 2026",
  },
  {
    id: "accio",
    status: "demo",
    detail: "Sourcing runs on the sample catalog until the Accio adapter is pointed at your agent",
  },
  {
    id: "livekit",
    status: "demo",
    detail:
      "Shows play a simulated stage, and Go Live runs in demo mode, until LiveKit Cloud keys are added",
  },
  {
    id: "medusa",
    status: "demo",
    detail: "Quotes and orders are stored in the app until Mercur on Medusa Cloud is connected",
  },
  { id: "stripe", status: "not_connected", detail: "Payouts need Stripe Connect through Mercur" },
];

export function seedData(orgId: string, now = Date.now()): Data {
  const seller = orgId === "org_brightline" ? "Coastline Packaging Co." : "Harbor Lane Wholesale";
  const shows: Show[] = [
    {
      id: "show_live",
      title: "Food service restock: gloves, trays and cups",
      host: seller,
      category: "Food service",
      status: "live",
      startsAt: minutesAgo(now, 18),
      viewers: 212,
      lotIds: ["lot_gloves", "lot_trays", "lot_cups"],
      currentLotId: "lot_gloves",
      aiDisclosed: true,
    },
    {
      id: "show_drink",
      title: "Drinkware closeout, factory direct",
      host: "Northgate Supply",
      category: "Home goods",
      status: "live",
      startsAt: minutesAgo(now, 6),
      viewers: 87,
      lotIds: ["lot_bottles"],
      currentLotId: "lot_bottles",
      aiDisclosed: true,
    },
    {
      id: "show_apparel",
      title: "Blank apparel for creators",
      host: "Stitch & Stack",
      category: "Apparel",
      status: "scheduled",
      startsAt: minutesFromNow(now, 60 * 20),
      viewers: 0,
      lotIds: ["lot_hoodies"],
      aiDisclosed: false,
    },
    {
      id: "show_audio",
      title: "Audio accessories, retail boxed",
      host: seller,
      category: "Electronics",
      status: "scheduled",
      startsAt: minutesFromNow(now, 60 * 44),
      viewers: 0,
      lotIds: ["lot_earbuds"],
      aiDisclosed: false,
    },
  ];
  return {
    shows,
    lots: LOTS.map((l) => ({ ...l })),
    chat: [
      {
        id: "m1",
        showId: "show_live",
        author: "System",
        text: "An AI sourcing assistant is listening in this show to find supplier prices. It never sends a quote without the seller's approval.",
        kind: "system",
        at: minutesAgo(now, 17),
      },
      {
        id: "m2",
        showId: "show_live",
        author: "deli_supply_co",
        text: "What's the case price on the nitrile gloves at 1,000 boxes?",
        kind: "chat",
        at: minutesAgo(now, 9),
      },
      {
        id: "m3",
        showId: "show_live",
        author: "midtown_eats",
        text: "Offer: 600 boxes at $3.60",
        kind: "offer",
        at: minutesAgo(now, 4),
      },
      {
        id: "m4",
        showId: "show_drink",
        author: "System",
        text: "An AI sourcing assistant is listening in this show.",
        kind: "system",
        at: minutesAgo(now, 6),
      },
    ],
    offers: [
      {
        id: "off_1",
        showId: "show_live",
        lotId: "lot_gloves",
        buyer: "midtown_eats",
        qty: 600,
        unitPrice: 3.6,
        status: "open",
        at: minutesAgo(now, 4),
      },
    ],
    cards: [],
    quotes: [
      {
        id: "q_100",
        number: "Q-1001",
        showId: "show_live",
        buyer: "Brightline Foodservice",
        seller,
        item: "Kraft food trays, 2 lb",
        qty: 60_000,
        tiers: [
          { minQty: 20_000, unitPrice: 0.068 },
          { minQty: 50_000, unitPrice: 0.064 },
          { minQty: 100_000, unitPrice: 0.06 },
        ],
        moq: 20_000,
        terms: "Net 30",
        validDays: 14,
        sample: "shipped",
        status: "sent",
        createdAt: minutesAgo(now, 60 * 26),
      },
      {
        id: "q_101",
        number: "Q-1002",
        buyer: "Pier 9 Market",
        seller,
        item: "16 oz compostable cups",
        qty: 40_000,
        tiers: [
          { minQty: 10_000, unitPrice: 0.105 },
          { minQty: 40_000, unitPrice: 0.098 },
        ],
        moq: 10_000,
        terms: "50% deposit, balance on delivery",
        validDays: 10,
        sample: "none",
        status: "accepted",
        createdAt: minutesAgo(now, 60 * 70),
      },
    ],
    connections: CONNECTIONS.map((c) => ({ ...c })),
    destinations: [
      {
        id: "dest_youtube",
        platform: "youtube",
        label: "YouTube",
        url: "rtmp://a.rtmp.youtube.com/live2",
        keyHint: "••••demo",
      },
    ],
  };
}

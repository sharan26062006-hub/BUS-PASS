import bcrypt from 'bcryptjs';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  announcements,
  busRoutes,
  buses,
  officialBusRoutes,
  rewards,
  users,
} from '../../db/schema.ts';
import { OFFICIAL_BUS_ROUTES } from '../../data/officialBusRoutes.ts';

let seedPromise: Promise<void> | null = null;

const ROUTE_SEED = [
  {
    routeCode: 'TN-21G',
    routeName: 'Tambaram — Broadway Express',
    source: 'Tambaram Sanatorium',
    destination: 'Broadway Terminus',
    distanceKm: 28,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Tambaram Sanatorium', lat: 12.9317, lng: 80.1277, order: 1 },
      { name: 'Chromepet', lat: 12.9516, lng: 80.1462, order: 2 },
      { name: 'Guindy Kathipara', lat: 13.0067, lng: 80.2039, order: 3 },
      { name: 'Anna University', lat: 13.0115, lng: 80.2363, order: 4 },
      { name: 'Adyar', lat: 13.0012, lng: 80.2565, order: 5 },
      { name: 'Mylapore', lat: 13.0368, lng: 80.2676, order: 6 },
      { name: 'Broadway Terminus', lat: 13.0894, lng: 80.2837, order: 7 },
    ]),
  },
  {
    routeCode: 'TN-102X',
    routeName: 'Kelambakkam — Broadway Coastal',
    source: 'Kelambakkam',
    destination: 'Broadway Terminus',
    distanceKm: 36,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Kelambakkam', lat: 12.7897, lng: 80.2211, order: 1 },
      { name: 'Sholinganallur', lat: 12.901, lng: 80.2279, order: 2 },
      { name: 'Tidel Park Taramani', lat: 12.9896, lng: 80.2485, order: 3 },
      { name: 'Santhome', lat: 13.0338, lng: 80.2775, order: 4 },
      { name: 'Broadway Terminus', lat: 13.0894, lng: 80.2837, order: 5 },
    ]),
  },
  {
    routeCode: 'TN-M70',
    routeName: 'Koyambedu CMBT — Thiruvanmiyur Ring',
    source: 'Koyambedu CMBT',
    destination: 'Thiruvanmiyur',
    distanceKm: 21,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Koyambedu CMBT', lat: 13.0694, lng: 80.1948, order: 1 },
      { name: 'Vadapalani', lat: 13.0508, lng: 80.2121, order: 2 },
      { name: 'Guindy', lat: 13.0067, lng: 80.2206, order: 3 },
      { name: 'Velachery', lat: 12.9815, lng: 80.218, order: 4 },
      { name: 'Thiruvanmiyur', lat: 12.983, lng: 80.2594, order: 5 },
    ]),
  },
  // All 13 Coimbatore Town Bus Route Corridors
  {
    routeCode: 'CBE-1',
    routeName: '1, 1A, 1C, 1D, 1E · Maruthamalai / Ondipudur — Vadavalli / Avarampalayam',
    source: 'Maruthamalai',
    destination: 'Ondipudur',
    distanceKm: 24,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Maruthamalai', lat: 11.0456, lng: 76.8511, order: 1 },
      { name: 'Vadavalli', lat: 11.0247, lng: 76.9016, order: 2 },
      { name: 'Avarampalayam', lat: 11.0258, lng: 76.9765, order: 3 },
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 4 },
      { name: 'Singanallur', lat: 11.0014, lng: 77.0282, order: 5 },
      { name: 'Ondipudur', lat: 11.0053, lng: 77.0615, order: 6 },
    ]),
  },
  {
    routeCode: 'CBE-2',
    routeName: '2, 2A, 2B, 2C · Perur / Telungupalayam — Polytechnic / Ondipudur / Kannapanagar',
    source: 'Perur',
    destination: 'Ondipudur',
    distanceKm: 19,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Perur', lat: 10.9766, lng: 76.9147, order: 1 },
      { name: 'Telungupalayam', lat: 10.9852, lng: 76.9355, order: 2 },
      { name: 'Kannapanagar', lat: 11.0402, lng: 76.9609, order: 3 },
      { name: 'Polytechnic', lat: 11.0283, lng: 77.0124, order: 4 },
      { name: 'Ondipudur', lat: 11.0053, lng: 77.0615, order: 5 },
    ]),
  },
  {
    routeCode: 'CBE-3',
    routeName: '3, 3A, 3C, 3D, 3E, 3G · Ganapathy / Gandhipuram / Ukkadam — Madukkarai / Thirumalayampalayam / Kovaipudur',
    source: 'Ganapathy',
    destination: 'Thirumalayampalayam',
    distanceKm: 26,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Ganapathy', lat: 11.0357, lng: 76.9788, order: 1 },
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 2 },
      { name: 'Ukkadam', lat: 10.9896, lng: 76.9628, order: 3 },
      { name: 'Kovaipudur', lat: 10.9317, lng: 76.9325, order: 4 },
      { name: 'Madukkarai', lat: 10.9032, lng: 76.9465, order: 5 },
      { name: 'Thirumalayampalayam', lat: 10.8548, lng: 76.9056, order: 6 },
    ]),
  },
  {
    routeCode: 'CBE-4',
    routeName: '4A, 4F, 4G, 4H, 4K · Ondipudur / Railway Station / Selvapuram — Thudiyalur / Podanur / Press Colony',
    source: 'Ondipudur',
    destination: 'Press Colony',
    distanceKm: 25,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Ondipudur', lat: 11.0053, lng: 77.0615, order: 1 },
      { name: 'Podanur', lat: 10.9623, lng: 76.9937, order: 2 },
      { name: 'Railway Station', lat: 10.9968, lng: 76.9669, order: 3 },
      { name: 'Selvapuram', lat: 10.9885, lng: 76.9438, order: 4 },
      { name: 'Thudiyalur', lat: 11.0801, lng: 76.9412, order: 5 },
      { name: 'Press Colony', lat: 11.1489, lng: 76.9395, order: 6 },
    ]),
  },
  {
    routeCode: 'CBE-8',
    routeName: '8, 8A, 8F · Chettipalayam / Podanur / Madukkarai — Singanallur / Chinthamanipudur / Saibaba Colony',
    source: 'Chettipalayam',
    destination: 'Saibaba Colony',
    distanceKm: 22,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Chettipalayam', lat: 10.9016, lng: 77.0319, order: 1 },
      { name: 'Madukkarai', lat: 10.9032, lng: 76.9465, order: 2 },
      { name: 'Podanur', lat: 10.9623, lng: 76.9937, order: 3 },
      { name: 'Singanallur', lat: 11.0014, lng: 77.0282, order: 4 },
      { name: 'Chinthamanipudur', lat: 11.0061, lng: 77.0785, order: 5 },
      { name: 'Saibaba Colony', lat: 11.0285, lng: 76.9482, order: 6 },
    ]),
  },
  {
    routeCode: 'CBE-11',
    routeName: '11, 11A, 11B, 11F · Railway Station / Ukkadam — Kanuvai / Anuvavi Subramani Temple / Edayarpalayam',
    source: 'Ukkadam',
    destination: 'Anuvavi Subramani Temple',
    distanceKm: 20,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Ukkadam', lat: 10.9896, lng: 76.9628, order: 1 },
      { name: 'Railway Station', lat: 10.9968, lng: 76.9669, order: 2 },
      { name: 'Edayarpalayam', lat: 11.0459, lng: 76.9159, order: 3 },
      { name: 'Kanuvai', lat: 11.0748, lng: 76.9041, order: 4 },
      { name: 'Anuvavi Subramani Temple', lat: 11.1035, lng: 76.8672, order: 5 },
    ]),
  },
  {
    routeCode: 'CBE-12',
    routeName: '12, 12A, 12B · Gandhipuram / Railway Station — Premier Mills / Arisipalayam / Kinathukadavu',
    source: 'Gandhipuram',
    destination: 'Kinathukadavu',
    distanceKm: 27,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 1 },
      { name: 'Railway Station', lat: 10.9968, lng: 76.9669, order: 2 },
      { name: 'Premier Mills', lat: 10.9094, lng: 76.9892, order: 3 },
      { name: 'Arisipalayam', lat: 10.8691, lng: 77.0015, order: 4 },
      { name: 'Kinathukadavu', lat: 10.8224, lng: 77.0188, order: 5 },
    ]),
  },
  {
    routeCode: 'CBE-32',
    routeName: '32A, 32C, 32G, 32H · Railway Station / Gandhipuram / Ukkadam — Press Colony / Vellamadai / Kasturipalayam',
    source: 'Ukkadam',
    destination: 'Vellamadai',
    distanceKm: 24,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Ukkadam', lat: 10.9896, lng: 76.9628, order: 1 },
      { name: 'Railway Station', lat: 10.9968, lng: 76.9669, order: 2 },
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 3 },
      { name: 'Press Colony', lat: 11.1489, lng: 76.9395, order: 4 },
      { name: 'Kasturipalayam', lat: 11.1585, lng: 76.9522, order: 5 },
      { name: 'Vellamadai', lat: 11.1782, lng: 76.9854, order: 6 },
    ]),
  },
  {
    routeCode: 'CBE-33',
    routeName: '33, 33A, 33E, 33F · Railway Station / Gandhipuram / Ukkadam / Singanallur — Kinathukadavu / Chettipalayam / Premier Mills',
    source: 'Gandhipuram',
    destination: 'Kinathukadavu',
    distanceKm: 28,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 1 },
      { name: 'Railway Station', lat: 10.9968, lng: 76.9669, order: 2 },
      { name: 'Ukkadam', lat: 10.9896, lng: 76.9628, order: 3 },
      { name: 'Singanallur', lat: 11.0014, lng: 77.0282, order: 4 },
      { name: 'Chettipalayam', lat: 10.9016, lng: 77.0319, order: 5 },
      { name: 'Premier Mills', lat: 10.9094, lng: 76.9892, order: 6 },
      { name: 'Kinathukadavu', lat: 10.8224, lng: 77.0188, order: 7 },
    ]),
  },
  {
    routeCode: 'CBE-38',
    routeName: '38, 38A, 38B · Ukkadam / Selvapuram — NGGO Colony / State Bank Colony',
    source: 'Selvapuram',
    destination: 'NGGO Colony',
    distanceKm: 16,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Selvapuram', lat: 10.9885, lng: 76.9438, order: 1 },
      { name: 'Ukkadam', lat: 10.9896, lng: 76.9628, order: 2 },
      { name: 'State Bank Colony', lat: 11.0061, lng: 76.9693, order: 3 },
      { name: 'NGGO Colony', lat: 11.0879, lng: 76.9462, order: 4 },
    ]),
  },
  {
    routeCode: 'CBE-48',
    routeName: '48, 48A, 48B · Gandhipuram / Ukkadam — Velanthavalam / Kommandamparai',
    source: 'Gandhipuram',
    destination: 'Velanthavalam',
    distanceKm: 23,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 1 },
      { name: 'Ukkadam', lat: 10.9896, lng: 76.9628, order: 2 },
      { name: 'Kommandamparai', lat: 10.8924, lng: 76.8672, order: 3 },
      { name: 'Velanthavalam', lat: 10.8712, lng: 76.8354, order: 4 },
    ]),
  },
  {
    routeCode: 'CBE-63',
    routeName: '63, 63A · Selvapuram / Saravanampatti / Gandhipuram — Keeranatham / Kallipalayam',
    source: 'Selvapuram',
    destination: 'Kallipalayam',
    distanceKm: 21,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Selvapuram', lat: 10.9885, lng: 76.9438, order: 1 },
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 2 },
      { name: 'Saravanampatti', lat: 11.0797, lng: 77.0012, order: 3 },
      { name: 'Keeranatham', lat: 11.1069, lng: 77.0031, order: 4 },
      { name: 'Kallipalayam', lat: 11.1195, lng: 77.0284, order: 5 },
    ]),
  },
  {
    routeCode: 'CBE-S17',
    routeName: 'S17 · Gandhipuram — Kovaipudur (via Railway Station, Town Hall, Selvapuram, Perur)',
    source: 'Gandhipuram',
    destination: 'Kovaipudur',
    distanceKm: 18,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Gandhipuram', lat: 11.0183, lng: 76.9674, order: 1 },
      { name: 'Railway Station', lat: 10.9968, lng: 76.9669, order: 2 },
      { name: 'Town Hall', lat: 10.9963, lng: 76.9614, order: 3 },
      { name: 'Selvapuram', lat: 10.9885, lng: 76.9438, order: 4 },
      { name: 'Perur', lat: 10.9766, lng: 76.9147, order: 5 },
      { name: 'Kovaipudur', lat: 10.9317, lng: 76.9325, order: 6 },
    ]),
  },
  {
    routeCode: 'TN-MDU48P',
    routeName: 'Madurai Periyar — Mattuthavani',
    source: 'Periyar Bus Stand',
    destination: 'Mattuthavani Integrated Terminal',
    distanceKm: 12,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Periyar Bus Stand', lat: 9.9143, lng: 78.1135, order: 1 },
      { name: 'Goripalayam', lat: 9.9301, lng: 78.1286, order: 2 },
      { name: 'KK Nagar', lat: 9.9355, lng: 78.1445, order: 3 },
      { name: 'Mattuthavani Integrated Terminal', lat: 9.9442, lng: 78.1618, order: 4 },
    ]),
  },
  {
    routeCode: 'TN-TRY128',
    routeName: 'Trichy Central — Srirangam Corridor',
    source: 'Trichy Central Bus Stand',
    destination: 'Srirangam Rajagopuram',
    distanceKm: 13,
    dailyPricePublic: 30,
    weeklyPricePublic: 160,
    monthlyPricePublic: 450,
    yearlyPricePublic: 950,
    dailyPriceStudent: 30,
    weeklyPriceStudent: 160,
    monthlyPriceStudent: 450,
    yearlyPriceStudent: 950,
    stopsJson: JSON.stringify([
      { name: 'Trichy Central Bus Stand', lat: 10.7995, lng: 78.6808, order: 1 },
      { name: 'Chathram Bus Stand', lat: 10.8322, lng: 78.6939, order: 2 },
      { name: 'Thiruvanaikaval', lat: 10.854, lng: 78.7042, order: 3 },
      { name: 'Srirangam Rajagopuram', lat: 10.8625, lng: 78.6931, order: 4 },
    ]),
  },
];

async function runSeed(): Promise<void> {
  try {
    // 1. Ensure initial Admin user exists
    const adminEmail = (process.env.ADMIN_EMAILS || 'admin@tndigitalpass.gov.in')
      .split(',')[0]
      .trim()
      .toLowerCase();

    const existingAdmin = await db
      .select()
      .from(users)
      .where(eq(users.role, 'ADMIN'))
      .limit(1);

    if (existingAdmin.length === 0) {
      const initialAdminPassword = process.env.ADMIN_INITIAL_PASSWORD || 'TnPassAdmin@2026';
      const passwordHash = await bcrypt.hash(initialAdminPassword, 10);
      await db
        .insert(users)
        .values({
          uid: `local_admin_${Date.now()}`,
          fullName: 'TNSTC State Administrator',
          email: adminEmail,
          phone: '9444000100',
          passwordHash,
          role: 'ADMIN',
          isVerified: true,
          rewardPoints: 0,
        })
        .onConflictDoNothing();
    }

    // 2. Idempotently seed/ensure all Tamil Nadu & Coimbatore Bus Routes
    await db.insert(busRoutes).values(ROUTE_SEED).onConflictDoNothing();

    // 2b. Idempotently seed & sync all 258 Official Coimbatore Bus Routes + verified stops
    await db
      .insert(officialBusRoutes)
      .values(
        OFFICIAL_BUS_ROUTES.map((entry) => ({
          routeOrder: entry.routeOrder,
          busNumber: entry.busNo,
          individualBusNumbers: JSON.stringify(entry.individualBusNumbers),
          fromLocation: entry.from,
          toLocation: entry.to,
          normalizedFrom: entry.normalizedFrom,
          normalizedTo: entry.normalizedTo,
          stopsJson: JSON.stringify(entry.stops),
          stopsVerified: entry.stopsVerified,
          isBidirectional: entry.isBidirectional,
          isCircular: entry.isCircular,
        }))
      )
      .onConflictDoUpdate({
        target: officialBusRoutes.routeOrder,
        set: {
          busNumber: sql`excluded.bus_number`,
          individualBusNumbers: sql`excluded.individual_bus_numbers`,
          fromLocation: sql`excluded.from_location`,
          toLocation: sql`excluded.to_location`,
          normalizedFrom: sql`excluded.normalized_from`,
          normalizedTo: sql`excluded.normalized_to`,
          stopsJson: sql`excluded.stops_json`,
          stopsVerified: sql`excluded.stops_verified`,
          isBidirectional: sql`excluded.is_bidirectional`,
          isCircular: sql`excluded.is_circular`,
        },
      });

    const allRoutes = await db.select().from(busRoutes);
    const existingBuses = await db.select().from(buses);
    const busRouteIds = new Set(existingBuses.map((b) => b.routeId));

    const missingBuses = allRoutes
      .filter((route) => !busRouteIds.has(route.id))
      .map((route, idx) => {
        const stops = JSON.parse(route.stopsJson) as Array<{
          name: string;
          lat: number;
          lng: number;
        }>;
        const midStop = stops[Math.min(1, stops.length - 1)] || stops[0];
        const prefix = route.routeCode.startsWith('CBE') ? 'TN-38-N' : 'TN-01-N';
        return {
          busNumber: `${prefix}-${4810 + route.id * 17 + idx}`,
          routeId: route.id,
          driverName: [
            'Muruganandam S.',
            'Karthikeyan R.',
            'Senthil Kumar V.',
            'Arumugam P.',
            'Baskaran M.',
            'Velmurugan K.',
          ][idx % 6],
          conductorName: [
            'Prakash T.',
            'Dinesh B.',
            'Ramesh N.',
            'Saravanan K.',
            'Ganesh A.',
            'Anand R.',
          ][idx % 6],
          currentLat: midStop.lat,
          currentLng: midStop.lng,
          speedKmh: 0,
          heading: 45,
          trackingSource: 'DEMO',
        };
      });

    if (missingBuses.length > 0) {
      await db.insert(buses).values(missingBuses).onConflictDoNothing();
    }

    // 3. Seed Bus News Announcements
    const existingNews = await db.select().from(announcements).limit(1);
    if (existingNews.length === 0) {
      await db.insert(announcements).values([
        {
          title: 'Chennai MTC 21G Electric Fleet Addition',
          category: 'Announcement',
          summary: '18 new low-floor electric buses deployed along Tambaram — Broadway corridor.',
          content:
            'Metropolitan Transport Corporation (Chennai) has inducted 18 air-conditioned and standard low-floor electric buses on Route TN-21G. Monthly and yearly digital pass holders can board without surcharge on non-AC electric services.',
          isPublished: true,
        },
        {
          title: 'Coimbatore Gandhipuram — Kovaipudur S17 & Town Corridors Active',
          category: 'Announcement',
          summary: 'All 13 Coimbatore town bus route groups enabled for TN Digital Pass.',
          content:
            'Commuters and students across Maruthamalai, Ondipudur, Perur, Gandhipuram, Ukkadam, Singanallur, Thudiyalur, Kinathukadavu, and Kovaipudur (Route S17) can now apply for QR passes online.',
          isPublished: true,
        },
        {
          title: 'Academic Term Student Pass Renewal Window Open',
          category: 'Important Notice',
          summary: 'Verified college and school students can renew monthly & yearly digital passes online.',
          content:
            'Students holding valid institutional ID cards can apply for subsidized Student category passes directly through the TN Digital Pass portal. QR passes activate immediately after administrator verification and fee confirmation.',
          isPublished: true,
        },
        {
          title: 'Weekend & Public Holiday Express Schedule',
          category: 'Holiday Schedule',
          summary: 'Special frequency operated on Koyambedu CMBT and Madurai Mattuthavani routes.',
          content:
            'Additional express departures will operate every 12 minutes from Koyambedu CMBT (TN-M70) and Madurai Mattuthavani (TN-MDU48P) on Saturdays, Sundays, and state holidays.',
          isPublished: true,
        },
      ]);
    }

    // 4. Seed Reward Offers
    const existingRewards = await db.select().from(rewards).limit(1);
    if (existingRewards.length === 0) {
      await db.insert(rewards).values([
        {
          title: 'Commuter Starter Discount',
          description: 'Redeem ₹25 off your next Weekly, Monthly, or Yearly TN Digital Pass application.',
          pointsRequired: 40,
          discountAmount: 25,
          promoCode: 'TNCOMMUTE25',
          isActive: true,
        },
        {
          title: 'Green Transit Rebate',
          description: 'Save ₹50 when renewing a Monthly or Yearly digital pass on electric bus routes.',
          pointsRequired: 80,
          discountAmount: 50,
          promoCode: 'GREENTN50',
          isActive: true,
        },
        {
          title: 'Annual Pass Loyalty Credit',
          description: 'Receive ₹120 instant concession on Yearly Public or Student passes.',
          pointsRequired: 150,
          discountAmount: 120,
          promoCode: 'ANNUALTN120',
          isActive: true,
        },
        {
          title: 'Interchange Bonus Voucher',
          description: 'Save ₹35 on multi-corridor weekly or monthly pass renewals.',
          pointsRequired: 60,
          discountAmount: 35,
          promoCode: 'INTERCHANGE35',
          isActive: true,
        },
      ]);
    }
  } catch (error) {
    console.error('Database lazy seed warning:', error);
    seedPromise = null;
    throw error;
  }
}

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed();
  }
  return seedPromise;
}

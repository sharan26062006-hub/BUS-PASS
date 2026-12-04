export type RawBusRouteTuple = readonly [busNo: string, from: string, to: string];

export interface OfficialBusRouteEntry {
  routeOrder: number;
  busNo: string;
  individualBusNumbers: string[];
  from: string;
  to: string;
  normalizedFrom: string;
  normalizedTo: string;
  stops: readonly string[];
  normalizedStops: readonly string[];
  stopsVerified: boolean;
  isBidirectional: boolean;
  isCircular: boolean;
}

export type RouteMatchKind =
  | 'direct_endpoint'
  | 'verified_forward_stop'
  | 'verified_return_stop'
  | 'verified_circular';

export interface OfficialRouteMatch extends OfficialBusRouteEntry {
  matchKind: RouteMatchKind;
  matchedSegmentStops: readonly string[];
}

interface VerifiedRouteStopSpec {
  stops: readonly string[];
  isBidirectional: boolean;
  isCircular?: boolean;
}

// Complete Official Coimbatore Bus Route Database (all 258 entries preserved verbatim)
export const OFFICIAL_BUS_ROUTES_RAW: readonly RawBusRouteTuple[] = [
  ["1", "Maruthamalai", "Avarampalayam"],
  ["1A, 1C", "Ondipudur", "Vadavalli"],
  ["1D, 1E", "Ondipudur", "Maruthamalai"],
  ["2, 2A", "Perur", "Polytechnic"],
  ["2B", "Ondipudur", "Telungupalayam"],
  ["2C", "Kannapanagar", "Perur"],
  ["2D", "Sitra", "Kurinji Nagar"],
  ["3, 3A", "Ganapathy", "Madukkarai"],
  ["3B", "Madukkarai", "Saibaba Colony"],
  ["3C", "Ganapathy", "Thirumalayampalayam"],
  ["3D", "Ganapathy", "Kovaipudur"],
  ["3E", "Gandhipuram", "Thirumalayampalayam"],
  ["3F", "Madukkarai", "Saibaba Colony"],
  ["3G", "Ganapathy", "K. Kavundan Chavadi"],
  ["3H", "ACC", "Velandipalayam"],
  ["3K", "Ganapathy", "Kovaipudur"],
  ["4, 4A", "Thudiyalur", "Podanur"],
  ["4B", "Ukkadam", "Press Colony"],
  ["4C", "Srinivasa Nagar", "Saibaba Colony"],
  ["4F, 4G", "Ondipudur", "Thudiyalur"],
  ["4H", "Railway Station", "Press Colony"],
  ["4K", "Thudiyalur", "Selvapuram"],
  ["4M", "Thudiyalur", "Nanjundapuram"],
  ["5", "Sivananda Colony", "Sivananda Colony"],
  ["50", "Flower Market", "Flower Market"],
  ["6", "Gandhi Park", "Gandhi Park"],
  ["6A", "Gandhipuram", "Perianaickanpalayam"],
  ["7, 7C", "Gandhi Park", "Gandhi Park"],
  ["8", "Chettipalayam", "Singanallur"],
  ["8A", "Podanur", "Chinthamanipudur"],
  ["8F", "Madukkarai", "Saibaba Colony"],
  ["9", "Sundakamuthur", "Krishnammal College"],
  ["10", "Saibaba Colony", "Chinniampalayam"],
  ["10A", "Town Hall", "Madhapur"],
  ["10B", "Saibaba Colony", "Kalapatti"],
  ["11", "Railway Station", "Kanuvai"],
  ["11A", "Ukkadam", "Anuvavi Subramani Temple"],
  ["11B", "Railway Station", "Veerapandipudur"],
  ["11C", "Railway Station", "Somaiyanpalayam"],
  ["11F", "Railway Station", "Edayarpalayam"],
  ["12", "Gandhipuram", "Premier Mills"],
  ["12A", "Gandhipuram", "Arisipalayam"],
  ["12B", "Railway Station", "Kinathukadavu"],
  ["12C", "Eachanari", "Polytechnic"],
  ["12D", "Gandhipuram", "Nachipalayam"],
  ["12E", "Ukkadam", "Velanthavalam"],
  ["13A", "Ukkadam", "Koiathur"],
  ["13B, 13C", "Ukkadam", "Thudiyalur"],
  ["14", "Railway Station", "Nadhegoundanpudur"],
  ["14A", "Town Hall", "Semmedu"],
  ["14B", "Railway Station", "Semmedu"],
  ["15", "Sivanandha Mills", "Kuniamuthur"],
  ["15A", "Kovaipudur", "Srinivasa Nagar"],
  ["16", "Town Hall", "Airport"],
  ["16A", "Saibaba Colony", "Aerodrome"],
  ["16B", "Saibaba Colony", "PSG Arts College"],
  ["17", "Lakshmi Mills", "Velanthavalam"],
  ["18", "Gandhipuram", "Arisipalayam"],
  ["19", "Ukkadam", "Nanjundapuram"],
  ["19A", "Saibaba Colony", "Vellalore"],
  ["19B", "Ukkadam", "Sulur Aerodrome"],
  ["19D", "Gandhipuram", "Appanaickenpatti"],
  ["20", "Aerodrome", "TVS Nagar"],
  ["20A", "Chinniampalayam", "TVS Nagar"],
  ["20B", "SIHS Colony", "Saibaba Colony"],
  ["20C", "Poochiyur", "Saibaba Colony"],
  ["21", "Gandhipuram", "Kembanur"],
  ["21C", "Devarayapuram", "Thondamuthur"],
  ["22", "Sowripalayam", "Sugarcane Institute"],
  ["22A", "Sugarcane Institute", "Kovai Medical Center"],
  ["23", "Velialur", "Varadharajapuram"],
  ["23A", "Gandhipuram", "Varadharajapuram"],
  ["24", "Ukkadam", "Kalapatti"],
  ["24A", "Ukkadam", "Serayampalayam"],
  ["25", "Perur", "Saibaba Colony"],
  ["26", "Ukkadam", "Veerapandipudur"],
  ["26A", "Thondamuthur", "Edayarpalayam"],
  ["27", "Railway Station", "Press Colony"],
  ["27A", "Gandhipuram", "Idigarai"],
  ["27B", "Ukkadam", "Press Colony"],
  ["28", "Gandhipuram", "Thondamuthur"],
  ["29", "Gandhipuram", "Pattanam"],
  ["30", "Ukkadam", "Kannampalayam"],
  ["30A", "Gandhi Park", "Sulur"],
  ["30C", "Ukkadam Sulur", "Aerodrome"],
  ["30E", "Ukkadam", "Sulur"],
  ["30F", "Town Hall", "Somanur"],
  ["30G", "Ukkadam", "Somanur"],
  ["31", "Madukkarai Market", "Government Polytechnic"],
  ["31A", "Ondipudur", "Madukkarai Market"],
  ["32", "Gandhipuram", "Kovanur"],
  ["32A", "Railway Station", "Press Colony"],
  ["32B", "Ukkadam", "Periyanaickampalayam"],
  ["32C", "Railway Station", "Samy Chettipalayam"],
  ["32D", "Railway Station", "Veerapandi"],
  ["32G", "Gandhipuram", "Vellamadai"],
  ["32H", "Ukkadam", "Kasturipalayam"],
  ["33, 33A, 33C", "Railway Station", "Kinathukadavu"],
  ["33E", "Gandhipuram", "Kinathukadavu"],
  ["33D", "Railway Station", "Kallapuram"],
  ["33E", "Ukkadam", "Chettipalayam"],
  ["33F", "Singanallur", "Premier Mills"],
  ["33F", "Premier Mills", "Sitra"],
  ["34", "Ramanathapuram", "Thadagam"],
  ["35", "Avarampalayam", "Karadimadai"],
  ["36", "Gandhi Park", "Sitra"],
  ["37", "Ukkadam", "Kannampalayam"],
  ["38", "Ukkadam", "NGGO Colony"],
  ["38A", "Selvapuram", "State Bank Colony"],
  ["38B", "Ukkadam", "State Bank Colony"],
  ["38C", "Gandhipuram", "Velanthavalam"],
  ["39", "Saibaba Colony", "Chinniyampalayam"],
  ["40", "Cherayampalayam", "Saibaba Colony"],
  ["40A", "Gandhipuram", "Veeripalayam"],
  ["41", "Gandhipuram", "Somanur"],
  ["41A", "Gandhipuram", "Chellapa Goundanpudur"],
  ["41C", "Ukkadam", "Karumathampati"],
  ["42", "Town Hall", "Irugur"],
  ["42A", "Town Hall", "Neelambur"],
  ["43", "Saibaba Colony", "Neelikonampalayam"],
  ["43A", "Railway Station", "Neelampalayam"],
  ["44", "Town Hall", "Sowripalayam"],
  ["44", "Pachapalayam", "Ponnaiyarajapuram"],
  ["45", "Gandhipuram", "Telungupuram"],
  ["45", "Gandhipuram", "Vellamadai"],
  ["45A", "Railway Station", "Ganesapuram"],
  ["45C, 45E", "Gandhipuram", "Annur"],
  ["45D", "Gandhipuram", "Kempanaickenpalayam"],
  ["45F", "Gandhipuram", "Kurukkampalayam"],
  ["46", "Maruthamalai", "Ramanathapuram"],
  ["47", "Gandhipuram", "Seeralapalayam"],
  ["47A", "Gandhipuram", "Premier Mills"],
  ["48", "Gandhipuram", "Velanthavalam"],
  ["48A", "Ukkadam", "Velanthavalam"],
  ["48B", "Gandhipuram", "Kommandamparai"],
  ["49", "Saibaba Colony", "Navakarai"],
  ["50", "Gandhipuram", "Kannamanaickenur"],
  ["51", "Gandhipuram", "Kanjikonampalayam"],
  ["52", "Ukkadam", "Saibaba Colony"],
  ["53", "Srinivasa Nagar", "Madukkarai"],
  ["53", "Gandhipuram", "Srinivasa Nagar"],
  ["53A", "Gandhipuram", "Thithipalayam"],
  ["54", "Gandhipuram", "Thondamuthur"],
  ["55, 55A", "Gandhipuram", "Vellalore"],
  ["55B", "Gandhipuram", "Edayarpalayam"],
  ["56", "Gandhipuram", "Poiuvampatti"],
  ["57", "Ukkadam", "Vellamadai"],
  ["58", "Thadagam Bus Stand", "Narasipuram"],
  ["59", "Gandhipuram", "Karunya Institute"],
  ["59A", "Railway Station", "Alandurai"],
  ["59B", "Molapalayam", "Avarampalayam"],
  ["60", "Gandhipuram", "Madhampatti"],
  ["61", "Gandhi Park", "Sowripalayam"],
  ["62", "Railway Station", "Vaiyampalayam"],
  ["63", "Selvapuram", "Keeranatham"],
  ["63", "Saravanampatti", "Selvapuram"],
  ["63A", "Gandhipuram", "Kallipalayam"],
  ["54", "Ukkadam", "Ondipudur"],
  ["64", "Gandhipuram", "Thondamuthur"],
  ["65", "Gandhipuram", "Kannampalayam"],
  ["66", "Gandhipuram", "Madukkarai Market"],
  ["66A", "Gandhipuram", "Masithi Goundampudur"],
  ["67", "Gandhipuram", "Kovaipudur"],
  ["69", "Pattanam", "Velandipalayam"],
  ["69B", "Gandhipuram", "Peedampalli"],
  ["70", "Gandhipuram", "Maruthamalai"],
  ["71", "Kolimedu", "Machanaickenpalayam"],
  ["71A", "Kurichi Housing Unit", "Koil Medu"],
  ["71C", "Gandhipuram", "Sundarapuram"],
  ["72", "Railway Station", "Vellalur"],
  ["73, 73A", "Gandhipuram", "Chettipalayam"],
  ["73B", "Gandhipuram", "Kurichi Housing Unit"],
  ["74", "Gandhipuram", "Edayarpalayam"],
  ["75", "Gandhipuram", "Irugur"],
  ["76", "Ukkadam", "Chinnavedampatti"],
  ["77", "Town Hall", "Edayarpalayam"],
  ["77A", "Ukkadam", "Kannampalayam"],
  ["77B", "Ukkadam", "Edayarpalayam"],
  ["78", "Gandhipuram", "Thadagam"],
  ["78A, 78B", "Gandhipuram", "Anaikatti"],
  ["79", "Selvapuram", "Thudiyalur"],
  ["80", "Edayarpalayam", "Ondipudur"],
  ["81", "Gandhipuram", "Serayampalayam"],
  ["81", "Gandhipuram", "Ponne Goundan Pudur"],
  ["81A", "Gandhipuram", "Kaduvetti"],
  ["81A", "Gandhipuram", "Ponne Goundan Pudur"],
  ["82A", "Ukkadam", "Vagarayam Palayam"],
  ["82B", "Gandhipuram", "Semsampatti"],
  ["84", "Avarampalayam", "Malumichampatti"],
  ["84A", "Gandhipuram", "Malumichampatti"],
  ["85", "Ukkadam", "Thadagam"],
  ["86", "Gandhipuram", "Chinnavedampatti"],
  ["87", "Gandhipuram", "Koil Palayam"],
  ["88", "R Kalyanamandapam", "R Kalyanamandapam"],
  ["89, 89A", "Railway Station", "Press Colony"],
  ["90", "Ukkadam", "Government Poultry Farm"],
  ["90A", "Ukkadam", "Somanur"],
  ["91, 91A", "Kovaipudur", "Saibaba Colony"],
  ["92", "Maruthamalai", "Cheranpalayam"],
  ["93", "Lawley Road", "Kulathur"],
  ["94", "Gandhipuram", "Periyanaickampalayam"],
  ["94A", "PSG Arts College", "Kalikanaickenpalayam"],
  ["95", "Gandhipuram", "Singanallur"],
  ["96", "Gandhipuram", "Valayar"],
  ["97", "Ukkadam", "Chinna Thadagam"],
  ["98", "Ukkadam", "Pachapalayam"],
  ["98A", "Ukkadam", "Vagarayam Palayam"],
  ["99", "Gandhipuram", "Thondamuthur"],
  ["100", "Ukkadam", "Velanthavalam"],
  ["101", "Gandhipuram", "Kumittipathy"],
  ["101A", "Saibaba Colony", "Kaliapuram"],
  ["102A", "Gandhipuram", "Karamadai"],
  ["103", "Puliyakulam", "Veerapandipudur"],
  ["104A", "Ukkadam", "Pattyainpalayam"],
  ["105", "Ukkadam", "Kojangipalayam"],
  ["105C", "Gandhipuram", "Karatiampettai"],
  ["106", "Town Hall", "Kinathukadavu"],
  ["106A", "Railway Station", "Kinathukadavu"],
  ["106B", "Railway Station", "Koil Palayam"],
  ["107", "Kovaipudur", "SIHS Colony"],
  ["108", "Ukkadam", "Chinnakuili"],
  ["109", "Ondipudur", "Saibaba Colony"],
  ["110A", "Kurumbapalayam", "Saibaba Colony"],
  ["110B", "Singanallur ESI", "Kurumba Palayam"],
  ["111", "Gandhipuram", "Gandhipuram"],
  ["112", "Ukkadam", "Government ITI"],
  ["113", "Ondipudur", "Keeranatham"],
  ["S1", "Ondipudur", "Maniakarampalayam"],
  ["S2", "Uppilipalayam", "Kandakavundan Chavadi"],
  ["S3", "Chittipalayam", "Varadharajapuram"],
  ["S4", "Uppilipalayam", "Mathipalayam"],
  ["S5", "Singanallur", "Thirumalayampalayam"],
  ["S6", "ESI Hospital", "Vellakinaru"],
  ["S7", "Kovaipudur", "Ondipudur"],
  ["S8", "PSG Arts College", "Perur"],
  ["S9B", "Ondipudur", "Sankara Polytechnic"],
  ["S10", "Ondipudur", "Udaiyampalayam"],
  ["S12", "Maruthamalai", "Masakalipalayam"],
  ["S13", "ESI Hospital", "Maruthamalai"],
  ["S14", "Kovaipudur", "Avarampalayam"],
  ["S15", "Singanallur", "Maruthamalai"],
  ["S16", "Singanallur", "Telungupalayam"],
  ["S17", "Kovaipudur", "Avarampalayam"],
  ["S17", "Gandhipuram", "Perur"],
  ["S18", "Singanallur", "NGGO Colony"],
  ["S19", "PSG Arts College", "Vellalur"],
  ["S20", "Singanallur", "Chelakaraichal"],
  ["S21", "Periyanaickenpalayam", "Krishnammal College"],
  ["S22", "ESI Hospital", "Chettipalayam"],
  ["S23", "Cheranmaanagar", "Ondipudur"],
  ["S24", "Ondipudur", "Kasi Nanje Coundanpudur"],
  ["S25", "Kovaipudur", "Singanallur"],
  ["S26", "Nanjundapuram", "Maruthamalai"],
  ["S27", "Singanallur", "Sultanpettai"],
  ["S28", "ESI Hospital", "Chelakaraichal"],
  ["S29", "Thudiyalur", "Singanallur"],
  ["S30", "Kovaipudur", "Krishnammal College"],
] as const;

/**
 * Verified intermediate bus stop sequences for Coimbatore TNSTC / CCMC town buses.
 * Routes NOT included here remain marked as `stopsVerified: false` (endpoint-verified only);
 * intermediate stops are NEVER guessed or invented.
 */
const VERIFIED_ROUTE_STOPS_MAP: Record<string, VerifiedRouteStopSpec> = {
  "1::Maruthamalai::Avarampalayam": {
    stops: [
      "Maruthamalai",
      "Vadavalli",
      "Gandhi Park",
      "Poo Market",
      "Gandhipuram",
      "Ramakrishna Hospital",
      "Avarampalayam",
    ],
    isBidirectional: true,
  },
  "1A, 1C::Ondipudur::Vadavalli": {
    stops: [
      "Ondipudur",
      "Singanallur",
      "Ramanathapuram",
      "Railway Station",
      "Town Hall",
      "Gandhi Park",
      "PN Pudur",
      "Vadavalli",
    ],
    isBidirectional: true,
  },
  "1D, 1E::Ondipudur::Maruthamalai": {
    stops: [
      "Ondipudur",
      "Singanallur",
      "ESI Hospital",
      "Hope College",
      "Peelamedu",
      "Lakshmi Mills",
      "Gandhipuram",
      "Saibaba Colony",
      "GCT",
      "TNAU",
      "PN Pudur",
      "Vadavalli",
      "Kalveerampalayam",
      "Bharathiyar University",
      "Law College",
      "Maruthamalai",
    ],
    isBidirectional: true,
  },
  "3B::Madukkarai::Saibaba Colony": {
    stops: [
      "Madukkarai",
      "Kuniamuthur",
      "Ukkadam",
      "Railway Station",
      "Gandhipuram",
      "Saibaba Colony",
    ],
    isBidirectional: true,
  },
  "4F, 4G::Ondipudur::Thudiyalur": {
    stops: [
      "Ondipudur",
      "Singanallur",
      "ESI Hospital",
      "Lakshmi Mills",
      "Gandhipuram",
      "North Coimbatore",
      "Vellakinar Pirivu",
      "Thudiyalur",
    ],
    isBidirectional: true,
  },
  "4K::Thudiyalur::Selvapuram": {
    stops: [
      "Thudiyalur",
      "North Coimbatore",
      "Poo Market",
      "Town Hall",
      "Selvapuram",
    ],
    isBidirectional: true,
  },
  "5::Sivananda Colony::Sivananda Colony": {
    stops: ["Sivananda Colony"],
    isBidirectional: false,
    isCircular: true,
  },
  "50::Flower Market::Flower Market": {
    stops: ["Flower Market"],
    isBidirectional: false,
    isCircular: true,
  },
  "6::Gandhi Park::Gandhi Park": {
    stops: ["Gandhi Park"],
    isBidirectional: false,
    isCircular: true,
  },
  "7, 7C::Gandhi Park::Gandhi Park": {
    stops: ["Gandhi Park"],
    isBidirectional: false,
    isCircular: true,
  },
  "10::Saibaba Colony::Chinniampalayam": {
    stops: [
      "Saibaba Colony",
      "North Coimbatore",
      "Poo Market",
      "Town Hall",
      "Railway Station",
      "Sungam",
      "Uppilipalayam",
      "Peelamedu",
      "Sitra",
      "Chinniampalayam",
    ],
    isBidirectional: true,
  },
  "11::Railway Station::Kanuvai": {
    stops: ["Railway Station", "North Coimbatore", "Edayarpalayam", "Kanuvai"],
    isBidirectional: true,
  },
  "12::Gandhipuram::Premier Mills": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "Town Hall",
      "Ukkadam",
      "Aathupalam",
      "Sundarapuram",
      "Eachanari",
      "Premier Mills",
    ],
    isBidirectional: true,
  },
  "12A::Gandhipuram::Arisipalayam": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "Town Hall",
      "Ukkadam",
      "Aathupalam",
      "Sundarapuram",
      "Eachanari",
      "Malumichampatti",
      "Arisipalayam",
    ],
    isBidirectional: true,
  },
  "12D::Gandhipuram::Nachipalayam": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "Town Hall",
      "Ukkadam",
      "Sundarapuram",
      "Eachanari",
      "Othakalmandapam",
      "Nachipalayam",
    ],
    isBidirectional: true,
  },
  "12E::Ukkadam::Velanthavalam": {
    stops: [
      "Ukkadam",
      "Sundarapuram",
      "Eachanari",
      "Othakalmandapam",
      "Kumittipathi",
      "Velanthavalam",
    ],
    isBidirectional: true,
  },
  "16B::Saibaba Colony::PSG Arts College": {
    stops: [
      "Saibaba Colony",
      "Poo Market",
      "Town Hall",
      "Railway Station",
      "Collectorate",
      "Uppilipalayam",
      "Lakshmi Mills",
      "Peelamedu",
      "Hope College",
      "PSG Arts College",
    ],
    isBidirectional: true,
  },
  "17::Lakshmi Mills::Velanthavalam": {
    stops: [
      "Lakshmi Mills",
      "Uppilipalayam",
      "Railway Station",
      "Town Hall",
      "Ukkadam",
      "Kuniamuthur",
      "Madukkarai",
      "Velanthavalam",
    ],
    isBidirectional: true,
  },
  "18::Gandhipuram::Arisipalayam": {
    stops: [
      "Gandhipuram",
      "Town Hall",
      "Ukkadam",
      "Sundarapuram",
      "Eachanari",
      "Arisipalayam",
    ],
    isBidirectional: true,
  },
  "38A::Selvapuram::State Bank Colony": {
    stops: [
      "Selvapuram",
      "Town Hall",
      "Railway Station",
      "Gandhipuram",
      "State Bank Colony",
    ],
    isBidirectional: true,
  },
  "46::Maruthamalai::Ramanathapuram": {
    stops: [
      "Maruthamalai",
      "Vadavalli",
      "PN Pudur",
      "TNAU",
      "GCT",
      "Saibaba Colony",
      "Gandhipuram",
      "Railway Station",
      "GH",
      "Sungam",
      "Ramanathapuram",
    ],
    isBidirectional: true,
  },
  "47A::Gandhipuram::Premier Mills": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "GH",
      "Town Hall",
      "Ukkadam",
      "Aathupalam",
      "Kurichi",
      "Sundarapuram",
      "Eachanari",
      "Malumichampatti",
      "Premier Mills",
    ],
    isBidirectional: true,
  },
  "48::Gandhipuram::Velanthavalam": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "Town Hall",
      "Ukkadam",
      "Kuniamuthur",
      "Madukkarai",
      "Velanthavalam",
    ],
    isBidirectional: true,
  },
  "48A::Ukkadam::Velanthavalam": {
    stops: [
      "Ukkadam",
      "Sundarapuram",
      "Eachanari",
      "Madukkarai Market",
      "Palathurai",
      "Kumittipathi",
      "Velanthavalam",
    ],
    isBidirectional: true,
  },
  "52::Ukkadam::Saibaba Colony": {
    stops: ["Ukkadam", "Town Hall", "RS Puram", "Saibaba Colony"],
    isBidirectional: true,
  },
  "53::Gandhipuram::Srinivasa Nagar": {
    stops: ["Gandhipuram", "Town Hall", "Srinivasa Nagar"],
    isBidirectional: true,
  },
  "63::Selvapuram::Keeranatham": {
    stops: [
      "Selvapuram",
      "Gandhi Park",
      "Poo Market",
      "North Coimbatore",
      "Ganapathy",
      "Saravanampatti",
      "Keeranatham",
    ],
    isBidirectional: true,
  },
  "66::Gandhipuram::Madukkarai Market": {
    stops: [
      "Gandhipuram",
      "Town Hall",
      "Ukkadam",
      "Kuniamuthur",
      "Madukkarai Market",
    ],
    isBidirectional: true,
  },
  "67::Gandhipuram::Kovaipudur": {
    stops: [
      "Gandhipuram",
      "Town Hall",
      "Ukkadam",
      "Kuniamuthur",
      "Sugunapuram",
      "Kovaipudur",
    ],
    isBidirectional: true,
  },
  "70::Gandhipuram::Maruthamalai": {
    stops: [
      "Gandhipuram",
      "Sivananda Colony",
      "Saibaba Colony",
      "Gandhi Park",
      "GCT",
      "TNAU",
      "PN Pudur",
      "Vadavalli",
      "Kalveerampalayam",
      "Bharathiyar University",
      "Law College",
      "Maruthamalai",
    ],
    isBidirectional: true,
  },
  "88::R Kalyanamandapam::R Kalyanamandapam": {
    stops: ["R Kalyanamandapam"],
    isBidirectional: false,
    isCircular: true,
  },
  "96::Gandhipuram::Valayar": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "Town Hall",
      "Ukkadam",
      "Kuniamuthur",
      "Madukkarai",
      "Ettimadai",
      "K. Kavundan Chavadi",
      "Valayar",
    ],
    isBidirectional: true,
  },
  "100::Ukkadam::Velanthavalam": {
    stops: ["Ukkadam", "Kuniamuthur", "Madukkarai", "Velanthavalam"],
    isBidirectional: true,
  },
  "101::Gandhipuram::Kumittipathy": {
    stops: [
      "Gandhipuram",
      "Town Hall",
      "Ukkadam",
      "Sundarapuram",
      "Eachanari",
      "Othakalmandapam",
      "Kumittipathy",
    ],
    isBidirectional: true,
  },
  "111::Gandhipuram::Gandhipuram": {
    stops: [
      "Gandhipuram",
      "Ganapathy",
      "Saravanampatti",
      "Vellakinar",
      "Thudiyalur",
      "Gandhipuram",
    ],
    isBidirectional: false,
    isCircular: true,
  },
  "S17::Kovaipudur::Avarampalayam": {
    stops: [
      "Kovaipudur",
      "Sundakamuthur",
      "Perur",
      "Selvapuram",
      "Town Hall",
      "GH",
      "Railway Station",
      "Gandhipuram",
      "Avarampalayam",
    ],
    isBidirectional: true,
  },
  "S17::Gandhipuram::Perur": {
    stops: [
      "Gandhipuram",
      "Railway Station",
      "Town Hall",
      "Selvapuram",
      "Perur",
    ],
    isBidirectional: true,
  },
};

export function normalizeLocationName(value: string): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function splitBusNumbers(rawBusNo: string): string[] {
  return String(rawBusNo || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function buildOfficialRouteEntry(
  routeOrder: number,
  busNo: string,
  from: string,
  to: string,
  verifiedOverride?: Partial<VerifiedRouteStopSpec> & { stopsVerified?: boolean }
): OfficialBusRouteEntry {
  const key = `${busNo}::${from}::${to}`;
  const spec = VERIFIED_ROUTE_STOPS_MAP[key];

  const stops =
    verifiedOverride?.stops && verifiedOverride.stops.length > 0
      ? verifiedOverride.stops
      : spec?.stops || [];
  const stopsVerified =
    verifiedOverride?.stopsVerified !== undefined
      ? verifiedOverride.stopsVerified
      : Boolean(spec && spec.stops.length > 0);
  const isCircular =
    verifiedOverride?.isCircular ??
    spec?.isCircular ??
    (normalizeLocationName(from) === normalizeLocationName(to) && Boolean(normalizeLocationName(from)));
  const isBidirectional =
    verifiedOverride?.isBidirectional ?? spec?.isBidirectional ?? false;

  return {
    routeOrder,
    busNo,
    individualBusNumbers: splitBusNumbers(busNo),
    from,
    to,
    normalizedFrom: normalizeLocationName(from),
    normalizedTo: normalizeLocationName(to),
    stops,
    normalizedStops: stops.map(normalizeLocationName),
    stopsVerified,
    isBidirectional,
    isCircular,
  };
}

export const OFFICIAL_BUS_ROUTES: readonly OfficialBusRouteEntry[] = OFFICIAL_BUS_ROUTES_RAW.map(
  ([busNo, from, to], idx) => buildOfficialRouteEntry(idx + 1, busNo, from, to)
);

const LOCATION_BY_NORMALIZED = new Map<string, string>();
for (const entry of OFFICIAL_BUS_ROUTES) {
  for (const loc of [entry.from, entry.to, ...entry.stops]) {
    const norm = normalizeLocationName(loc);
    if (norm && !LOCATION_BY_NORMALIZED.has(norm)) {
      LOCATION_BY_NORMALIZED.set(norm, loc);
    }
  }
}

export const OFFICIAL_LOCATIONS: readonly string[] = Array.from(
  LOCATION_BY_NORMALIZED.values()
).sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));

export function resolveCanonicalLocation(value: string): string | null {
  const norm = normalizeLocationName(value);
  if (!norm) return null;
  return LOCATION_BY_NORMALIZED.get(norm) || null;
}

export function isOfficialLocation(value: string): boolean {
  return resolveCanonicalLocation(value) !== null;
}

export function filterOfficialLocations(query: string, limit = 80): string[] {
  const normQuery = normalizeLocationName(query);
  if (!normQuery) {
    return OFFICIAL_LOCATIONS.slice(0, limit);
  }

  const startsWithMatches: string[] = [];
  const containsMatches: string[] = [];

  for (const loc of OFFICIAL_LOCATIONS) {
    const normLoc = normalizeLocationName(loc);
    if (normLoc.startsWith(normQuery)) {
      startsWithMatches.push(loc);
    } else if (normLoc.includes(normQuery)) {
      containsMatches.push(loc);
    }
  }

  return [...startsWithMatches, ...containsMatches].slice(0, limit);
}

/**
 * Finds all Coimbatore official routes serving `fromLocation` -> `toLocation`:
 * 1. If a route has verified intermediate stops (`stopsVerified === true`), checks stop indices:
 *    - Forward travel: `fromIdx < toIdx`
 *    - Bidirectional return travel (if `isBidirectional === true`): `fromIdx > toIdx`
 *    - Circular loop (if `isCircular === true` and `normFrom === normTo`): `fromIdx !== -1`
 * 2. If a route does NOT have verified intermediate stops (`stopsVerified === false`),
 *    ONLY matches exact verified endpoints (`from -> to`) without inventing intermediate stops.
 */
export function findMatchingOfficialRoutes(
  fromLocation: string,
  toLocation: string,
  routes: readonly OfficialBusRouteEntry[] = OFFICIAL_BUS_ROUTES
): OfficialRouteMatch[] {
  const normFrom = normalizeLocationName(fromLocation);
  const normTo = normalizeLocationName(toLocation);
  if (!normFrom || !normTo) return [];

  const matches: OfficialRouteMatch[] = [];

  for (const entry of routes) {
    if (normFrom === normTo) {
      if (entry.isCircular) {
        if (entry.stopsVerified && entry.normalizedStops.includes(normFrom)) {
          matches.push({
            ...entry,
            matchKind: 'verified_circular',
            matchedSegmentStops: entry.stops,
          });
        } else if (entry.normalizedFrom === normFrom && entry.normalizedTo === normTo) {
          matches.push({
            ...entry,
            matchKind: 'direct_endpoint',
            matchedSegmentStops: [entry.from, entry.to],
          });
        }
      }
      continue;
    }

    if (entry.stopsVerified && entry.normalizedStops.length >= 2) {
      // Find all occurrences of normFrom / normTo (handles circular stop arrays ending at origin)
      const fromIndices: number[] = [];
      const toIndices: number[] = [];
      entry.normalizedStops.forEach((s, idx) => {
        if (s === normFrom) fromIndices.push(idx);
        if (s === normTo) toIndices.push(idx);
      });

      if (fromIndices.length === 0 || toIndices.length === 0) {
        continue;
      }

      // Check forward order first: fromIdx < toIdx
      let matchedForward: [number, number] | null = null;
      for (const fi of fromIndices) {
        for (const ti of toIndices) {
          if (fi < ti) {
            matchedForward = [fi, ti];
            break;
          }
        }
        if (matchedForward) break;
      }

      if (matchedForward) {
        const [fi, ti] = matchedForward;
        const isExactEndpoints = fi === 0 && ti === entry.stops.length - 1;
        matches.push({
          ...entry,
          matchKind: isExactEndpoints ? 'direct_endpoint' : 'verified_forward_stop',
          matchedSegmentStops: entry.stops.slice(fi, ti + 1),
        });
        continue;
      }

      // Check verified bidirectional return leg: fromIdx > toIdx
      if (entry.isBidirectional) {
        let matchedReturn: [number, number] | null = null;
        for (const fi of fromIndices) {
          for (const ti of toIndices) {
            if (fi > ti) {
              matchedReturn = [fi, ti];
              break;
            }
          }
          if (matchedReturn) break;
        }
        if (matchedReturn) {
          const [fi, ti] = matchedReturn;
          matches.push({
            ...entry,
            matchKind: 'verified_return_stop',
            matchedSegmentStops: entry.stops.slice(ti, fi + 1).reverse(),
          });
        }
      }
    } else {
      // Intermediate stops unverified: strictly match exact official endpoint pair only
      if (entry.normalizedFrom === normFrom && entry.normalizedTo === normTo) {
        matches.push({
          ...entry,
          matchKind: 'direct_endpoint',
          matchedSegmentStops: [entry.from, entry.to],
        });
      }
    }
  }

  return matches;
}

export function extractIndividualBusNumbers(matches: readonly OfficialBusRouteEntry[]): string[] {
  const seen = new Set<string>();
  const numbers: string[] = [];
  for (const match of matches) {
    for (const num of match.individualBusNumbers) {
      if (!seen.has(num)) {
        seen.add(num);
        numbers.push(num);
      }
    }
  }
  return numbers;
}

export function formatDetectedBusNumbers(matches: readonly OfficialBusRouteEntry[]): string {
  return extractIndividualBusNumbers(matches).join(', ');
}

export interface ServingRouteReachability {
  routeOrder: number;
  busNo: string;
  individualBusNumbers: string[];
  from: string;
  to: string;
  stops: readonly string[];
  stopsVerified: boolean;
  isBidirectional: boolean;
  isCircular: boolean;
  reachableStops: string[];
  forwardReachableStops: string[];
  returnReachableStops: string[];
}

export interface RouteBasedDestinationSummary {
  fromLocation: string;
  servingBuses: string[];
  servingRoutes: ServingRouteReachability[];
  destinations: string[];
}

export function getRouteBasedDestinationsForFrom(
  fromLocation: string,
  routes: readonly OfficialBusRouteEntry[] = OFFICIAL_BUS_ROUTES
): RouteBasedDestinationSummary {
  const normFrom = normalizeLocationName(fromLocation);
  if (!normFrom) {
    return {
      fromLocation: '',
      servingBuses: [],
      servingRoutes: [],
      destinations: [],
    };
  }

  let resolvedFromDisplay = fromLocation.trim();
  const destByNorm = new Map<string, string>();
  const servingBusSet = new Set<string>();
  const servingBuses: string[] = [];
  const servingRoutes: ServingRouteReachability[] = [];

  const addGlobalDest = (loc: string) => {
    const norm = normalizeLocationName(loc);
    if (norm && !destByNorm.has(norm)) {
      destByNorm.set(norm, loc);
    }
  };

  for (const entry of routes) {
    const forwardReachableStops: string[] = [];
    const returnReachableStops: string[] = [];
    const seenForward = new Set<string>();
    const seenReturn = new Set<string>();

    const pushForward = (loc: string) => {
      const norm = normalizeLocationName(loc);
      if (norm && !seenForward.has(norm)) {
        seenForward.add(norm);
        forwardReachableStops.push(loc);
      }
    };
    const pushReturn = (loc: string) => {
      const norm = normalizeLocationName(loc);
      if (norm && !seenReturn.has(norm)) {
        seenReturn.add(norm);
        returnReachableStops.push(loc);
      }
    };

    if (entry.stopsVerified && entry.normalizedStops.length >= 2) {
      const fromIndices: number[] = [];
      entry.normalizedStops.forEach((stopNorm, idx) => {
        if (stopNorm === normFrom) fromIndices.push(idx);
      });
      if (fromIndices.length === 0) continue;

      resolvedFromDisplay = entry.stops[fromIndices[0]] || resolvedFromDisplay;

      const firstFromIdx = fromIndices[0];
      for (let ti = firstFromIdx + 1; ti < entry.stops.length; ti++) {
        if (entry.normalizedStops[ti] !== normFrom) {
          pushForward(entry.stops[ti]);
        }
      }

      if (entry.isBidirectional) {
        const lastFromIdx = fromIndices[fromIndices.length - 1];
        for (let ti = lastFromIdx - 1; ti >= 0; ti--) {
          if (entry.normalizedStops[ti] !== normFrom) {
            pushReturn(entry.stops[ti]);
          }
        }
      }

      if (entry.isCircular) {
        pushForward(entry.stops[fromIndices[0]]);
      }
    } else if (entry.stopsVerified && entry.isCircular && entry.normalizedStops.includes(normFrom)) {
      const idx = entry.normalizedStops.indexOf(normFrom);
      resolvedFromDisplay = entry.stops[idx] || resolvedFromDisplay;
      pushForward(entry.stops[idx]);
    } else if (entry.normalizedFrom === normFrom) {
      resolvedFromDisplay = entry.from;
      if (entry.isCircular || entry.normalizedTo !== normFrom) {
        pushForward(entry.to);
      }
    } else {
      continue;
    }

    const reachableStops: string[] = [];
    const seenRouteStops = new Set<string>();
    for (const loc of [...forwardReachableStops, ...returnReachableStops]) {
      const norm = normalizeLocationName(loc);
      if (norm && !seenRouteStops.has(norm)) {
        seenRouteStops.add(norm);
        reachableStops.push(loc);
        addGlobalDest(loc);
      }
    }

    if (reachableStops.length === 0) continue;

    for (const num of entry.individualBusNumbers) {
      if (!servingBusSet.has(num)) {
        servingBusSet.add(num);
        servingBuses.push(num);
      }
    }

    servingRoutes.push({
      routeOrder: entry.routeOrder,
      busNo: entry.busNo,
      individualBusNumbers: entry.individualBusNumbers,
      from: entry.from,
      to: entry.to,
      stops: entry.stops,
      stopsVerified: entry.stopsVerified,
      isBidirectional: entry.isBidirectional,
      isCircular: entry.isCircular,
      reachableStops,
      forwardReachableStops,
      returnReachableStops,
    });
  }

  return {
    fromLocation: resolvedFromDisplay,
    servingBuses,
    servingRoutes,
    destinations: Array.from(destByNorm.values()).sort((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base' })
    ),
  };
}

export function getAvailableDestinationsForFrom(
  fromLocation: string,
  routes: readonly OfficialBusRouteEntry[] = OFFICIAL_BUS_ROUTES
): string[] {
  return getRouteBasedDestinationsForFrom(fromLocation, routes).destinations;
}

export function getAvailableFromLocations(
  routes: readonly OfficialBusRouteEntry[] = OFFICIAL_BUS_ROUTES
): string[] {
  const fromByNorm = new Map<string, string>();
  const addFrom = (loc: string) => {
    const norm = normalizeLocationName(loc);
    if (norm && !fromByNorm.has(norm)) {
      fromByNorm.set(norm, loc);
    }
  };

  for (const entry of routes) {
    if (entry.stopsVerified && entry.normalizedStops.length >= 2) {
      for (let idx = 0; idx < entry.stops.length; idx++) {
        const isLastStop = idx === entry.stops.length - 1;
        if (!isLastStop || entry.isBidirectional || entry.isCircular) {
          addFrom(entry.stops[idx]);
        }
      }
    } else if (entry.stopsVerified && entry.isCircular && entry.stops.length === 1) {
      addFrom(entry.stops[0]);
    } else {
      addFrom(entry.from);
    }
  }

  return Array.from(fromByNorm.values()).sort((a, b) =>
    a.localeCompare(b, 'en', { sensitivity: 'base' })
  );
}


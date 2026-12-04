/**
 * Country clean-up and inference from free-text locations (Devpost gives only "Mumbai", "Stan HQ - Toronto", ...).
 * Only full words are matched, so "Indiana" never becomes India. Ambiguous names (Georgia, Washington, Cambridge,
 * Kingston, 2-letter state codes like CA) are left out on purpose: unknown is better than wrong.
 */

const CODES: Record<string, string> = {
  US: "United States", CA: "Canada", IN: "India", GB: "United Kingdom", UK: "United Kingdom", DE: "Germany",
  FR: "France", ES: "Spain", IT: "Italy", NL: "Netherlands", AU: "Australia", SG: "Singapore", MX: "Mexico",
  BR: "Brazil", IE: "Ireland", JP: "Japan", NG: "Nigeria", PK: "Pakistan", AE: "United Arab Emirates",
  CH: "Switzerland", SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", PL: "Poland", PT: "Portugal",
  BE: "Belgium", AT: "Austria", CZ: "Czechia", GR: "Greece", TR: "Turkey", IL: "Israel", ZA: "South Africa",
  KE: "Kenya", EG: "Egypt", MA: "Morocco", GH: "Ghana", ZW: "Zimbabwe", BD: "Bangladesh", LK: "Sri Lanka",
  NP: "Nepal", MY: "Malaysia", ID: "Indonesia", PH: "Philippines", TH: "Thailand", VN: "Vietnam",
  KR: "South Korea", CN: "China", HK: "Hong Kong", TW: "Taiwan", NZ: "New Zealand", AR: "Argentina",
  CL: "Chile", CO: "Colombia", PE: "Peru", SA: "Saudi Arabia", QA: "Qatar", RO: "Romania", HU: "Hungary",
  UA: "Ukraine", EE: "Estonia", LT: "Lithuania", LV: "Latvia", RW: "Rwanda", UG: "Uganda", TZ: "Tanzania",
};

const NAME_ALIASES: Record<string, string> = {
  usa: "United States", "u.s.": "United States", "u.s.a.": "United States", "united states of america": "United States",
  uk: "United Kingdom", "u.k.": "United Kingdom", "great britain": "United Kingdom",
  england: "United Kingdom", scotland: "United Kingdom", wales: "United Kingdom", "northern ireland": "United Kingdom",
  uae: "United Arab Emirates", holland: "Netherlands", korea: "South Korea", "czech republic": "Czechia",
  "türkiye": "Turkey", bharat: "India",
};

const INDIA_REGIONS = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Keralam", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Orissa", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu",
  "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu and Kashmir", "Ladakh",
  "Puducherry", "Pondicherry", "Chandigarh",
];

const INDIA_CITIES = [
  "Mumbai", "Bombay", "New Delhi", "Delhi NCR", "Bangalore", "Bengaluru", "Hyderabad", "Chennai", "Madras",
  "Kolkata", "Calcutta", "Pune", "Ahmedabad", "Jaipur", "Lucknow", "Kanpur", "Nagpur", "Indore", "Bhopal", "Patna",
  "Noida", "Greater Noida", "Gurgaon", "Gurugram", "Ghaziabad", "Faridabad", "Sonipat", "Coimbatore", "Kochi",
  "Cochin", "Ernakulam", "Thiruvananthapuram", "Trivandrum", "Kozhikode", "Calicut", "Thrissur", "Visakhapatnam",
  "Vizag", "Vijayawada", "Guntur", "Mysore", "Mysuru", "Mangalore", "Mangaluru", "Manipal", "Hubli", "Belgaum",
  "Belagavi", "Surat", "Vadodara", "Rajkot", "Gandhinagar", "Nashik", "Aurangabad", "Thane", "Navi Mumbai",
  "Dehradun", "Roorkee", "Ranchi", "Jamshedpur", "Bhubaneswar", "Rourkela", "Guwahati", "Silchar", "Raipur",
  "Amritsar", "Ludhiana", "Patiala", "Jalandhar", "Mohali", "Rajpura", "Varanasi", "Prayagraj", "Allahabad",
  "Agra", "Meerut", "Jodhpur", "Udaipur", "Kota", "Pilani", "Madurai", "Tiruchirappalli", "Trichy", "Vellore",
  "Warangal", "Gwalior", "Jabalpur", "Shimla", "Srinagar", "Jammu", "Kharagpur", "Durgapur", "Siliguri",
];

const WORLD_REGIONS: Record<string, string> = {
  Ontario: "Canada", Quebec: "Canada", "British Columbia": "Canada", Alberta: "Canada", "Nova Scotia": "Canada",
  Manitoba: "Canada", Saskatchewan: "Canada", Delaware: "United States",
  California: "United States", Texas: "United States", Massachusetts: "United States", Pennsylvania: "United States",
  Michigan: "United States", Illinois: "United States", Florida: "United States", "New Jersey": "United States",
  "North Carolina": "United States", Maryland: "United States", Arizona: "United States", Colorado: "United States",
  Minnesota: "United States", Indiana: "United States", Wisconsin: "United States", Ohio: "United States",
  Oregon: "United States", Utah: "United States", Tennessee: "United States", Virginia: "United States",
  Alabama: "United States", Connecticut: "United States", Missouri: "United States", Kentucky: "United States",
  Iowa: "United States", Nevada: "United States", Oklahoma: "United States", "Rhode Island": "United States",
  "New Hampshire": "United States", "Washington DC": "United States", "Washington, DC": "United States",
};

const WORLD_CITIES: Record<string, string> = {
  London: "United Kingdom", Brighton: "United Kingdom", Manchester: "United Kingdom", Edinburgh: "United Kingdom",
  Glasgow: "United Kingdom", Oxford: "United Kingdom", Bristol: "United Kingdom", Birmingham: "United Kingdom",
  Leeds: "United Kingdom", Sheffield: "United Kingdom", Nottingham: "United Kingdom", Southampton: "United Kingdom",
  Toronto: "Canada", Waterloo: "Canada", Vancouver: "Canada", Montreal: "Canada", "Montréal": "Canada",
  Ottawa: "Canada", Calgary: "Canada", Edmonton: "Canada", Halifax: "Canada", Winnipeg: "Canada",
  Burnaby: "Canada", Mississauga: "Canada", Brampton: "Canada", Markham: "Canada", Oakville: "Canada",
  // Universities that often host Devpost hackathons with only a building name as the location
  Yale: "United States", Drexel: "United States", Stanford: "United States", Harvard: "United States",
  "Columbia University": "United States", "Howard University": "United States", "Kent State": "United States",
  "Carnegie Mellon": "United States", "Georgia Tech": "United States", "Purdue": "United States",
  "University of Toronto": "Canada", "University of Waterloo": "Canada", "McGill": "Canada", "SFU": "Canada",
  "New York": "United States", NYC: "United States", "San Francisco": "United States", "Santa Clara": "United States",
  "San Jose": "United States", "Palo Alto": "United States", "Mountain View": "United States", Berkeley: "United States",
  "Los Angeles": "United States", Seattle: "United States", Boston: "United States", Philadelphia: "United States",
  Chicago: "United States", Austin: "United States", Atlanta: "United States", Pittsburgh: "United States",
  "Ann Arbor": "United States", Princeton: "United States",
  Berlin: "Germany", Munich: "Germany", Hamburg: "Germany", Paris: "France", Amsterdam: "Netherlands",
  Madrid: "Spain", Barcelona: "Spain", Lisbon: "Portugal", Dublin: "Ireland", Zurich: "Switzerland",
  Stockholm: "Sweden", Dubai: "United Arab Emirates", "Abu Dhabi": "United Arab Emirates", Lagos: "Nigeria",
  Abuja: "Nigeria", Nairobi: "Kenya", Accra: "Ghana", Harare: "Zimbabwe", Kigali: "Rwanda", Cairo: "Egypt",
  Sydney: "Australia", Melbourne: "Australia", Tokyo: "Japan", Seoul: "South Korea", "Kuala Lumpur": "Malaysia",
  Jakarta: "Indonesia", Manila: "Philippines", Bangkok: "Thailand", Dhaka: "Bangladesh", Karachi: "Pakistan",
  Lahore: "Pakistan", Islamabad: "Pakistan", Kathmandu: "Nepal", Colombo: "Sri Lanka", "Mexico City": "Mexico",
  "São Paulo": "Brazil", "Sao Paulo": "Brazil", "Buenos Aires": "Argentina",
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = (s: string) => new RegExp(`(^|[^\\p{L}])${escape(s.toLowerCase())}($|[^\\p{L}])`, "u");

const COUNTRY_NAMES = new Set(Object.values(CODES));
/**
 * Tried in order: country names, then states/provinces, then cities, so "London, Ontario" is Canada and
 * "Punjab, Pakistan" is Pakistan. Within a tier, longer phrases first ("New Delhi" before "Delhi").
 */
const tier = (entries: (readonly [string, string])[]) =>
  [...entries].sort((a, b) => b[0].length - a[0].length).map(([k, v]) => [word(k), v] as [RegExp, string]);
const MATCHERS: [RegExp, string][] = [
  ...tier([...[...COUNTRY_NAMES].map((c) => [c, c] as const), ...Object.entries(NAME_ALIASES)]),
  ...tier([...INDIA_REGIONS.map((p) => [p, "India"] as const), ...Object.entries(WORLD_REGIONS)]),
  ...tier([...INDIA_CITIES.map((p) => [p, "India"] as const), ...Object.entries(WORLD_CITIES)]),
];

/** "IN" → "India", "USA" → "United States". Unknown strings pass through unchanged. */
export function normalizeCountry(raw?: string | null): string | undefined {
  const c = raw?.trim();
  if (!c) return undefined;
  if (/^[A-Za-z]{2}$/.test(c)) return CODES[c.toUpperCase()] ?? c.toUpperCase();
  return NAME_ALIASES[c.toLowerCase()] ?? c;
}

/** Best guess from a free-text location, or undefined when nothing matches. */
export function inferCountry(location?: string | null): string | undefined {
  const text = location?.toLowerCase();
  if (!text) return undefined;
  for (const [re, country] of MATCHERS) if (re.test(text)) return country;
  return undefined;
}

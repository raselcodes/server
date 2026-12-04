// Run once: node seed.js  (adds 8 sample upcoming events so the home page is not empty)
import "dotenv/config";
import { MongoClient } from "mongodb";
const c = new MongoClient(process.env.MONGODB_URI);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const img = (id) => `https://images.unsplash.com/${id}?w=800&h=500&fit=crop`;
const rows = [
  ["Winter Clothes Distribution", "Donation", "Mirpur 10, Dhaka", 5, "photo-1593113598332-cd288d649433"],
  ["Blanket Distribution for the Needy", "Donation", "Mohammadpur, Dhaka", 9, "photo-1488521787991-ed7bbaae773c"],
  ["Riverbank Cleanup Day", "Cleanup", "Buriganga Riverside, Dhaka", 12, "photo-1559027615-cd4628902d4a"],
  ["Tree Plantation Drive", "Plantation", "Hatirjheel, Dhaka", 15, "photo-1542810634-71277d95dcbb"],
  ["Free Health Checkup Camp", "Health Camp", "Uttara Sector 7, Dhaka", 20, "photo-1469571486292-0ba58a3f068b"],
  ["Street Children Meal Day", "Food Distribution", "Kamalapur, Dhaka", 24, "photo-1593113646773-028c64a8f1b8"],
  ["Evening Class for Slum Kids", "Education", "Korail, Dhaka", 28, "photo-1488521787991-ed7bbaae773c"],
  ["Campus Plantation Week", "Plantation", "Dhanmondi, Dhaka", 33, "photo-1542810634-71277d95dcbb"],
].map(([title, eventType, location, d, i]) => ({
  title, eventType, location, eventDate: day(d), thumbnail: img(i), creatorEmail: "seed@kindred.example", creatorName: "Kindred Team",
  description: `Join us for ${title.toLowerCase()} in ${location}. Volunteers meet at 9 AM. Bring a water bottle and a friend; we provide gloves and bags.`, createdAt: new Date(),
}));
await c.connect(); await c.db().collection("events").insertMany(rows); console.log("Seeded", rows.length); await c.close();

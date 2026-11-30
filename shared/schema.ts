import { pgTable, text, serial, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Human rights violation categories
export const CATEGORIES = [
  "Immigration & ICE",
  "LGBTQIA+ Rights",
  "Women's Rights",
  "Education",
  "Gun Violence",
  "Racial Justice",
  "Foreign Policy & War",
  "Environment & Land",
  "Healthcare",
  "Voting Rights",
  "Labor Rights",
  "Freedom of Press",
  "Indigenous Rights",
  "Disability Rights",
  "Housing & Homelessness",
] as const;

// Representatives data (example California set — users personalize via ZIP lookup in Settings)
export const REPRESENTATIVES = [
  // === Federal ===
  { name: "Rep. Kevin Mullin", title: "U.S. Representative, CA-15", email: "kevin.mullin@mail.house.gov", level: "federal", role: "federal" },
  { name: "Rep. Sam Liccardo", title: "U.S. Representative, CA-16", email: "sam.liccardo@mail.house.gov", level: "federal", role: "federal" },
  { name: "Sen. Alex Padilla", title: "U.S. Senator, California", email: "", contactUrl: "https://www.padilla.senate.gov/contact/contact-alex/", level: "federal", role: "federal" },
  { name: "Sen. Adam Schiff", title: "U.S. Senator, California", email: "", contactUrl: "https://www.schiff.senate.gov/contact/", level: "federal", role: "federal" },
  // === CA State Executive ===
  { name: "Gov. Gavin Newsom", title: "Governor of California", email: "", contactUrl: "https://www.gov.ca.gov/contact/", level: "state", role: "state_executive" },
  // === CA State Legislature ===
  { name: "Sen. Josh Becker", title: "California State Senator, District 13", email: "Senator.Becker@senate.ca.gov", level: "state", role: "state_legislature" },
  { name: "Sen. Scott Wiener", title: "California State Senator, District 11", email: "senator.wiener@senate.ca.gov", level: "state", role: "state_legislature" },
  { name: "Asm. Diane Papan", title: "California Assemblymember, District 21", email: "assemblymember.papan@assembly.ca.gov", level: "state", role: "state_legislature" },
  { name: "Speaker Robert Rivas", title: "California Assembly Speaker", email: "Speaker.Rivas@assembly.ca.gov", level: "state", role: "state_legislature" },
  { name: "Pro Tem Mike McGuire", title: "California Senate President Pro Tem", email: "senator.mcguire@senate.ca.gov", level: "state", role: "state_legislature" },
  // === Education ===
  { name: "Supt. Tony Thurmond", title: "CA Superintendent of Public Instruction", email: "superintendent@cde.ca.gov", level: "state", role: "education" },
  // === County Board of Supervisors ===
  { name: "Sup. Jackie Speier", title: "San Mateo County Supervisor, District 1", email: "jspeier@smcgov.org", level: "local", role: "county" },
  { name: "Sup. Noelia Corzo", title: "San Mateo County Supervisor, District 2", email: "ncorzo@smcgov.org", level: "local", role: "county" },
  { name: "Sup. Ray Mueller", title: "San Mateo County Supervisor, District 3", email: "SMC_SupMueller@smcgov.org", level: "local", role: "county" },
  { name: "Sup. Lisa Gauthier", title: "San Mateo County Supervisor, District 4", email: "lgauthier@smcgov.org", level: "local", role: "county" },
  { name: "Sup. David Canepa", title: "San Mateo County Supervisor, District 5", email: "dcanepa@smcgov.org", level: "local", role: "county" },
  { name: "SMC Board Feedback", title: "San Mateo County Board (all supervisors)", email: "boardfeedback@smcgov.org", level: "local", role: "county" },
  // === City / Municipal ===
  { name: "Mayor Adam Loraine", title: "Mayor of San Mateo, District 5", email: "aloraine@cityofsanmateo.org", level: "local", role: "city" },
  { name: "San Mateo City Council", title: "San Mateo City Council (all members)", email: "CityCouncil@cityofsanmateo.org", level: "local", role: "city" },
] as const;

export const USER_SIGNATURE = `Sincerely,
[Your Name]
[Your Street Address]
[Your City, State ZIP]
[your.email@example.com]
[Your Phone Number]`;

// Articles table
export const articles = pgTable("articles", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  summary: text("summary").notNull(),
  source: text("source").notNull(),
  sourceUrl: text("source_url").notNull(),
  category: text("category").notNull(),
  region: text("region").notNull(),
  country: text("country"),
  lat: text("lat"),
  lng: text("lng"),
  perpetrator: text("perpetrator"),
  affectedGroup: text("affected_group"),
  connections: text("connections"),
  publishedAt: text("published_at").notNull(),
  fetchedAt: text("fetched_at").notNull(),
  isLocal: boolean("is_local").default(false),
});

export const insertArticleSchema = createInsertSchema(articles).omit({ id: true });
export type InsertArticle = z.infer<typeof insertArticleSchema>;
export type Article = typeof articles.$inferSelect;

// Email drafts table
export const emailDrafts = pgTable("email_drafts", {
  id: serial("id").primaryKey(),
  articleId: integer("article_id").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  tone: text("tone").notNull().default("urgent"),
  status: text("status").notNull().default("draft"), // draft, sent
  sentTo: text("sent_to"), // comma-separated emails
  sentAt: text("sent_at"),
  createdAt: text("created_at").notNull(),
});

export const insertEmailDraftSchema = createInsertSchema(emailDrafts).omit({ id: true });
export type InsertEmailDraft = z.infer<typeof insertEmailDraftSchema>;
export type EmailDraft = typeof emailDrafts.$inferSelect;

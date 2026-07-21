import { pgTable, serial, text, integer, boolean, timestamp, doublePrecision } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("commercial"),
  fullName: text("full_name").notNull(),
  active: boolean("active").notNull().default(true),
  darkMode: boolean("dark_mode").notNull().default(false),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const agencies = pgTable("agencies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  code: text("code").notNull().unique(),
  address: text("address"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  code: text("code").notNull().unique(),
  contactName: text("contact_name"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderNumber: text("order_number").notNull().unique(),
  orderDate: text("order_date").notNull().default(sql`to_char(now(), 'YYYY-MM-DD')`),
  priority: text("priority").notNull().default("NORMALE"),
  clientId: integer("client_id").notNull().references(() => clients.id),
  agencyId: integer("agency_id").notNull().references(() => agencies.id),
  status: text("status").notNull().default("PREVISION"),
  productionStatus: text("production_status").notNull().default("EN_INSTANCE"),
  statusReason: text("status_reason"),
  affaire: text("affaire"),
  cancelReason: text("cancel_reason"),
  cancelledBy: text("cancelled_by"),
  cancelledAt: text("cancelled_at"),
  createdBy: integer("created_by").references(() => users.id),
  createdByName: text("created_by_name"),
  lockedBy: integer("locked_by"),
  lockedByName: text("locked_by_name"),
  lockedAt: text("locked_at"),
  techCompleted: boolean("tech_completed").default(false),
  planifCompleted: boolean("planif_completed").default(false),
  updatedBy: text("updated_by"),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "string" }).notNull().defaultNow(),
});

export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  articleName: text("article_name").notNull(),
  quantity: integer("quantity").notNull().default(1),
  note: text("note"),
  clientSpec: text("client_spec"),
  productionUnit: text("production_unit"),
  plannedLoadingDate: text("planned_loading_date"),
  // Tech
  pcb: text("pcb"), pcbBy: text("pcb_by"), pcbAt: text("pcb_at"),
  colorTemperature: text("color_temperature"), colorTempBy: text("color_temp_by"), colorTempAt: text("color_temp_at"),
  lens: text("lens"), lensBy: text("lens_by"), lensAt: text("lens_at"),
  driver: text("driver"), driverBy: text("driver_by"), driverAt: text("driver_at"),
  electricalClass: text("electrical_class"), elecClassBy: text("elec_class_by"), elecClassAt: text("elec_class_at"),
  accessories: text("accessories"), accessoriesBy: text("accessories_by"), accessoriesAt: text("accessories_at"),
  otherTechSpecs: text("other_tech_specs"), otsBy: text("ots_by"), otsAt: text("ots_at"),
  // Cumuls
  producedQty: integer("produced_qty").notNull().default(0),
  deliveredQty: integer("delivered_qty").notNull().default(0),
  deliveryDate: text("delivery_date"),
  unitPrice: doublePrecision("unit_price"),
  description: text("description"),
});

export const productionBatches = pgTable("production_batches", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull().references(() => orderItems.id),
  orderId: integer("order_id").notNull().references(() => orders.id),
  quantity: integer("quantity").notNull(),
  cumulativeTotal: integer("cumulative_total").notNull(),
  producedBy: text("produced_by").notNull(),
  productionDate: text("production_date").notNull(),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const expeditionBatches = pgTable("expedition_batches", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull().references(() => orderItems.id),
  orderId: integer("order_id").notNull().references(() => orders.id),
  quantity: integer("quantity").notNull(),
  cumulativeTotal: integer("cumulative_total").notNull(),
  driverName: text("driver_name"),
  plannedLoadingDate: text("planned_loading_date"),
  deliveredBy: text("delivered_by").notNull(),
  deliveryDate: text("delivery_date").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const productionUnitLib = pgTable("production_unit_lib", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  usageCount: integer("usage_count").notNull().default(0),
});

export const articleLibrary = pgTable("article_library", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description"),
  usageCount: integer("usage_count").notNull().default(0),
});

export const techLibrary = pgTable("tech_library", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  value: text("value").notNull(),
  usageCount: integer("usage_count").notNull().default(0),
});

export const matieres = pgTable("matieres", {
  id: serial("id").primaryKey(),
  category: text("category").notNull(),
  name: text("name").notNull(),
  specs: text("specs"),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const activityLogs = pgTable("activity_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id),
  username: text("username").notNull(),
  action: text("action").notNull(),
  details: text("details"),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const modificationLogs = pgTable("modification_logs", {
  id: serial("id").primaryKey(),
  orderId: integer("order_id").notNull().references(() => orders.id),
  userId: integer("user_id").references(() => users.id),
  username: text("username").notNull(),
  field: text("field").notNull(),
  oldValue: text("old_value"),
  newValue: text("new_value"),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  orderId: integer("order_id").references(() => orders.id),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at", { mode: "string" }).notNull().defaultNow(),
});

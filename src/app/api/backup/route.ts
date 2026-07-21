import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { sql } from "drizzle-orm";
import {
  users, agencies, clients, orders, orderItems, productionBatches, expeditionBatches,
  productionUnitLib, articleLibrary, techLibrary, matieres, activityLogs, modificationLogs, notifications,
} from "@/db/schema";
import { getUserFromHeaders, logActivity } from "@/lib/auth";

export const dynamic = "force-dynamic";

const BACKUP_VERSION = 1;

// ── Export: read every table, in FK-safe order (parents first) ──
export async function GET(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user || user.role !== "superadmin") return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  try {
    const data = {
      users: await db.select().from(users),
      agencies: await db.select().from(agencies),
      clients: await db.select().from(clients),
      orders: await db.select().from(orders),
      orderItems: await db.select().from(orderItems),
      productionBatches: await db.select().from(productionBatches),
      expeditionBatches: await db.select().from(expeditionBatches),
      productionUnitLib: await db.select().from(productionUnitLib),
      articleLibrary: await db.select().from(articleLibrary),
      techLibrary: await db.select().from(techLibrary),
      matieres: await db.select().from(matieres),
      activityLogs: await db.select().from(activityLogs),
      modificationLogs: await db.select().from(modificationLogs),
      notifications: await db.select().from(notifications),
    };

    const totalRecords = Object.values(data).reduce((sum, rows) => sum + rows.length, 0);

    const backup = {
      meta: {
        app: "OrderTrack Pro",
        version: BACKUP_VERSION,
        createdAt: new Date().toISOString(),
        createdBy: user.fullName,
        totalRecords,
        tables: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])),
      },
      data,
    };

    await logActivity(user.id, user.username, "BACKUP_EXPORT", `Sauvegarde générée: ${totalRecords} enregistrements`);

    const filename = `ordertrack-backup-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}.json`;

    return new NextResponse(JSON.stringify(backup, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("Backup export error:", err);
    return NextResponse.json({ error: "Erreur lors de la génération de la sauvegarde: " + String(err) }, { status: 500 });
  }
}

// ── Restore: wipe all tables then reload from a previously exported backup ──
export async function POST(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user || user.role !== "superadmin") return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  let body: { meta?: { version?: number }; data?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Fichier de sauvegarde invalide (JSON attendu)" }, { status: 400 });
  }

  const data = body?.data;
  if (!data || typeof data !== "object") {
    return NextResponse.json({ error: "Format de sauvegarde invalide: section 'data' manquante" }, { status: 400 });
  }

  const arr = <T,>(key: string): T[] => {
    const v = (data as Record<string, unknown>)[key];
    return Array.isArray(v) ? (v as T[]) : [];
  };

  const usersRows = arr<typeof users.$inferInsert>("users");
  const agenciesRows = arr<typeof agencies.$inferInsert>("agencies");
  const clientsRows = arr<typeof clients.$inferInsert>("clients");
  const ordersRows = arr<typeof orders.$inferInsert>("orders");
  const orderItemsRows = arr<typeof orderItems.$inferInsert>("orderItems");
  const productionBatchesRows = arr<typeof productionBatches.$inferInsert>("productionBatches");
  const expeditionBatchesRows = arr<typeof expeditionBatches.$inferInsert>("expeditionBatches");
  const productionUnitLibRows = arr<typeof productionUnitLib.$inferInsert>("productionUnitLib");
  const articleLibraryRows = arr<typeof articleLibrary.$inferInsert>("articleLibrary");
  const techLibraryRows = arr<typeof techLibrary.$inferInsert>("techLibrary");
  const matieresRows = arr<typeof matieres.$inferInsert>("matieres");
  const activityLogsRows = arr<typeof activityLogs.$inferInsert>("activityLogs");
  const modificationLogsRows = arr<typeof modificationLogs.$inferInsert>("modificationLogs");
  const notificationsRows = arr<typeof notifications.$inferInsert>("notifications");

  const insertChunked = async <T extends Record<string, unknown>>(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    table: Parameters<typeof tx.insert>[0],
    rows: T[],
  ) => {
    if (rows.length === 0) return;
    const chunkSize = 200;
    for (let i = 0; i < rows.length; i += chunkSize) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await tx.insert(table).values(rows.slice(i, i + chunkSize) as any);
    }
  };

  try {
    await db.transaction(async (tx) => {
      // Delete in reverse FK-dependency order
      await tx.delete(notifications);
      await tx.delete(modificationLogs);
      await tx.delete(activityLogs);
      await tx.delete(expeditionBatches);
      await tx.delete(productionBatches);
      await tx.delete(orderItems);
      await tx.delete(orders);
      await tx.delete(matieres);
      await tx.delete(techLibrary);
      await tx.delete(articleLibrary);
      await tx.delete(productionUnitLib);
      await tx.delete(clients);
      await tx.delete(agencies);
      await tx.delete(users);

      // Insert in forward FK-dependency order (parents first)
      await insertChunked(tx, users, usersRows);
      await insertChunked(tx, agencies, agenciesRows);
      await insertChunked(tx, clients, clientsRows);
      await insertChunked(tx, orders, ordersRows);
      await insertChunked(tx, orderItems, orderItemsRows);
      await insertChunked(tx, productionBatches, productionBatchesRows);
      await insertChunked(tx, expeditionBatches, expeditionBatchesRows);
      await insertChunked(tx, productionUnitLib, productionUnitLibRows);
      await insertChunked(tx, articleLibrary, articleLibraryRows);
      await insertChunked(tx, techLibrary, techLibraryRows);
      await insertChunked(tx, matieres, matieresRows);
      await insertChunked(tx, activityLogs, activityLogsRows);
      await insertChunked(tx, modificationLogs, modificationLogsRows);
      await insertChunked(tx, notifications, notificationsRows);

      // Resync auto-increment sequences with the restored max ids
      const tableNames = [
        "users", "agencies", "clients", "orders", "order_items", "production_batches",
        "expedition_batches", "production_unit_lib", "article_library", "tech_library",
        "matieres", "activity_logs", "modification_logs", "notifications",
      ];
      for (const t of tableNames) {
        await tx.execute(
          sql.raw(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 1), true)`)
        );
      }
    });
  } catch (err) {
    console.error("Backup restore error:", err);
    return NextResponse.json({ error: "Erreur lors de la restauration: " + String(err) }, { status: 500 });
  }

  const totalRestored = usersRows.length + agenciesRows.length + clientsRows.length + ordersRows.length +
    orderItemsRows.length + productionBatchesRows.length + expeditionBatchesRows.length +
    productionUnitLibRows.length + articleLibraryRows.length + techLibraryRows.length +
    matieresRows.length + activityLogsRows.length + modificationLogsRows.length + notificationsRows.length;

  await logActivity(user.id, user.username, "BACKUP_RESTORE", `Restauration effectuée: ${totalRestored} enregistrements`);

  return NextResponse.json({ ok: true, restored: totalRestored });
}

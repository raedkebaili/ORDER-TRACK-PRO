import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { orders, orderItems, clients, agencies } from "@/db/schema";
import { eq, desc, and, inArray } from "drizzle-orm";
import { getUserFromHeaders } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const sp = new URL(request.url).searchParams;
  const status = sp.get("status");
  const agencyId = sp.get("agencyId");
  const conds = [];
  if (status) conds.push(eq(orders.status, status));
  if (agencyId) conds.push(eq(orders.agencyId, parseInt(agencyId)));
  const where = conds.length > 0 ? and(...conds) : undefined;

  const allOrders = await db.select({
    id: orders.id, orderNumber: orders.orderNumber, orderDate: orders.orderDate,
    priority: orders.priority, status: orders.status,
    clientName: clients.name, agencyName: agencies.name,
    affaire: orders.affaire, createdByName: orders.createdByName,
    cancelReason: orders.cancelReason,
  }).from(orders).leftJoin(clients, eq(orders.clientId, clients.id))
    .leftJoin(agencies, eq(orders.agencyId, agencies.id))
    .where(where).orderBy(desc(orders.createdAt));

  const oids = allOrders.map(o => o.id);
  let allItems: typeof orderItems.$inferSelect[] = [];
  if (oids.length > 0) allItems = await db.select().from(orderItems).where(inArray(orderItems.orderId, oids));

  const sl: Record<string, string> = { PREVISION: "Prévision", EN_PRODUCTION: "En production", LIVREE: "Livrée", ANNULEE: "Annulée" };

  const rows: Record<string, unknown>[] = [];
  for (const o of allOrders) {
    const items = allItems.filter(i => i.orderId === o.id);
    if (items.length === 0) {
      rows.push({
        "N° Commande": o.orderNumber, "Date": o.orderDate, "Priorité": o.priority,
        "Client": o.clientName, "Agence": o.agencyName, "Affaire": o.affaire || "",
        "État": sl[o.status] || o.status, "Créé par": o.createdByName || "",
        "Cause annulation": o.cancelReason || "",
      });
    }
    for (const it of items) {
      rows.push({
        "N° Commande": o.orderNumber, "Date": o.orderDate, "Priorité": o.priority,
        "Client": o.clientName, "Agence": o.agencyName, "Affaire": o.affaire || "",
        "État": sl[o.status] || o.status, "Créé par": o.createdByName || "",
        "Cause annulation": o.cancelReason || "",
        "Article": it.articleName, "Qté Cmd": it.quantity,
        "Besoin Client": it.clientSpec || "",
        "Unité Production": it.productionUnit || "",
        "Date Chargement": it.plannedLoadingDate || "",
        "Qté Produite": it.producedQty || 0,
        "Qté Livrée": it.deliveredQty || 0,
        "Reste à livrer": Math.max(0, it.quantity - (it.deliveredQty || 0)),
        "Date livraison": it.deliveryDate || "",
        "PCB": it.pcb || "", "PCB par": it.pcbBy || "",
        "Temp. Couleur": it.colorTemperature || "", "TC par": it.colorTempBy || "",
        "Lentille": it.lens || "", "Lentille par": it.lensBy || "",
        "Driver": it.driver || "", "Driver par": it.driverBy || "",
        "Classe Élec.": it.electricalClass || "", "CE par": it.elecClassBy || "",
        "Accessoires": it.accessories || "", "Acc par": it.accessoriesBy || "",
        "Autres Spécs": it.otherTechSpecs || "", "OTS par": it.otsBy || "",
        "Note": it.note || "",
        "Prix unitaire": it.unitPrice || "",
      });
    }
  }

  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows);
  if (rows.length > 0) {
    ws["!cols"] = Object.keys(rows[0]).map(k => ({ wch: Math.max(14, k.length + 3) }));
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Commandes");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

  return new NextResponse(buf as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="commandes_${new Date().toISOString().split("T")[0]}.xlsx"`,
    },
  });
}

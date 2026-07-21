import { NextResponse } from "next/server";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { desc, like } from "drizzle-orm";

export async function GET() {
  const year = new Date().getFullYear();
  const [row] = await db.select({ orderNumber: orders.orderNumber }).from(orders)
    .where(like(orders.orderNumber, `${year}-%`))
    .orderBy(desc(orders.id))
    .limit(1);

  let next = 1;
  if (row?.orderNumber) {
    const parts = row.orderNumber.split("-");
    next = parseInt(parts[0]) + 1;
  }
  const orderNumber = `${next}-${year}`;

  return NextResponse.json({ orderNumber });
}

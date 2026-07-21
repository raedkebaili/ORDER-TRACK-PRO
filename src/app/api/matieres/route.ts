import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { matieres, techLibrary } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { getUserFromHeaders, logActivity } from "@/lib/auth";
import { TECH_CATEGORIES } from "@/lib/tech-categories";

const VALID_KEYS: Set<string> = new Set(TECH_CATEGORIES.map(c => c.key));

export async function GET(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const cat = new URL(request.url).searchParams.get("category");
  const data = cat
    ? await db.select().from(matieres).where(eq(matieres.category, cat)).orderBy(asc(matieres.name))
    : await db.select().from(matieres).orderBy(asc(matieres.category), asc(matieres.name));
  return NextResponse.json({ matieres: data });
}

async function syncTechLibrary(category: string, name: string) {
  const ex = await db.select().from(techLibrary).where(eq(techLibrary.value, name)).limit(1);
  if (ex.length > 0) {
    await db.update(techLibrary).set({ usageCount: ex[0].usageCount + 1 }).where(eq(techLibrary.id, ex[0].id));
  } else {
    await db.insert(techLibrary).values({ category, value: name, usageCount: 1 });
  }
}

// Add a single item to a predefined category
export async function POST(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user || !["superadmin", "technique"].includes(user.role))
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  const { category, name, specs } = await request.json();
  if (!category || !name) return NextResponse.json({ error: "Catégorie et nom requis" }, { status: 400 });
  if (!VALID_KEYS.has(category)) return NextResponse.json({ error: "Catégorie invalide" }, { status: 400 });

  const trimmedName = name.trim();
  const ex = await db.select().from(matieres).where(eq(matieres.category, category)).limit(500);
  if (ex.some(m => m.name.toLowerCase() === trimmedName.toLowerCase())) {
    return NextResponse.json({ error: "Cet élément existe déjà dans cette catégorie" }, { status: 400 });
  }

  await db.insert(matieres).values({ category, name: trimmedName, specs: specs || null });
  await syncTechLibrary(category, trimmedName);
  await logActivity(user.id, user.username, "CREATE_MATIERE", `${category}: ${trimmedName}`);
  return NextResponse.json({ ok: true }, { status: 201 });
}

// Bulk import Excel for ONE specific category (selected in the UI, sent as form field)
export async function PUT(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user || !["superadmin", "technique"].includes(user.role))
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  const fd = await request.formData();
  const file = fd.get("file") as File;
  const category = fd.get("category") as string;
  if (!file) return NextResponse.json({ error: "Fichier requis" }, { status: 400 });
  if (!category || !VALID_KEYS.has(category)) return NextResponse.json({ error: "Catégorie invalide" }, { status: 400 });

  const buffer = Buffer.from(await file.arrayBuffer());
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buffer, { type: "buffer" });
  const rows = XLSX.utils.sheet_to_json<Record<string, string>>(wb.Sheets[wb.SheetNames[0]]);

  const existing = await db.select().from(matieres).where(eq(matieres.category, category));
  const existingNames = new Set(existing.map(m => m.name.toLowerCase()));

  let imported = 0;
  let skipped = 0;
  for (const row of rows) {
    const name = (row["Nom"] || row["nom"] || row["Valeur"] || row["value"] || Object.values(row)[0] || "").toString().trim();
    if (!name) continue;
    if (existingNames.has(name.toLowerCase())) { skipped++; continue; }
    const specs = row["Spécifications"] || row["specs"] || null;
    await db.insert(matieres).values({ category, name, specs });
    await syncTechLibrary(category, name);
    existingNames.add(name.toLowerCase());
    imported++;
  }

  await logActivity(user.id, user.username, "IMPORT_MATIERES", `${category}: ${imported} importés, ${skipped} doublons ignorés`);
  return NextResponse.json({ imported, skipped });
}

// Delete a single item
export async function DELETE(request: NextRequest) {
  const user = await getUserFromHeaders(request);
  if (!user || !["superadmin", "technique"].includes(user.role))
    return NextResponse.json({ error: "Accès refusé" }, { status: 403 });

  const { id } = await request.json();
  if (!id) return NextResponse.json({ error: "id requis" }, { status: 400 });

  const [m] = await db.select().from(matieres).where(eq(matieres.id, parseInt(id))).limit(1);
  await db.delete(matieres).where(eq(matieres.id, parseInt(id)));
  if (m) await logActivity(user.id, user.username, "DELETE_MATIERE", `${m.category}: ${m.name}`);
  return NextResponse.json({ ok: true });
}

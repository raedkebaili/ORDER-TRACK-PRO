"use client";
import { useEffect, useState, useCallback, useRef } from "react";
import { apiFetch } from "@/lib/api";
import type { User } from "@/lib/types";
import { TECH_CATEGORIES } from "@/lib/tech-categories";

type Matiere = { id: number; category: string; name: string; specs: string | null };

export default function MatiereView({ user: _ }: { user: User }) {
  const [selectedCat, setSelectedCat] = useState<string>(TECH_CATEGORIES[0].key);
  const [matieres, setMatieres] = useState<Matiere[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState("");
  const [newSpecs, setNewSpecs] = useState("");
  const [importMsg, setImportMsg] = useState("");
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const fetchItems = useCallback(async () => {
    const d = await apiFetch<{ matieres: Matiere[] }>(`/api/matieres?category=${encodeURIComponent(selectedCat)}`);
    setMatieres(d.matieres);
  }, [selectedCat]);

  useEffect(() => { setLoading(true); fetchItems().finally(() => setLoading(false)); }, [fetchItems]);

  const add = async () => {
    setError("");
    if (!newName.trim()) return;
    try {
      await apiFetch("/api/matieres", { method: "POST", body: JSON.stringify({ category: selectedCat, name: newName.trim(), specs: newSpecs.trim() || null }) });
      setNewName(""); setNewSpecs("");
      fetchItems();
    } catch (err: unknown) { setError(err instanceof Error ? err.message : "Erreur"); }
  };

  const del = async (id: number) => {
    if (!confirm("Supprimer cet élément ?")) return;
    await apiFetch("/api/matieres", { method: "DELETE", body: JSON.stringify({ id }) });
    fetchItems();
  };

  const importFile = async () => {
    const f = fileRef.current?.files?.[0]; if (!f) return;
    const fd = new FormData(); fd.append("file", f); fd.append("category", selectedCat);
    setImportMsg("");
    try {
      const r = await apiFetch<{ imported: number; skipped: number }>("/api/matieres", { method: "PUT", body: fd });
      setImportMsg(`✅ ${r.imported} importés${r.skipped ? `, ${r.skipped} doublons ignorés` : ""}`);
      if (fileRef.current) fileRef.current.value = "";
      fetchItems();
    } catch (err: unknown) { setImportMsg(err instanceof Error ? err.message : "Erreur"); }
  };

  const downloadModel = () => window.open(`/api/templates?type=matieres&category=${encodeURIComponent(selectedCat)}`, "_blank");

  const currentLabel = TECH_CATEGORIES.find(c => c.key === selectedCat)?.label || selectedCat;

  return <div className="space-y-4">
    <div className="flex items-center justify-between">
      <h3 className="text-lg font-semibold text-gray-800 dark:text-white">🧪 Base de Données Matières / Composants</h3>
      <button onClick={fetchItems} className="px-3 py-1.5 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-sm">🔄 Actualiser</button>
    </div>

    {/* Category selector - predefined categories matching technical fields */}
    <div className="bg-white dark:bg-gray-900 rounded-xl p-3 border border-gray-200 dark:border-gray-700">
      <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-2">Choisir la catégorie technique à alimenter :</label>
      <div className="flex gap-2 flex-wrap">
        {TECH_CATEGORIES.map(c => (
          <button key={c.key} onClick={() => setSelectedCat(c.key)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${selectedCat === c.key ? "bg-purple-600 text-white" : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200"}`}>
            {c.label}
          </button>
        ))}
      </div>
    </div>

    {/* Import Excel for selected category */}
    <div className="bg-white dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">📥 Importer une liste pour : <span className="text-purple-600">{currentLabel}</span></div>
      <div className="flex items-center gap-2 flex-wrap">
        <button onClick={downloadModel} className="px-3 py-1.5 text-xs bg-gray-200 dark:bg-gray-700 rounded-lg hover:bg-gray-300">📄 Télécharger le modèle</button>
        <input type="file" accept=".xlsx,.xls" ref={fileRef} className="text-sm text-gray-700 dark:text-gray-200" />
        <button onClick={importFile} className="px-3 py-1.5 text-xs bg-purple-600 text-white rounded-lg hover:bg-purple-700">Importer dans &quot;{currentLabel}&quot;</button>
        {importMsg && <span className="text-xs text-green-600 dark:text-green-400">{importMsg}</span>}
      </div>
    </div>

    {/* Manual add */}
    <div className="bg-white dark:bg-gray-900 rounded-xl p-4 border border-gray-200 dark:border-gray-700">
      <div className="text-sm font-semibold text-gray-700 dark:text-gray-200 mb-2">➕ Ajouter manuellement à : <span className="text-purple-600">{currentLabel}</span></div>
      {error && <div className="mb-2 p-2 rounded-lg bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 text-xs">{error}</div>}
      <div className="flex gap-2 items-end flex-wrap">
        <div className="flex-1 min-w-[160px]">
          <label className="block text-[10px] text-gray-500 mb-0.5">Nom / Valeur</label>
          <input type="text" value={newName} onChange={e => setNewName(e.target.value)} placeholder={`Ex: ${currentLabel}...`}
            className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200" />
        </div>
        <div className="flex-1 min-w-[160px]">
          <label className="block text-[10px] text-gray-500 mb-0.5">Spécifications (optionnel)</label>
          <input type="text" value={newSpecs} onChange={e => setNewSpecs(e.target.value)} placeholder="Détails techniques"
            className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200" />
        </div>
        <button onClick={add} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">+ Ajouter</button>
      </div>
    </div>

    {/* List for selected category */}
    {loading ? <div className="flex justify-center py-12"><svg className="animate-spin w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg></div> :
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="px-4 py-2 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 text-xs font-semibold text-gray-600 dark:text-gray-300">
          {currentLabel} — {matieres.length} élément{matieres.length > 1 ? "s" : ""}
        </div>
        <table className="w-full text-sm"><thead><tr className="bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
          <th className="text-left px-4 py-2 font-semibold text-gray-600 dark:text-gray-300">Nom</th>
          <th className="text-left px-4 py-2 font-semibold text-gray-600 dark:text-gray-300">Spécifications</th>
          <th className="text-right px-4 py-2 font-semibold text-gray-600 dark:text-gray-300">Actions</th>
        </tr></thead><tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {matieres.length === 0 ? <tr><td colSpan={3} className="text-center py-8 text-gray-400 text-sm">Aucun élément pour cette catégorie. Ajoutez-en un ou importez une liste.</td></tr> :
            matieres.map(m => <tr key={m.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
              <td className="px-4 py-2 font-medium text-gray-800 dark:text-white">{m.name}</td>
              <td className="px-4 py-2 text-gray-500">{m.specs || "-"}</td>
              <td className="px-4 py-2 text-right"><button onClick={() => del(m.id)} className="px-3 py-1 text-xs font-medium bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 rounded-lg hover:bg-red-100">Suppr.</button></td>
            </tr>)}
        </tbody></table>
      </div>}

    <div className="text-xs text-gray-400 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
      💡 Les éléments ajoutés ici apparaissent automatiquement en <b>suggestion</b> dans le champ correspondant ({currentLabel}) lors du remplissage des spécifications techniques d&apos;un article de commande.
    </div>
  </div>;
}

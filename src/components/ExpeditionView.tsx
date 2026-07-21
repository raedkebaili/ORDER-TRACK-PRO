"use client";
import { useEffect, useState, useCallback } from "react";
import { apiFetch } from "@/lib/api";
import type { User, ExpeditionBatch } from "@/lib/types";

type Item = { itemId: number; orderId: number; articleName: string; quantity: number; producedQty: number; deliveredQty: number; deliveryDate: string | null; orderNumber: string; clientName: string | null; agencyName: string | null; priority: string; status: string; affaire: string | null };

export default function ExpeditionView({ user }: { user: User }) {
  const [items, setItems] = useState<Item[]>([]);
  const [batches, setBatches] = useState<ExpeditionBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [batchQtys, setBatchQtys] = useState<Record<number, string>>({});
  const [batchDates, setBatchDates] = useState<Record<number, string>>({});
  const [drivers, setDrivers] = useState<Record<number, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [loadingDates, setLoadingDates] = useState<Record<number, string>>({});
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  const fetch = useCallback(async () => {
    const d = await apiFetch<{ items: Item[]; batches: ExpeditionBatch[] }>("/api/expedition");
    setItems(d.items); setBatches(d.batches || []);
  }, []);

  useEffect(() => { setLoading(true); fetch().finally(() => setLoading(false)); }, [fetch]);

  const toggle = (oid: number) => { const s = new Set(expanded); s.has(oid) ? s.delete(oid) : s.add(oid); setExpanded(s); };

  const addBatch = async (itemId: number) => {
    const qty = batchQtys[itemId];
    if (!qty || parseInt(qty) <= 0) return;
    try {
      await apiFetch("/api/expedition", { method: "POST", body: JSON.stringify({ itemId, batchQty: parseInt(qty), deliveryDate: batchDates[itemId] || new Date().toISOString().split("T")[0], plannedLoadingDate: loadingDates[itemId] || null, driverName: drivers[itemId] || null, note: notes[itemId] || null }) });
      setBatchQtys({ ...batchQtys, [itemId]: "" }); setDrivers({ ...drivers, [itemId]: "" }); setNotes({ ...notes, [itemId]: "" }); setLoadingDates({ ...loadingDates, [itemId]: "" }); fetch();
    } catch (err) { alert(err instanceof Error ? err.message : "Erreur"); }
  };

  const orders = [...new Set(items.map(i => i.orderId))].map(oid => {
    const oItems = items.filter(i => i.orderId === oid);
    const first = oItems[0];
    const totalCmd = oItems.reduce((s, i) => s + i.quantity, 0);
    const totalProd = oItems.reduce((s, i) => s + (i.producedQty || 0), 0);
    const totalDeliv = oItems.reduce((s, i) => s + (i.deliveredQty || 0), 0);
    return { orderId: oid, orderNumber: first.orderNumber, clientName: first.clientName, affaire: first.affaire, items: oItems, totalCmd, totalProd, totalDeliv };
  });

  return <div className="space-y-3">
    <div className="flex items-center justify-between">
      <h3 className="text-lg font-semibold text-gray-800 dark:text-white">🚚 Expédition</h3>
      <button onClick={fetch} className="px-3 py-1.5 bg-gray-200 dark:bg-gray-700 rounded-lg text-sm">🔄 Actualiser</button>
    </div>
    {loading ? <div className="flex justify-center py-12"><svg className="animate-spin w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg></div> :
    <div className="space-y-2">
      {orders.map(o => (<div key={o.orderId} className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50" onClick={() => toggle(o.orderId)}>
          <span className="font-bold text-gray-500">{expanded.has(o.orderId) ? "▾" : "▸"}</span>
          <span className="font-semibold text-gray-800 dark:text-white">#{o.orderNumber}</span>
          <span className="text-gray-500 text-sm">{o.clientName}</span>
          {o.affaire && <span className="text-purple-500 text-xs">Aff: {o.affaire}</span>}
          <div className="flex-1"/>
          <span className="text-xs">Cmd: <b>{o.totalCmd}</b></span>
          <span className="text-xs text-yellow-600">Prod: <b>{o.totalProd}</b></span>
          <span className="text-xs text-blue-600">Livré: <b>{o.totalDeliv}</b></span>
          <div className="w-24 bg-gray-200 dark:bg-gray-700 rounded-full h-2">
            <div className="bg-blue-500 rounded-full h-2" style={{ width: Math.min(100, o.totalCmd > 0 ? (o.totalDeliv / o.totalCmd) * 100 : 0) + "%" }} />
          </div>
        </div>
        {expanded.has(o.orderId) && <div className="border-t border-gray-100 dark:border-gray-700 px-4 py-2 space-y-2">
          {o.items.map(it => {
            const remaining = it.quantity - (it.deliveredQty || 0);
            const done = remaining <= 0;
            return <div key={it.itemId} className={`flex items-center gap-2 text-xs py-1.5 flex-wrap ${done ? "opacity-60" : ""}`}>
              <span className="w-28 truncate font-medium text-gray-700 dark:text-gray-300">{it.articleName}</span>
              <span>Cmd: <b>{it.quantity}</b></span>
              <span className="text-yellow-600">Prod: <b>{it.producedQty || 0}</b></span>
              <span className="text-blue-600">Livré: <b>{it.deliveredQty || 0}</b></span>
              <span className="text-red-500 font-bold">Reste: <b>{remaining}</b></span>
              {!done && <><input type="number" min={1} max={remaining} placeholder="Qté" value={batchQtys[it.itemId] || ""} onChange={e => setBatchQtys({ ...batchQtys, [it.itemId]: e.target.value })} className="w-14 px-1 py-1 border rounded text-sm bg-white dark:bg-gray-800" />
              <input type="date" value={batchDates[it.itemId] || new Date().toISOString().split("T")[0]} onChange={e => setBatchDates({ ...batchDates, [it.itemId]: e.target.value })} className="px-1 py-1 border rounded text-sm bg-white dark:bg-gray-800 w-28" />
              <input type="text" placeholder="Chauffeur" value={drivers[it.itemId] || ""} onChange={e => setDrivers({ ...drivers, [it.itemId]: e.target.value })} className="w-20 px-1 py-1 border rounded text-sm bg-white dark:bg-gray-800" />
              <input type="date" value={loadingDates[it.itemId] || ""} onChange={e => setLoadingDates({ ...loadingDates, [it.itemId]: e.target.value })} className="px-1 py-1 border rounded text-sm bg-white dark:bg-gray-800 w-28" title="Chargement" />
              <input type="text" placeholder="Note" value={notes[it.itemId] || ""} onChange={e => setNotes({ ...notes, [it.itemId]: e.target.value })} className="w-20 px-1 py-1 border rounded text-sm bg-white dark:bg-gray-800" />
              <button onClick={() => addBatch(it.itemId)} className="px-2 py-1 bg-blue-600 text-white rounded text-xs">+ Expédier</button></>}
              {done && <span className="text-green-600 font-bold">✅ Livré</span>}
              {/* batch history */}
              {batches.filter(b => b.itemId === it.itemId).length > 0 && <div className="w-full flex gap-1 flex-wrap mt-1">
                <span className="text-[9px] text-gray-400">Hist: </span>
                {batches.filter(b => b.itemId === it.itemId).map(b => <span key={b.id} className="text-[9px] bg-blue-50 dark:bg-blue-900/20 px-1.5 py-0.5 rounded" title={`${b.deliveryDate} par ${b.deliveredBy}`}>{b.deliveryDate}: +{b.quantity}→{b.cumulativeTotal}{b.driverName?` 🚛${b.driverName}`:""}</span>)}
              </div>}
            </div>;
          })}
        </div>}
      </div>))}
    </div>}
  </div>;
}

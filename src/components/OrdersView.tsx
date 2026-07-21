"use client";
import React, { useEffect, useState, useCallback, useRef, useMemo } from "react";
import { apiFetch, getToken } from "@/lib/api";
import type { Order, OrderItem, Agency, Client, User, ExpeditionBatch } from "@/lib/types";
import AutocompleteInput from "@/components/AutocompleteInput";
import { STATUS_LABELS, STATUS_COLORS, STATUS_BG as SBG, PRIORITY_LABELS } from "@/lib/types";

type FullOrder = Order & { totalQty?: number; totalDelivered?: number; totalProduced?: number; totalRemaining?: number };

type SortField = "date" | "alpha" | "number";
type SortDir = "asc" | "desc";

// Extract the leading numeric part of an order number like "12-2026" -> 12.
// Falls back to +Infinity so unparsable numbers sort last regardless of direction intent.
function orderNumericPart(orderNumber: string | undefined): number {
  const m = /^(\d+)/.exec(orderNumber || "");
  return m ? parseInt(m[1], 10) : Number.MAX_SAFE_INTEGER;
}

function fmtDate(d: string): string { if (!d || d.startsWith("(datetime")) return new Date().toLocaleString("fr-FR"); try { const dt = new Date(d); if (!isNaN(dt.getTime())) return dt.toLocaleString("fr-FR"); } catch {} const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(d); if (m) return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}`; return d?.substring(0,16)||""; }

export default function OrdersView({ user }: { user: User }) {
  const [orders, setOrders] = useState<FullOrder[]>([]);
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<FullOrder | null>(null);
  const [fs, setFs] = useState(""); const [fa, setFa] = useState(""); const [fp, setFp] = useState("");
  const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  const [expandedOrders, setExpandedOrders] = useState<Set<number>>(new Set());
  const [showImport, setShowImport] = useState(false); const [importType, setImportType] = useState("clients");
  const [watchLive, setWatchLive] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [importMsg, setImportMsg] = useState(""); const fileRef = useRef<HTMLInputElement>(null);
  const [showExpHistory, setShowExpHistory] = useState(false);
  const [expItemId, setExpItemId] = useState<number | null>(null);
  const [expBatches, setExpBatches] = useState<ExpeditionBatch[]>([]);
  const [showModHistory, setShowModHistory] = useState(false);
  const [modLogs, setModLogs] = useState<{id:number;username:string;field:string;oldValue:string|null;newValue:string|null;createdAt:string}[]>([]);
  const [modOrderId, setModOrderId] = useState<number|null>(null);
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  const [form, setForm] = useState({ orderNumber:"", orderDate:new Date().toISOString().split("T")[0], priority:"NORMALE" as string, clientId:"", agencyId:"", affaire:"", commercialStatus:"PREVISION" as string, productionStatus:"EN_INSTANCE" as string, cancelReason:"", statusReason:"" });
  const [formItems, setFormItems] = useState<OrderItem[]>([]);
  const [techItems, setTechItems] = useState<Record<number, Record<string,string>>>({});
  const [itemProdUnits, setItemProdUnits] = useState<Record<number, string>>({});
  const [itemLoadingDates, setItemLoadingDates] = useState<Record<number, string>>({});


  const ce=()=>["superadmin","commercial"].includes(user.role), ct=()=>["superadmin","technique"].includes(user.role), cp=()=>["superadmin","planification"].includes(user.role), cd=user.role==="superadmin";

  const fetchOrders = useCallback(async()=>{const p=new URLSearchParams();if(fs)p.set("status",fs);if(fa)p.set("agencyId",fa);if(fp)p.set("priority",fp);setOrders((await apiFetch<{orders:FullOrder[]}>(`/api/orders?${p}`)).orders)},[fs,fa,fp]);
  useEffect(()=>{setLoading(true);Promise.all([fetchOrders(),apiFetch<{agencies:Agency[]}>("/api/agencies").then(d=>setAgencies(d.agencies)).catch(()=>{}),apiFetch<{clients:Client[]}>("/api/clients").then(d=>setClients(d.clients)).catch(()=>{})]).finally(()=>setLoading(false))},[fetchOrders]);
  // Watch live auto-refresh
  useEffect(()=>{if(!watchLive)return;const iv=setInterval(fetchOrders,10000);return()=>clearInterval(iv)},[watchLive,fetchOrders]);
  // Auto-expand on search
  useEffect(()=>{if(searchTerm.length<2)return;const ids=new Set<number>();orders.forEach(o=>{if((o.orderNumber||"").toLowerCase().includes(searchTerm.toLowerCase())||(o.affaire||"").toLowerCase().includes(searchTerm.toLowerCase())||(o.clientName||"").toLowerCase().includes(searchTerm.toLowerCase())||(o.items||[]).some(i=>i.articleName.toLowerCase().includes(searchTerm.toLowerCase())))ids.add(o.id)});if(ids.size>0)setExpandedOrders(ids)},[searchTerm,orders]);

  const toggleExpand = (id:number)=>{const s=new Set(expandedOrders);s.has(id)?s.delete(id):s.add(id);setExpandedOrders(s)};

  // Sort a copy of the fetched orders client-side based on the selected field/direction.
  const sortedOrders = useMemo(() => {
    const arr = [...orders];
    const dir = sortDir === "asc" ? 1 : -1;
    arr.sort((a, b) => {
      if (sortField === "alpha") {
        return dir * (a.orderNumber || "").localeCompare(b.orderNumber || "", "fr", { numeric: true, sensitivity: "base" });
      }
      if (sortField === "number") {
        return dir * (orderNumericPart(a.orderNumber) - orderNumericPart(b.orderNumber));
      }
      // date
      const da = new Date(a.orderDate || a.createdAt || 0).getTime();
      const db = new Date(b.orderDate || b.createdAt || 0).getTime();
      return dir * (da - db);
    });
    return arr;
  }, [orders, sortField, sortDir]);

  // Empiler / Dépiler toutes les commandes en un clic.
  const allExpanded = sortedOrders.length > 0 && sortedOrders.every(o => expandedOrders.has(o.id));
  const toggleExpandAll = () => {
    if (allExpanded) setExpandedOrders(new Set());
    else setExpandedOrders(new Set(sortedOrders.map(o => o.id)));
  };

  const rf=async()=>{try{const n=await apiFetch<{orderNumber:string}>("/api/orders/next-number");setForm({orderNumber:n.orderNumber,orderDate:new Date().toISOString().split("T")[0],priority:"NORMALE",clientId:"",agencyId:"",affaire:"",commercialStatus:"PREVISION",productionStatus:"EN_INSTANCE",cancelReason:"",statusReason:""})}catch{setForm({orderNumber:"",orderDate:new Date().toISOString().split("T")[0],priority:"NORMALE",clientId:"",agencyId:"",affaire:"",commercialStatus:"PREVISION",productionStatus:"EN_INSTANCE",cancelReason:"",statusReason:""})};setFormItems([]);setTechItems({});setEditingOrder(null);setError("");setSaving(false)};

  // Electron keyboard shortcuts (dispatched from page.tsx as custom DOM events):
  // F2 = Nouvelle commande, F5 = Actualiser. No-op in a regular browser tab.
  useEffect(() => {
    const onNewOrder = () => { if (ce()) { rf(); setShowModal(true); } };
    const onRefresh = () => { fetchOrders(); };
    window.addEventListener("shortcut:new-order", onNewOrder);
    window.addEventListener("shortcut:refresh", onRefresh);
    return () => {
      window.removeEventListener("shortcut:new-order", onNewOrder);
      window.removeEventListener("shortcut:refresh", onRefresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchOrders]);
  const oe=async(o:FullOrder)=>{
    // Always fetch fresh data from API to get latest items + tech specs
    const fresh = await apiFetch<{order:FullOrder}>(`/api/orders/${o.id}`);
    const order = fresh.order;
    setEditingOrder(order);
    const prodStatus = order.productionStatus || "EN_INSTANCE";
    setForm({orderNumber:order.orderNumber,orderDate:order.orderDate,priority:order.priority,clientId:String(order.clientId),agencyId:String(order.agencyId),affaire:order.affaire||"",commercialStatus:order.status||"PREVISION",productionStatus:order.productionStatus||"EN_INSTANCE",cancelReason:order.cancelReason||"",statusReason:order.statusReason||""});
    setFormItems(order.items&&order.items.length>0?order.items.map(i=>({id:i.id,articleName:i.articleName,quantity:i.quantity,unitPrice:i.unitPrice||"",description:i.description||"",note:i.note||"",clientSpec:i.clientSpec||"",productionUnit:i.productionUnit||"",plannedLoadingDate:i.plannedLoadingDate||""})):[{articleName:"",quantity:1,unitPrice:"",description:""}]);
    const ti:Record<number,Record<string,string>>={};
    order.items?.forEach(i=>{if(i.id){ti[i.id]={pcb:i.pcb||"",colorTemperature:i.colorTemperature||"",lens:i.lens||"",driver:i.driver||"",electricalClass:i.electricalClass||"",accessories:i.accessories||"",otherTechSpecs:i.otherTechSpecs||""};}});
    setTechItems(ti);setShowModal(true);setError("")};

  const handleSave = async()=>{setError("");setSaving(true);try{
    const needAgency = form.commercialStatus !== "SUR_STOCK";
    if(!form.orderNumber||!form.clientId||(needAgency&&!form.agencyId)){setError(needAgency?"Champs requis":"N° commande et client requis");setSaving(false);return}
    const vi=formItems.filter(i=>i.articleName.trim());
    if(ce()){
      if(vi.length===0&&!editingOrder){setError("Au moins un article");setSaving(false);return}
      const pl:Record<string,unknown>={orderNumber:form.orderNumber,orderDate:form.orderDate,priority:"NORMALE",clientId:parseInt(form.clientId),agencyId:parseInt(form.agencyId),affaire:form.affaire||null,status:form.commercialStatus||"BON_COMMANDE",items:vi.map(i=>({id:i.id||undefined,articleName:i.articleName,quantity:i.quantity||1,note:i.note||null,clientSpec:i.clientSpec||null,unitPrice:i.unitPrice||null,description:i.description||null}))};
      if(form.commercialStatus==="ANNULEE"&&form.cancelReason)pl.cancelReason=form.cancelReason;
      if(editingOrder){await apiFetch(`/api/orders/${editingOrder.id}`,{method:"PUT",body:JSON.stringify(pl)})}else{await apiFetch("/api/orders",{method:"POST",body:JSON.stringify(pl)})}
      for(const item of vi){try{await apiFetch("/api/library/articles",{method:"POST",body:JSON.stringify({name:item.articleName})})}catch{}}
    }
    if(ct()&&editingOrder&&Object.keys(techItems).length>0){
      const ta=Object.entries(techItems).map(([itemId,fields])=>({itemId:parseInt(itemId),...fields}));
      await apiFetch(`/api/orders/${editingOrder.id}`,{method:"PUT",body:JSON.stringify({techItems:ta})});
    }
    if(cp()&&editingOrder){
      // Send per-item productionUnit + plannedLoadingDate
      const itemUpdates = Object.keys({...itemProdUnits,...itemLoadingDates}).map(k => ({itemId: parseInt(k), productionUnit: itemProdUnits[parseInt(k)] || undefined, plannedLoadingDate: itemLoadingDates[parseInt(k)] || undefined}));
      await apiFetch(`/api/orders/${editingOrder.id}`,{method:"PUT",body:JSON.stringify({priority:form.priority,productionStatus:form.productionStatus,statusReason:form.statusReason,cancelReason:form.cancelReason,itemUpdates})});
    }
    setShowModal(false);rf();fetchOrders()}catch(err:unknown){setError(err instanceof Error?err.message:"Erreur");setSaving(false)}};

  const hd=async(id:number)=>{if(!confirm("Supprimer?"))return;await apiFetch(`/api/orders/${id}`,{method:"DELETE"});fetchOrders()};
  const showExpeditionHistory=async(itemId:number)=>{setExpItemId(itemId);const d=await apiFetch<{batches:ExpeditionBatch[]}>(`/api/expedition/${itemId}`);setExpBatches(d.batches);setShowExpHistory(true)};
  const showModifications=async(orderId:number)=>{setModOrderId(orderId);const d=await apiFetch<{logs:typeof modLogs}>(`/api/order-modifications/${orderId}`);setModLogs(d.logs);setShowModHistory(true)};
  const ee=async()=>{const p=new URLSearchParams();if(fs)p.set("status",fs);if(fa)p.set("agencyId",fa);const token=getToken();const res=await fetch(`/api/orders/export?${p}`,{headers:token?{Authorization:`Bearer ${token}`}:{}});if(!res.ok){alert("Erreur export");return}const blob=await res.blob();const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`commandes_${new Date().toISOString().split("T")[0]}.xlsx`;a.click();URL.revokeObjectURL(url)};
  const ai=()=>setFormItems([...formItems,{articleName:"",quantity:1,unitPrice:"",description:""}]);
  const ri=(i:number)=>{if(formItems.length<=1)return;setFormItems(formItems.filter((_,x)=>x!==i))};
  const ui=(i:number,f:keyof OrderItem,v:string|number)=>{const u=[...formItems];(u[i]as Record<string,unknown>)[f]=v;setFormItems(u)};
  const uti=(itemId:number,field:string,value:string)=>{const t={...techItems};if(!t[itemId])t[itemId]={};t[itemId][field]=value;setTechItems(t)};
  const hi=async()=>{const f=fileRef.current?.files?.[0];if(!f)return;const fd=new FormData();fd.append("file",f);fd.append("type",importType);try{const r=await apiFetch<{imported:number}>("/api/import",{method:"POST",body:fd});setImportMsg(`${r.imported} importés!`);if(importType==="clients"){const d=await apiFetch<{clients:Client[]}>("/api/clients");setClients(d.clients)}if(importType==="agencies"){const d=await apiFetch<{agencies:Agency[]}>("/api/agencies");setAgencies(d.agencies)}}catch(err:unknown){setImportMsg(err instanceof Error?err.message:"Erreur")}};

  const pc=(p:string)=>p==="TRES_URGENTE"?"bg-red-600 text-white":p==="URGENTE"?"bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400":"bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300";
  const highlight=(text:string)=>{if(!searchTerm||searchTerm.length<2)return text;const idx=text.toLowerCase().indexOf(searchTerm.toLowerCase());if(idx<0)return text;return <>{text.slice(0,idx)}<mark className="bg-yellow-300 dark:bg-yellow-500 text-black px-0.5 rounded">{text.slice(idx,idx+searchTerm.length)}</mark>{text.slice(idx+searchTerm.length)}</>};

  return (<div className="space-y-3">
    <div className="flex flex-wrap gap-2 items-center">
      <select value={fs} onChange={e=>setFs(e.target.value)} className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm"><option value="">États</option><option value="SUR_STOCK">📦</option><option value="BON_COMMANDE">📋</option><option value="PREVISION">🟠</option><option value="EN_INSTANCE">🟣</option><option value="EN_PRODUCTION">🟡</option><option value="LIVREE">🟢</option><option value="ANNULEE">🔴</option></select>
      <select value={fa} onChange={e=>setFa(e.target.value)} className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm"><option value="">Agences</option>{agencies.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select>
      <select value={fp} onChange={e=>setFp(e.target.value)} className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm"><option value="">Priorités</option><option value="TRES_URGENTE">Très Urgente</option><option value="URGENTE">Urgente</option><option value="NORMALE">Normale</option></select>
      <button onClick={fetchOrders} className="px-3 py-1.5 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-lg text-sm hover:bg-gray-300">🔄 Actualiser</button>
      <label className={`px-3 py-1.5 rounded-lg text-sm cursor-pointer flex items-center gap-1 transition-colors ${watchLive?"bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 border border-green-400":"bg-gray-100 dark:bg-gray-800 text-gray-500 border border-gray-300 dark:border-gray-600"}`}>
        <input type="checkbox" checked={watchLive} onChange={e=>setWatchLive(e.target.checked)} className="sr-only" />
        <span className={`w-2 h-2 rounded-full ${watchLive?"bg-green-500 animate-pulse":""}`}></span>📡 Live
      </label>
      <input type="text" placeholder="🔍 Filtrer dans le tableau..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}
        className="px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm w-48 text-gray-700 dark:text-gray-200" />
      <div className="flex items-center gap-1 ml-1">
        <span className="text-xs text-gray-500 dark:text-gray-400">Trier par</span>
        <select value={sortField} onChange={e=>setSortField(e.target.value as SortField)}
          className="px-2 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200">
          <option value="date">Date</option>
          <option value="alpha">Alphabétique (A-Z)</option>
          <option value="number">N° Commande</option>
        </select>
        <button onClick={()=>setSortDir(d=>d==="asc"?"desc":"asc")} title={sortDir==="asc"?"Ordre croissant":"Ordre décroissant"}
          className="px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-700">
          {sortDir==="asc"?"↑ Croissant":"↓ Décroissant"}
        </button>
      </div>
      <button onClick={toggleExpandAll} className="px-3 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 rounded-lg text-sm hover:bg-indigo-100 dark:hover:bg-indigo-900/50">
        {allExpanded?"▾ Tout replier":"▸ Tout déplier"}
      </button>
      <div className="flex-1"/>
      <button onClick={()=>setShowImport(true)} className="px-3 py-1.5 bg-purple-600 text-white rounded-lg text-sm hover:bg-purple-700">📥 Import</button>
      <button onClick={ee} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-sm hover:bg-emerald-700">📤 Export</button>
      {ce()&&<button onClick={()=>{rf();setShowModal(true)}} className="px-4 py-1.5 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700">+ Nouvelle</button>}
    </div>

    {loading?<div className="flex justify-center py-12"><svg className="animate-spin w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg></div>:
    <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="bg-gray-50 dark:bg-gray-800 border-b text-left">
      <th className="px-2 py-2 w-6"></th><th className="px-2 py-2 font-semibold text-gray-600">N°</th><th className="px-2 py-2 font-semibold text-gray-600">Date</th><th className="px-2 py-2 font-semibold text-gray-600">Client</th><th className="px-2 py-2 font-semibold text-gray-600">Agence</th><th className="px-2 py-2 font-semibold text-gray-600">Affaire</th><th className="px-2 py-2 font-semibold text-gray-600">Priorité</th><th className="px-2 py-2 font-semibold text-gray-600">État Comm.</th><th className="px-2 py-2 font-semibold text-gray-600">État Prod.</th><th className="px-2 py-2 font-semibold text-gray-600">Créé par</th><th className="px-2 py-2 font-semibold text-gray-600">Modifié par</th><th className="px-2 py-2"></th>
    </tr></thead><tbody>
    {sortedOrders.length===0?<tr><td colSpan={14} className="text-center py-12 text-gray-400">Aucune commande</td></tr>:
    sortedOrders.map(o=>{
      const expanded=expandedOrders.has(o.id);
      return (<React.Fragment key={o.id}><tr className={`hover:bg-gray-50 dark:hover:bg-gray-800/30 cursor-pointer border-l-4 ${SBG[o.status]}`} onClick={()=>toggleExpand(o.id)}>
        <td className="px-2 py-1.5 text-center font-bold text-gray-500">{expanded?"▾":"▸"}</td>
        <td className="px-2 py-1.5 font-medium text-gray-800 dark:text-white">{highlight(o.orderNumber)}</td>
        <td className="px-2 py-1.5 text-gray-500 text-[10px]">{o.orderDate}</td>
        <td className="px-2 py-1.5 text-gray-600 dark:text-gray-400">{highlight(o.clientName||"")}</td>
        <td className="px-2 py-1.5 text-gray-500 text-[10px]">{o.agencyName}</td>
        <td className="px-2 py-1.5 text-[10px] text-purple-600 font-medium">{highlight(o.affaire||"-")}</td>
        <td className="px-2 py-1.5"><span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${pc(o.priority)}`}>{PRIORITY_LABELS[o.priority]}</span></td>
        <td className="px-2 py-1.5"><span className={`text-[9px] font-medium px-1 py-0.5 rounded-full ${o.status==="SUR_STOCK"?"bg-cyan-100 text-cyan-700":o.status==="BON_COMMANDE"?"bg-blue-100 text-blue-700":"bg-orange-100 text-orange-700"}`}>{o.status==="SUR_STOCK"?"📦 Stock":o.status==="BON_COMMANDE"?"📋 BC":"🔮 Prev"}</span></td>
        <td className="px-2 py-1.5" title={o.statusReason||""}>{(():React.ReactNode=>{const allProduced=o.items&&o.items.length>0&&o.items.every(i=>(i.producedQty||0)>=i.quantity);const isProd=o.productionStatus==="EN_PRODUCTION";const cls=allProduced&&isProd?"production-done px-1.5 py-0.5 rounded":isProd?"production-blink px-1.5 py-0.5 rounded bg-yellow-200 dark:bg-yellow-900/40":"";return <span className={`inline-flex items-center gap-1 text-[9px] font-semibold ${cls}`}><span className={`w-2 h-2 rounded-full ${allProduced?"bg-green-500":o.productionStatus==="EN_INSTANCE"?"bg-violet-500":o.productionStatus==="EN_PRODUCTION"?"bg-yellow-500":o.productionStatus==="LIVREE"?"bg-green-500":o.productionStatus==="ANNULEE"?"bg-red-500":"bg-gray-400"}`}/>{allProduced&&isProd?"✅ Terminée":o.productionStatus==="EN_INSTANCE"?"En instance":o.productionStatus==="EN_PRODUCTION"?"En production":o.productionStatus==="LIVREE"?"Livrée":o.productionStatus==="ANNULEE"?"Annulée":"-"}</span>})()}{o.statusReason&&<span className="text-[8px] text-gray-400 ml-1 cursor-help">💬</span>}{o.productionStatus==="ANNULEE"&&o.cancelReason&&<span className="text-[9px] text-red-500 ml-1">({o.cancelReason})</span>}</td>
        <td className="px-2 py-1.5 text-[10px] text-gray-500">{o.createdByName||"-"}</td>
        <td className="px-2 py-1.5 text-[10px] text-gray-500 flex items-center gap-1">
          {o.updatedBy||"-"}
          <button onClick={(e)=>{e.stopPropagation();showModifications(o.id)}} className="text-[11px] hover:scale-110 transition-transform" title="Historique des modifications">📝</button>
        </td>
        <td className="px-2 py-1.5 text-right" onClick={e=>e.stopPropagation()}><button onClick={()=>oe(o)} className="px-2 py-1 text-[10px] bg-blue-50 dark:bg-blue-900/30 text-blue-700 rounded hover:bg-blue-100">Détails</button>{cd&&<button onClick={()=>hd(o.id)} className="ml-1 px-2 py-1 text-[10px] bg-red-50 dark:bg-red-900/30 text-red-700 rounded hover:bg-red-100">✕</button>}</td>
      </tr>
      {expanded&&o.items&&o.items.length>0&&<tr key={`${o.id}-exp`}><td colSpan={14} className="px-2 py-2 bg-gray-50/50 dark:bg-gray-800/30">
        <table className="w-full text-[11px] border-collapse"><thead><tr className="text-left text-gray-500 border-b border-gray-200 dark:border-gray-700">
          <th className="px-1 py-1">Article</th><th className="px-1 py-1">Cmd</th><th className="px-1 py-1">Unité</th><th className="px-1 py-1">Prod</th><th className="px-1 py-1">Livré</th><th className="px-1 py-1">Stock</th><th className="px-1 py-1">Reste</th>
          <th className="px-1 py-1">Besoin</th><th className="px-1 py-1">Spécs Tech</th><th className="px-1 py-1">Note</th><th className="px-1 py-1">Expéd</th>
        </tr></thead><tbody>
        {o.items.map(it=><tr key={it.id} className={`border-b border-gray-100 dark:border-gray-700/50 ${(it.deliveredQty||0)>=it.quantity?"bg-green-50/50 dark:bg-green-900/10":""}`}>
          <td className="px-1 py-1 font-medium text-gray-800 dark:text-white text-[10px]">{highlight(it.articleName)}</td>
          <td className="px-1 py-1 font-bold text-[10px]">{it.quantity}</td>
          <td className="px-1 py-1 text-[9px] text-gray-500">{it.productionUnit||'-'}</td>
          <td className="px-1 py-1 text-[10px]"><span className={(it.producedQty||0)>=it.quantity?"text-green-600 font-bold":"text-yellow-600"}>{it.producedQty||0}</span></td>
          <td className="px-1 py-1 text-[10px]"><span className={(it.deliveredQty||0)>=it.quantity?"text-green-600 font-bold":"text-blue-600"}>{it.deliveredQty||0}</span></td>
          <td className="px-1 py-1 font-bold text-orange-600 text-[10px]">{Math.max(0,(it.producedQty||0)-(it.deliveredQty||0))}</td>
          <td className="px-1 py-1 text-[10px]"><span className={it.quantity-(it.deliveredQty||0)>0?"text-red-600 font-bold":"text-green-600"}>{(it.deliveredQty||0)>=it.quantity?"✅":it.quantity-(it.deliveredQty||0)}</span></td>
          <td className="px-1 py-1 text-[9px] max-w-[100px] truncate" title={it.clientSpec||""}>{it.clientSpec||"-"}</td>
          <td className="px-1 py-1 text-[9px]">
            {it.pcb&&<div>PCB:{it.pcb} <b className="text-purple-500">({it.pcbBy})</b></div>}
            {it.colorTemperature&&<div>Temp:{it.colorTemperature} <b className="text-purple-500">({it.colorTempBy})</b></div>}
            {it.lens&&<div>Lens:{it.lens} <b className="text-purple-500">({it.lensBy})</b></div>}
            {it.driver&&<div>Drv:{it.driver} <b className="text-purple-500">({it.driverBy})</b></div>}
            {it.electricalClass&&<div>Cls:{it.electricalClass} <b className="text-purple-500">({it.elecClassBy})</b></div>}
            {it.accessories&&<div>Acc:{it.accessories} <b className="text-purple-500">({it.accessoriesBy})</b></div>}
            {it.otherTechSpecs&&<div>Spc:{it.otherTechSpecs} <b className="text-purple-500">({it.otsBy})</b></div>}
            {!it.pcb&&!it.colorTemperature&&!it.lens&&!it.driver&&!it.electricalClass&&!it.accessories&&!it.otherTechSpecs&&<span className="text-yellow-500">⏳</span>}
          </td>
          <td className="px-1 py-1 text-[9px] text-gray-500 max-w-[80px] truncate" title={it.note||""}>{it.note||"-"}</td>
          <td className="px-1 py-1 text-[9px]">
            {it.deliveryDate&&<span className="text-gray-500">{it.deliveryDate}</span>}
            {it.deliveredQty&&it.deliveredQty>0?<span className="text-blue-600 font-medium ml-1">{it.deliveredQty||0}</span>:null}
            <button onClick={(e)=>{e.stopPropagation();showExpeditionHistory(it.id!)}} className="ml-1 text-[8px] text-blue-500 hover:underline block">📋</button>
          </td>
        </tr>)}
        <tr className="bg-gray-100 dark:bg-gray-700/50 font-bold text-[10px]"><td className="px-1 py-1">TOT</td><td className="px-1 py-1">{o.totalQty||0}</td><td className="px-1 py-1"></td><td className="px-1 py-1 text-yellow-700">{o.totalProduced||0}</td><td className="px-1 py-1 text-blue-700">{o.totalDelivered||0}</td><td className="px-1 py-1" colSpan={2}></td><td className="px-1 py-1 text-red-700">{o.totalRemaining||0}</td><td className="px-1 py-1" colSpan={3}></td></tr></tbody></table>
      </td></tr>}
      </React.Fragment>)})}
    </tbody></table></div></div>}

    {showModal&&(<div className="fixed inset-0 z-50 flex items-start justify-center pt-4 pb-4 overflow-y-auto"><div className="absolute inset-0 bg-black/50" onClick={()=>setShowModal(false)}/><div className="relative bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-6xl mx-2 max-h-[94vh] overflow-y-auto">
      <div className="sticky top-0 bg-white dark:bg-gray-900 border-b px-5 py-3 rounded-t-2xl flex justify-between z-10"><div><h3 className="text-lg font-semibold text-gray-800 dark:text-white">{editingOrder?`N°${editingOrder.orderNumber}`:"Nouvelle Commande"}</h3>{editingOrder?.createdByName&&<span className="text-xs text-gray-500">Créée par {editingOrder.createdByName}</span>}{editingOrder?.updatedBy&&<span className="text-xs text-gray-500 ml-3">Modifié par {editingOrder.updatedBy}</span>}</div><button onClick={()=>setShowModal(false)} className="p-1.5 hover:bg-gray-100 rounded-lg"><svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/></svg></button></div>
      <div className="p-5 space-y-5">{error&&<div className="p-3 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

      {(ce()||editingOrder)&&<fieldset className="border border-blue-200 dark:border-blue-800 rounded-xl p-4 bg-blue-50/30 dark:bg-blue-900/10"><legend className="text-sm font-bold text-blue-700 px-2">📋 COMMERCIAL</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
        <F l="N° Commande *" v={form.orderNumber} onChange={v=>setForm({...form,orderNumber:v})} disabled={!!editingOrder&&!ce()}/>
        <F l="Date" type="date" v={form.orderDate} onChange={v=>setForm({...form,orderDate:v})} disabled={!ce()&&!!editingOrder}/>
        {/* État initial : 3 choix pour le commercial */}
        <div><label className="block text-[11px] font-medium text-gray-600 mb-1">État initial</label>
          <button type="button" onClick={()=>setForm({...form,commercialStatus:form.commercialStatus==="BON_COMMANDE"?"PREVISION":form.commercialStatus==="PREVISION"?"SUR_STOCK":"BON_COMMANDE"})} disabled={!ce()&&!!editingOrder}
            className={`w-full px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${form.commercialStatus==="SUR_STOCK"?"bg-cyan-100 border-cyan-400 text-cyan-800":form.commercialStatus==="BON_COMMANDE"?"bg-blue-100 border-blue-400 text-blue-800":"bg-orange-100 border-orange-400 text-orange-800"}`}>
            {form.commercialStatus==="SUR_STOCK"?"📦 Sur Stock / Besoin interne":form.commercialStatus==="BON_COMMANDE"?"📋 Bon de Commande reçu":"🔮 Prévision"}
          </button>
        </div>
        <AutocompleteSelect label="Client *" items={clients.map(c=>({id:c.id,label:c.name}))} value={form.clientId} onChange={v=>setForm({...form,clientId:v})} disabled={!ce()&&!!editingOrder} />
        <AutocompleteSelect label="Agence *" items={agencies.map(a=>({id:a.id,label:a.name}))} value={form.agencyId} onChange={v=>setForm({...form,agencyId:v})} disabled={!ce()&&!!editingOrder} />
        <div><label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">N° Affaire</label><AutocompleteInput value={form.affaire} onChange={v=>setForm({...form,affaire:v})} suggestUrl="/api/library/affaires" placeholder="Affaire" disabled={!ce()&&!!editingOrder} /></div>
      </div>
      {ce()&&<div className="mt-4">
      <label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-2">Articles</label>
      {/* Header labels */}
      <div className="hidden md:flex gap-2 mb-1 px-0.5">
        <span className="flex-[3] text-[10px] font-semibold text-gray-500 dark:text-gray-400">Article</span>
        <span className="w-20 text-[10px] font-semibold text-gray-500 dark:text-gray-400 text-center">Quantité</span>
        <span className="flex-[2] text-[10px] font-semibold text-gray-500 dark:text-gray-400">Besoin client</span>
        <span className="flex-[2] text-[10px] font-semibold text-gray-500 dark:text-gray-400">Note</span>
        <span className="w-7"></span>
      </div>
      <div className="space-y-2">{formItems.map((item,idx)=>
        <div key={idx} className="flex gap-2 items-center">
          <div className="flex-[3] min-w-0">
            <AutocompleteInput value={item.articleName} onChange={v=>ui(idx,"articleName",v)} suggestUrl="/api/library/articles" placeholder="Article" />
          </div>
          <div className="w-20 shrink-0">
            <input type="number" placeholder="Qté" min={1} value={item.quantity}
              onChange={e=>ui(idx,"quantity",parseInt(e.target.value)||1)}
              className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm font-bold text-center bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100" />
          </div>
          <div className="flex-[2] min-w-0">
            <input type="text" placeholder="Besoin client" value={item.clientSpec||""} onChange={e=>ui(idx,"clientSpec",e.target.value)}
              className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200" />
          </div>
          <div className="flex-[2] min-w-0">
            <input type="text" placeholder="Note" value={item.note||""} onChange={e=>ui(idx,"note",e.target.value)}
              className="w-full px-2 py-1.5 border border-gray-300 dark:border-gray-600 rounded text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200" />
          </div>
          <div className="w-7 shrink-0 flex justify-center">
            {formItems.length>1 && <button onClick={()=>ri(idx)} className="p-1 text-red-500 hover:text-red-700 text-sm">✕</button>}
          </div>
        </div>
      )}</div>
      <button onClick={ai} className="mt-2 text-xs text-blue-600 dark:text-blue-400 hover:underline">+ Ajouter article</button></div>}
      {!ce()&&editingOrder&&<div className="mt-3 text-xs text-gray-600 space-y-1">{editingOrder.items?.map((it,i)=><div key={i} className="flex gap-2"><span className="font-medium">{it.articleName}</span><span>×{it.quantity}</span></div>)}</div>}
      </fieldset>}

      {ct()&&editingOrder&&<fieldset className="border border-purple-200 dark:border-purple-800 rounded-xl p-4 bg-purple-50/30 dark:bg-purple-900/10"><legend className="text-sm font-bold text-purple-700 px-2">⚙️ TECHNIQUE (par article)</legend>
      {editingOrder.items?.filter(i=>i.id).map(it=><div key={it.id} className="mb-3 border border-purple-100 dark:border-purple-800 rounded-lg p-3 bg-white dark:bg-gray-800">
        <div className="font-medium text-sm text-gray-800 dark:text-white mb-2">{it.articleName} (×{it.quantity})</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {(["pcb","colorTemperature","lens","driver","electricalClass","accessories"] as const).map(f=><div key={f}><label className="text-[10px] text-gray-500">{f==="pcb"?"PCB":f==="colorTemperature"?"Temp. Couleur":f==="lens"?"Lentille":f==="driver"?"Driver":f==="electricalClass"?"Classe Élec.":"Accessoires"} {it[`${f}By` as keyof OrderItem]&&<span className="text-purple-500">({String(it[`${f}By` as keyof OrderItem])})</span>}</label><AutocompleteInput value={techItems[it.id!]?.[f]||""} onChange={v=>uti(it.id!,f,v)} category={f} placeholder={f}/></div>)}
          <div className="col-span-2"><label className="text-[10px] text-gray-500">Autres Spécs {it.otsBy&&<span className="text-purple-500">({it.otsBy})</span>}</label><AutocompleteInput value={techItems[it.id!]?.otherTechSpecs||""} onChange={v=>uti(it.id!,"otherTechSpecs",v)} category="otherTechSpecs" placeholder="Autres spécs"/></div>
        </div>
      </div>)}
      </fieldset>}

      {cp()&&editingOrder&&<fieldset className="border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 bg-emerald-50/30 dark:bg-emerald-900/10"><legend className="text-sm font-bold text-emerald-700 px-2">📅 PLANIFICATION</legend>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <div><label className="block text-[11px] font-medium text-gray-600 mb-1">Priorité</label><select value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})} className="w-full px-2 py-2 bg-white border rounded-lg text-sm"><option value="PREVISION">Prévision</option><option value="NORMALE">Normale</option><option value="URGENTE">Urgente</option><option value="TRES_URGENTE">Très Urgente</option></select></div>
        <div><label className="block text-[11px] font-medium text-gray-600 mb-1">État</label><select value={form.productionStatus} onChange={e=>setForm({...form,productionStatus:e.target.value})} className="w-full px-2 py-2 bg-white border rounded-lg text-sm"><option value="EN_INSTANCE">🟣 En instance</option><option value="EN_PRODUCTION">🟡 En production</option><option value="LIVREE">🟢 Livrée</option><option value="ANNULEE">🔴 Annulée</option></select></div>
        <div><F l="Motif changement" v={form.statusReason} onChange={v=>setForm({...form,statusReason:v})}/></div>
        {form.productionStatus==="ANNULEE"&&<div className="md:col-span-2"><F l="Cause annulation" v={form.cancelReason} onChange={v=>setForm({...form,cancelReason:v})}/></div>}
      </div>
      <div className="text-xs font-medium text-gray-600 mb-2">Unité Production par article :</div>
      {editingOrder.items?.filter(i=>i.id).map(it=><div key={it.id} className="flex items-center gap-2 mb-2">
        <span className="text-[11px] text-gray-600 w-24 truncate">{it.articleName}</span>
        <input type="text" placeholder="Unité Prod" value={itemProdUnits[it.id!]||(it.productionUnit||'')} onChange={e=>setItemProdUnits({...itemProdUnits,[it.id!]:e.target.value})} className="flex-1 px-2 py-1 border rounded text-xs"/>
      </div>)}
      </fieldset>}

      </div>
      <div className="sticky bottom-0 bg-white dark:bg-gray-900 border-t px-5 py-3 rounded-b-2xl flex justify-end gap-2"><button onClick={()=>setShowModal(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Annuler</button><button onClick={handleSave} disabled={saving} className="px-6 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">{saving?"...":editingOrder?"Enregistrer":"Créer"}</button></div></div></div>)}

    {showImport&&<div className="fixed inset-0 z-50 flex items-center justify-center"><div className="absolute inset-0 bg-black/50" onClick={()=>setShowImport(false)}/><div className="relative bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md mx-4 p-6"><h4 className="text-lg font-semibold mb-4">📥 Import Excel</h4>{importMsg&&<div className="mb-3 p-2 rounded-lg bg-green-50 text-green-700 text-sm">{importMsg}</div>}<div className="space-y-3"><div><label className="block text-xs font-medium text-gray-600 mb-1">Type</label><select value={importType} onChange={e=>setImportType(e.target.value)} className="w-full px-3 py-2 bg-white border rounded-lg text-sm"><option value="clients">Clients</option><option value="agencies">Agences</option></select></div><div><label className="block text-xs font-medium text-gray-600 mb-1">Fichier .xlsx</label><input type="file" accept=".xlsx,.xls" ref={fileRef} className="w-full text-sm"/></div></div><div className="flex justify-end gap-2 mt-6"><button onClick={()=>setShowImport(false)} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg">Annuler</button><button onClick={hi} className="px-4 py-2 text-sm bg-purple-600 text-white rounded-lg hover:bg-purple-700">Importer</button></div></div></div>}
  
    {/* MODIFICATION HISTORY MODAL */}
    {showModHistory&&<div className="fixed inset-0 z-50 flex items-center justify-center"><div className="absolute inset-0 bg-black/50" onClick={()=>setShowModHistory(false)}/><div className="relative bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl mx-4 max-h-[80vh] overflow-y-auto p-6"><h4 className="text-lg font-semibold mb-4 text-gray-800 dark:text-white">📝 Historique des modifications</h4>
    {modLogs.length===0?<p className="text-gray-400 text-sm">Aucune modification enregistrée.</p>:
    <table className="w-full text-xs"><thead><tr className="bg-gray-50 dark:bg-gray-800 border-b text-left"><th className="px-2 py-2">Date</th><th className="px-2 py-2">Utilisateur</th><th className="px-2 py-2">Champ</th><th className="px-2 py-2">Ancien</th><th className="px-2 py-2">Nouveau</th></tr></thead><tbody>{modLogs.map(l=><tr key={l.id}><td className="px-2 py-1.5 text-[10px] text-gray-500">{fmtDate(l.createdAt)}</td><td className="px-2 py-1.5 font-medium">{l.username}</td><td className="px-2 py-1.5">{l.field}</td><td className="px-2 py-1.5 text-gray-400 text-[10px] max-w-[150px] truncate">{l.oldValue||"-"}</td><td className="px-2 py-1.5 font-medium text-blue-600 text-[10px] max-w-[150px] truncate">{l.newValue||"-"}</td></tr>)}</tbody></table>}
    <div className="flex justify-end mt-4"><button onClick={()=>setShowModHistory(false)} className="px-4 py-2 text-sm bg-gray-200 dark:bg-gray-700 rounded-lg">Fermer</button></div></div></div>}

    {/* EXPEDITION HISTORY MODAL */}
    {showExpHistory&&<div className="fixed inset-0 z-50 flex items-center justify-center"><div className="absolute inset-0 bg-black/50" onClick={()=>setShowExpHistory(false)}/><div className="relative bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-2xl mx-4 max-h-[80vh] overflow-y-auto p-6"><h4 className="text-lg font-semibold mb-4 text-gray-800 dark:text-white">📋 Historique des Expeditions</h4>
    {expBatches.length===0?<p className="text-gray-400 text-sm">Aucune expedition enregistree.</p>:
    <table className="w-full text-xs"><thead><tr className="bg-gray-50 dark:bg-gray-800 border-b text-left"><th className="px-2 py-2">Date</th><th className="px-2 py-2">Qte</th><th className="px-2 py-2">Cumul</th><th className="px-2 py-2">Chargement</th><th className="px-2 py-2">Chauffeur</th><th className="px-2 py-2">Livré par</th><th className="px-2 py-2">Note</th></tr></thead><tbody>{expBatches.map(b=><tr key={b.id}><td className="px-2 py-1.5">{b.deliveryDate}</td><td className="px-2 py-1.5 font-bold text-blue-600">+{b.quantity}</td><td className="px-2 py-1.5 font-bold">{b.cumulativeTotal}</td><td className="px-2 py-1.5 text-[10px]">{b.plannedLoadingDate||'-'}</td><td className="px-2 py-1.5">{b.driverName||'-'}</td><td className="px-2 py-1.5">{b.deliveredBy}</td><td className="px-2 py-1.5 text-[10px]">{b.note||'-'}</td></tr>)}</tbody></table>}
    <div className="flex justify-end mt-4"><button onClick={()=>setShowExpHistory(false)} className="px-4 py-2 text-sm bg-gray-200 dark:bg-gray-700 rounded-lg">Fermer</button></div></div></div>}
</div>);
}
function F({l,type="text",v,onChange,disabled}:{l:string;type?:string;v:string;onChange:(v:string)=>void;disabled?:boolean}){return <div><label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">{l}</label><input type={type} value={v} onChange={e=>onChange(e.target.value)} disabled={disabled} className={`w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm ${disabled?"bg-gray-100":"bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200"}`}/></div>}
function AutocompleteSelect({label,items,value,onChange,disabled}:{label:string;items:{id:number;label:string}[];value:string;onChange:(v:string)=>void;disabled?:boolean}){
  const [q,setQ]=useState(items.find(i=>String(i.id)===value)?.label||"");
  const [show,setShow]=useState(false);
  const filtered=items.filter(i=>i.label.toLowerCase().includes(q.toLowerCase())).slice(0,8);
  return <div className="relative"><label className="block text-[11px] font-medium text-gray-600 dark:text-gray-400 mb-1">{label}</label>
    <input type="text" value={q} onChange={e=>{setQ(e.target.value);onChange("");setShow(true)}} onFocus={()=>setShow(true)} onBlur={()=>setTimeout(()=>setShow(false),200)} disabled={disabled}
      className={`w-full px-2 py-2 border border-gray-300 dark:border-gray-600 rounded-lg text-sm ${disabled?"bg-gray-100":"bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200"}`} />
    {show&&filtered.length>0&&<div className="absolute z-20 top-full left-0 right-0 bg-white dark:bg-gray-800 border rounded-lg shadow-lg max-h-40 overflow-y-auto">
      {filtered.map(c=><div key={c.id} className="px-3 py-1.5 text-sm cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-200" onMouseDown={()=>{onChange(String(c.id));setQ(c.label);setShow(false)}}>{c.label}</div>)}
    </div>}
  </div>;
}

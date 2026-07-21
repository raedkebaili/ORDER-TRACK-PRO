"use client";
import { useState, useRef } from "react";
import { getToken } from "@/lib/api";
import type { User } from "@/lib/types";

type BackupMeta = {
  app: string;
  version: number;
  createdAt: string;
  createdBy: string;
  totalRecords: number;
  tables: Record<string, number>;
};

const TABLE_LABELS: Record<string, string> = {
  users: "Utilisateurs",
  agencies: "Agences",
  clients: "Clients",
  orders: "Commandes",
  orderItems: "Articles de commande",
  productionBatches: "Lots de production",
  expeditionBatches: "Lots d'expédition",
  productionUnitLib: "Unités de production",
  articleLibrary: "Bibliothèque d'articles",
  techLibrary: "Bibliothèque technique",
  matieres: "Matières",
  activityLogs: "Journal d'activité",
  modificationLogs: "Journal de modifications",
  notifications: "Notifications",
};

export default function BackupView({ user }: { user: User }) {
  const [downloading, setDownloading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pendingFile, setPendingFile] = useState<{ file: File; meta: BackupMeta | null } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  if (user.role !== "superadmin") {
    return <div className="text-center text-gray-500 py-12">Accès réservé au Super Administrateur</div>;
  }

  const downloadBackup = async () => {
    setMessage(null);
    setDownloading(true);
    try {
      const token = getToken();
      const res = await fetch("/api/backup", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: "Erreur inconnue" }));
        throw new Error(err.error || "Erreur lors du téléchargement");
      }
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match?.[1] || `ordertrack-backup-${new Date().toISOString().slice(0, 19)}.json`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setMessage({ type: "success", text: `Sauvegarde téléchargée : ${filename}` });
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Erreur lors du téléchargement" });
    } finally {
      setDownloading(false);
    }
  };

  const onFilePicked = async (file: File | undefined) => {
    setMessage(null);
    if (!file) { setPendingFile(null); return; }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setPendingFile({ file, meta: parsed?.meta || null });
    } catch {
      setPendingFile({ file, meta: null });
      setMessage({ type: "error", text: "Le fichier sélectionné n'est pas un JSON de sauvegarde valide" });
    }
  };

  const confirmRestore = async () => {
    if (!pendingFile) return;
    if (!confirm("⚠️ Cette action va REMPLACER TOUTES les données actuelles par celles de la sauvegarde. Cette opération est irréversible. Continuer ?")) return;
    setRestoring(true);
    setMessage(null);
    try {
      const text = await pendingFile.file.text();
      const token = getToken();
      const res = await fetch("/api/backup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: text,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Erreur lors de la restauration");
      setMessage({ type: "success", text: `Restauration réussie : ${json.restored} enregistrements rechargés. Rechargez la page pour voir les données à jour.` });
      setPendingFile(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Erreur lors de la restauration" });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h3 className="text-lg font-semibold text-gray-800 dark:text-white">Sauvegarde &amp; Restauration</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Sauvegardez l&apos;intégralité de la base de données (commandes, clients, agences, utilisateurs, production, expédition, bibliothèques, journaux...) dans un fichier unique, et restaurez-la en cas de perte de données.
        </p>
      </div>

      {message && (
        <div className={`p-3 rounded-lg border text-sm flex items-start gap-2 ${message.type === "success"
          ? "bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800 text-green-700 dark:text-green-400"
          : "bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400"}`}>
          <span>{message.type === "success" ? "✅" : "⚠️"}</span>
          <span>{message.text}</span>
        </div>
      )}

      {/* Export */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-gray-800">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h4 className="font-semibold text-gray-800 dark:text-white flex items-center gap-2">💾 Créer une sauvegarde</h4>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-md">
              Télécharge un fichier .json contenant l&apos;ensemble des données de l&apos;application. Enregistrez ce fichier dans un emplacement sûr (disque externe, cloud...).
            </p>
          </div>
          <button onClick={downloadBackup} disabled={downloading}
            className="shrink-0 px-4 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2">
            {downloading
              ? <><svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>Génération...</>
              : <>⬇️ Télécharger la sauvegarde</>}
          </button>
        </div>
      </div>

      {/* Restore */}
      <div className="bg-white dark:bg-gray-900 rounded-2xl p-6 shadow-sm border border-gray-200 dark:border-gray-800">
        <h4 className="font-semibold text-gray-800 dark:text-white flex items-center gap-2">📂 Restaurer une sauvegarde</h4>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
          Sélectionnez un fichier de sauvegarde .json précédemment téléchargé pour recharger toutes les données. <span className="font-semibold text-red-600 dark:text-red-400">Toutes les données actuelles seront remplacées.</span>
        </p>
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={e => onFilePicked(e.target.files?.[0])}
            className="text-sm text-gray-600 dark:text-gray-300 file:mr-3 file:px-3 file:py-2 file:rounded-lg file:border-0 file:bg-gray-100 dark:file:bg-gray-800 file:text-gray-700 dark:file:text-gray-200 file:text-sm file:font-medium hover:file:bg-gray-200 dark:hover:file:bg-gray-700" />
          <button onClick={confirmRestore} disabled={!pendingFile || restoring}
            className="px-4 py-2.5 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2">
            {restoring
              ? <><svg className="animate-spin w-4 h-4" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" /></svg>Restauration...</>
              : <>♻️ Restaurer</>}
          </button>
        </div>

        {pendingFile?.meta && (
          <div className="mt-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 text-sm">
            <div className="font-medium text-gray-700 dark:text-gray-200 mb-2">Aperçu du fichier sélectionné</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-gray-500 dark:text-gray-400">
              <div>Application</div><div className="text-gray-800 dark:text-white">{pendingFile.meta.app || "-"}</div>
              <div>Créée le</div><div className="text-gray-800 dark:text-white">{new Date(pendingFile.meta.createdAt).toLocaleString("fr-FR")}</div>
              <div>Créée par</div><div className="text-gray-800 dark:text-white">{pendingFile.meta.createdBy || "-"}</div>
              <div>Total d&apos;enregistrements</div><div className="text-gray-800 dark:text-white font-semibold">{pendingFile.meta.totalRecords ?? "-"}</div>
            </div>
            {pendingFile.meta.tables && (
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Object.entries(pendingFile.meta.tables).map(([k, v]) => (
                  <div key={k} className="flex justify-between px-2 py-1 rounded bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                    <span className="text-gray-500 dark:text-gray-400">{TABLE_LABELS[k] || k}</span>
                    <span className="font-semibold text-gray-800 dark:text-white">{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {pendingFile && !pendingFile.meta && (
          <div className="mt-3 text-sm text-yellow-600 dark:text-yellow-400">Le fichier a été sélectionné mais son entête n&apos;a pas pu être lue (format inattendu).</div>
        )}
      </div>

      <div className="text-xs text-gray-400 dark:text-gray-500">
        💡 Astuce : programmez un rappel régulier pour télécharger une sauvegarde et la conserver hors du serveur (clé USB, cloud, autre machine) afin de vous prémunir contre toute perte de données.
      </div>
    </div>
  );
}

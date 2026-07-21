"use client";
import { useState, useEffect } from "react";
import { apiFetch } from "@/lib/api";

type Props = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  category?: string; // pour tech: pcb, lens, driver...
  suggestUrl?: string; // URL API personnalisée pour suggestions
  disabled?: boolean;
  inputClassName?: string; // classes appliquées à l'input lui-même
};

export default function AutocompleteInput({ value, onChange, placeholder, category, suggestUrl, disabled, inputClassName }: Props) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [show, setShow] = useState(false);
  const [allValues, setAllValues] = useState<string[]>([]);

  useEffect(() => {
    if (suggestUrl) {
      apiFetch<{ affaires?: { affaire: string }[]; articles?: { name: string }[] }>(suggestUrl)
        .then(d => {
          if (d.affaires) setAllValues(d.affaires.map((a: { affaire: string }) => a.affaire));
          else if (d.articles) setAllValues(d.articles.map((a: { name: string }) => a.name));
        })
        .catch(() => {});
    } else if (category) {
      apiFetch<{ techs: { value: string }[] }>(`/api/library/tech?category=${category}`)
        .then(d => setAllValues(d.techs.map(t => t.value)))
        .catch(() => {});
    }
  }, [category, suggestUrl]);

  const handleChange = (v: string) => {
    onChange(v);
    if (v.length > 0 && allValues.length > 0) {
      setSuggestions(allValues.filter(s => s.toLowerCase().includes(v.toLowerCase())).slice(0, 6));
      setShow(true);
    } else {
      setShow(false);
    }
  };

  return (
    <div className="relative w-full">
      <input
        type="text"
        value={value}
        onChange={e => handleChange(e.target.value)}
        onFocus={() => { if (allValues.length > 0) { setSuggestions(allValues.slice(0, 6)); setShow(true); } }}
        onBlur={() => setTimeout(() => setShow(false), 200)}
        placeholder={placeholder}
        disabled={disabled}
        className={`w-full px-2 py-1.5 border rounded text-sm bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600 ${inputClassName || ""}`}
      />
      {show && suggestions.length > 0 && (
        <div className="absolute z-20 top-full left-0 right-0 mt-0.5 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg shadow-lg max-h-32 overflow-y-auto">
          {suggestions.map((s, i) => (
            <div key={i} className="px-2 py-1 text-xs cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-900/30 text-gray-700 dark:text-gray-200"
              onMouseDown={() => { onChange(s); setShow(false); }}>{s}</div>
          ))}
        </div>
      )}
    </div>
  );
}

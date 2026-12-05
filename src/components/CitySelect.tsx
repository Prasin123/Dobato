import React, { useMemo, useState } from 'react';
import { MapPin, ChevronDown } from 'lucide-react';
import { NEPAL_CITIES } from '../shared/nepalData';

interface CitySelectProps {
  label: string;
  value: string;
  onChange: (city: string) => void;
  placeholder?: string;
  allowCustom?: boolean;
  id?: string;
}

export const CitySelect: React.FC<CitySelectProps> = ({
  label,
  value,
  onChange,
  placeholder = 'Select Nepal city...',
  allowCustom = true,
  id,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return NEPAL_CITIES;
    return NEPAL_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.district.toLowerCase().includes(q) ||
        c.province.toLowerCase().includes(q) ||
        c.nameNe.includes(q)
    );
  }, [query]);

  const exactMatch = NEPAL_CITIES.some(
    (c) => c.name.toLowerCase() === query.trim().toLowerCase()
  );

  return (
    <div className="relative">
      <label htmlFor={id} className="block text-xs font-medium text-slate-600 mb-1.5">
        {label}
      </label>
      <button
        id={id}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 transition-colors min-h-[42px]"
      >
        <span className="flex items-center gap-2 truncate">
          <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
          <span className={value ? 'text-slate-900 font-medium truncate' : 'text-slate-400 truncate'}>
            {value || placeholder}
          </span>
        </span>
        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-40 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search city or type custom..."
              className="w-full px-2.5 py-1.5 text-sm border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-600"
              autoFocus
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-slate-50">
            {filtered.map((city) => (
              <button
                key={city.name}
                type="button"
                onClick={() => {
                  onChange(city.name);
                  setOpen(false);
                  setQuery('');
                }}
                className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-slate-50 transition-colors ${
                  value === city.name ? 'bg-emerald-50 text-emerald-900 font-semibold' : 'text-slate-800'
                }`}
              >
                <span>
                  {city.name} <span className="text-xs text-slate-400">· {city.nameNe}</span>
                </span>
                <span className="text-xs text-slate-400">{city.district}</span>
              </button>
            ))}

            {allowCustom && query.trim().length >= 2 && !exactMatch && (
              <button
                type="button"
                onClick={() => {
                  onChange(query.trim());
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full text-left px-3 py-2.5 text-sm bg-emerald-50 text-emerald-800 hover:bg-emerald-100 font-medium"
              >
                Use custom route city: &ldquo;{query.trim()}&rdquo;
              </button>
            )}

            {filtered.length === 0 && !allowCustom && (
              <div className="px-3 py-3 text-xs text-slate-500">No matching Nepal hub found.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MapPin, ChevronDown } from 'lucide-react';
import { NEPAL_CITIES } from '../shared/nepalData';
import { EASE_OUT_IOS } from './GlassUI';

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
      <label htmlFor={id} className="block text-xs font-semibold text-slate-700 mb-1.5">
        {label}
      </label>
      <button
        id={id}
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="glass-input w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm text-slate-950 hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 min-h-[42px]"
      >
        <span className="flex items-center gap-2 truncate">
          <MapPin className="w-4 h-4 text-teal-700 shrink-0" />
          <span className={value ? 'text-slate-950 font-medium truncate' : 'text-slate-600 truncate'}>
            {value || placeholder}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-600 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.15, ease: EASE_OUT_IOS }}
            className="glass-popover absolute z-40 mt-1.5 w-full rounded-xl overflow-hidden"
          >
            <div className="p-2 border-b border-slate-200/80">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search city or type custom..."
                className="glass-input w-full px-2.5 py-1.5 text-sm rounded-lg"
                autoFocus
              />
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-200/60">
              {filtered.map((city) => (
                <button
                  key={city.name}
                  type="button"
                  onClick={() => {
                    onChange(city.name);
                    setOpen(false);
                    setQuery('');
                  }}
                  className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-teal-50/70 transition-colors ${
                    value === city.name ? 'bg-teal-50 text-teal-950 font-semibold' : 'text-slate-900'
                  }`}
                >
                  <span>
                    {city.name} <span className="text-xs text-slate-600">· {city.nameNe}</span>
                  </span>
                  <span className="text-xs text-slate-600">{city.district}</span>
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
                  className="w-full text-left px-3 py-2.5 text-sm bg-teal-50 text-teal-900 hover:bg-teal-100 font-semibold"
                >
                  Use custom route city: &ldquo;{query.trim()}&rdquo;
                </button>
              )}

              {filtered.length === 0 && !allowCustom && (
                <div className="px-3 py-3 text-xs text-slate-600">No matching Nepal hub found.</div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

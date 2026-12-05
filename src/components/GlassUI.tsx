import React from 'react';
import { AnimatePresence, motion } from 'motion/react';

export const SPRING_GENTLE = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.85,
};

export const EASE_OUT_IOS: [number, number, number, number] = [0.16, 1, 0.3, 1];

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
}

interface GlassSegmentedTabsProps<T extends string> {
  items: SegmentedTabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  layoutId: string;
  className?: string;
}

/**
 * iOS-inspired Liquid Glass segmented tab control with a gliding spring capsule indicator.
 */
export function GlassSegmentedTabs<T extends string>({
  items,
  activeId,
  onChange,
  layoutId,
  className = '',
}: GlassSegmentedTabsProps<T>) {
  return (
    <div
      className={`glass-segmented inline-flex flex-wrap items-center gap-1 p-1 rounded-xl ${className}`}
      role="tablist"
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`relative px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
              isActive ? 'text-slate-950' : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 440, damping: 35, mass: 0.75 }}
                className="absolute inset-0 rounded-lg bg-white/95 border border-white shadow-[0_1px_3px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,1)]"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface GlassViewTransitionProps {
  viewKey: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth directional page/tab switcher wrapper using compositor-only transform + opacity.
 */
export const GlassViewTransition: React.FC<GlassViewTransitionProps> = ({
  viewKey,
  children,
  className = '',
}) => {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={viewKey}
        initial={{ opacity: 0, y: 10, scale: 0.994 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.994 }}
        transition={{ duration: 0.22, ease: EASE_OUT_IOS }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

interface GlassModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

/**
 * Frosted glass modal overlay with smooth backdrop blur fade and spring scale sheet.
 */
export const GlassModal: React.FC<GlassModalProps> = ({
  open,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-md flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.22, ease: EASE_OUT_IOS }}
            className={`glass-popover rounded-2xl w-full ${maxWidthClass} overflow-hidden`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

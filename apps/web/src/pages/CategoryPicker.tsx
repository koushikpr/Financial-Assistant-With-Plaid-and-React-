import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type PickerCategory = { id: string; name: string };

/** Everyday categories offered as one-click picks, in display order. */
export const COMMON_CATEGORY_NAMES = [
  'Groceries',
  'Bills & Utilities',
  'Dining',
  'Amazon / Shopping',
  'Subscriptions',
  'Transportation',
  'Rent',
  'Entertainment',
] as const;

const QUICK_PICK_LIMIT = 6;

/**
 * Categories to offer as quick picks: the ones used most on these transactions first,
 * then the everyday defaults (Groceries, Bills & Utilities, …) to fill the row.
 */
export function quickCategoryPicks(
  categories: readonly PickerCategory[],
  used: readonly (PickerCategory | null | undefined)[],
  limit = QUICK_PICK_LIMIT,
): PickerCategory[] {
  const counts = new Map<string, number>();
  for (const category of used) {
    if (category) counts.set(category.id, (counts.get(category.id) ?? 0) + 1);
  }
  const defaultRank = (name: string) => {
    const index = (COMMON_CATEGORY_NAMES as readonly string[]).indexOf(name);
    return index === -1 ? Number.POSITIVE_INFINITY : index;
  };
  return categories
    .filter((category) => (counts.get(category.id) ?? 0) > 0 || Number.isFinite(defaultRank(category.name)))
    .sort(
      (a, b) =>
        (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) ||
        defaultRank(a.name) - defaultRank(b.name) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}

type Props = {
  value: PickerCategory | null | undefined;
  categories: readonly PickerCategory[];
  quickPicks: readonly PickerCategory[];
  label: string;
  disabled?: boolean;
  onSelect: (categoryId: string) => void;
};

const POPOVER_WIDTH = 280;

export function CategoryPicker({ value, categories, quickPicks, label, disabled, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [position, setPosition] = useState<{ top: number; left: number; flip: boolean } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term ? categories.filter((category) => category.name.toLowerCase().includes(term)) : categories;
  }, [categories, search]);

  function close(restoreFocus = false) {
    setOpen(false);
    setSearch('');
    if (restoreFocus) triggerRef.current?.focus();
  }

  function choose(categoryId: string) {
    close(true);
    if (categoryId !== value?.id) onSelect(categoryId);
  }

  // Fixed positioning so the table's horizontal scroll container cannot clip the menu.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const place = () => {
      const rect = triggerRef.current!.getBoundingClientRect();
      const height = popoverRef.current?.offsetHeight ?? 320;
      const flip = rect.bottom + 8 + height > window.innerHeight && rect.top - 8 - height > 0;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - 8));
      setPosition({ top: flip ? rect.top - 8 - height : rect.bottom + 8, left, flip });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus({ preventScroll: true });
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !triggerRef.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(true);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={value ? 'category-pill' : 'category-pill uncategorized'}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
      >
        {value?.name ?? 'Uncategorized'}
      </button>
      {open &&
        createPortal(
        <div
          ref={popoverRef}
          className={`cat-picker${position?.flip ? ' flip' : ''}`}
          role="dialog"
          aria-label={label}
          style={{ top: position?.top ?? -9999, left: position?.left ?? -9999, width: POPOVER_WIDTH }}
        >
          {quickPicks.length > 0 && !search && (
            <div className="cat-picker-quick">
              <span className="cat-picker-label">Quick picks</span>
              <div className="cat-picker-chips">
                {quickPicks.map((category) => (
                  <button
                    key={category.id}
                    type="button"
                    className={category.id === value?.id ? 'cat-chip active' : 'cat-chip'}
                    aria-pressed={category.id === value?.id}
                    onClick={() => choose(category.id)}
                  >
                    {category.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          <input
            ref={searchRef}
            className="cat-picker-search"
            type="search"
            placeholder="Search categories"
            aria-label="Search categories"
            aria-controls={listId}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && matches.length > 0) {
                event.preventDefault();
                choose(matches[0].id);
              }
            }}
          />
          <div id={listId} className="cat-picker-list">
            {matches.length === 0 ? (
              <p className="cat-picker-empty">No matching category</p>
            ) : (
              matches.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={category.id === value?.id ? 'cat-option active' : 'cat-option'}
                  aria-pressed={category.id === value?.id}
                  onClick={() => choose(category.id)}
                >
                  {category.name}
                  {category.id === value?.id && <span aria-hidden="true">✓</span>}
                </button>
              ))
            )}
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}

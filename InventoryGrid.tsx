import {
    SortableContext,
    rectSortingStrategy,
} from '@dnd-kit/sortable';
import { InventoryCell } from './InventoryCell';
import { InventoryDetailPanel } from './InventoryDetailPanel';
import type { InventoryItem } from '../../types';

const CATEGORY_ORDER = ['equipped', 'weapon', 'armor', 'ammo', 'ranged', 'vehicle', 'consumable', 'medical', 'tool', 'key', 'currency', 'parts', 'chemical', 'info', 'misc'];
const CATEGORY_LABELS: Record<string, string> = {
    equipped: 'Equipped', weapon: 'Weapon', armor: 'Armor', ammo: 'Ammo', ranged: 'Ranged', vehicle: 'Vehicle',
    consumable: 'Consumable', medical: 'Medical', tool: 'Tool', key: 'Key', currency: 'Currency',
    parts: 'Parts', chemical: 'Chemical', info: 'Info', misc: 'Misc',
};

export function InventoryGrid({
    items,
    onUpdate,
    onRemove,
    selectedId,
    onSelect,
    selectedIds,
    onToggleSelect,
}: {
    items: InventoryItem[];
    onUpdate: (id: string, patch: Partial<InventoryItem>) => void;
    onRemove: (id: string) => void;
    selectedId: string | null;
    onSelect: (id: string) => void;
    selectedIds: Set<string>;
    onToggleSelect: (id: string) => void;
}) {
    const selectedItem = items.find((it) => it.id === selectedId) ?? null;

    const itemIds = items.map((it) => it.id);
    const groups = CATEGORY_ORDER
        .map(category => ({ category, items: items.filter(item => item.category === category).sort((a, b) => a.name.localeCompare(b.name)) }))
        .filter(group => group.items.length > 0);

    return (
        <div className="flex flex-1 min-h-0 gap-3">
            <div className="flex-1 min-w-0 overflow-y-auto pr-1 custom-scrollbar">
                <SortableContext items={itemIds} strategy={rectSortingStrategy}>
                    {groups.map(group => (
                        <section key={group.category} className="mb-3">
                            <h3 className="px-1 mb-1 text-[9px] uppercase tracking-wider text-text-dim/70 border-b border-border/30">
                                {CATEGORY_LABELS[group.category]} ({group.items.length})
                            </h3>
                            <div className="grid grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 p-1">
                                {group.items.map((item) => (
                                    <InventoryCell
                                        key={item.id}
                                        item={item}
                                        isSelected={selectedId === item.id}
                                        onSelect={() => onSelect(item.id)}
                                        bulkSelected={selectedIds.has(item.id)}
                                        onToggleSelect={() => onToggleSelect(item.id)}
                                    />
                                ))}
                            </div>
                        </section>
                    ))}
                </SortableContext>

                {items.length === 0 && (
                    <div className="flex flex-col items-center justify-center h-32 text-text-dim/40">
                        <p className="text-[11px]">No items in this category.</p>
                    </div>
                )}
            </div>

            {selectedItem && (
                <InventoryDetailPanel
                    item={selectedItem}
                    onUpdate={onUpdate}
                    onRemove={(id) => { onRemove(id); onSelect(id); }}
                />
            )}
        </div>
    );
}

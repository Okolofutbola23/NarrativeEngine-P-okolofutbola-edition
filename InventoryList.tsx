import { useState } from 'react';
import type { InventoryItem, InventoryItemCategory } from '../../types';
import { KeywordsInput } from './KeywordsInput';

const CATEGORY_ORDER = ['equipped', 'weapon', 'armor', 'ammo', 'ranged', 'vehicle', 'consumable', 'medical', 'tool', 'key', 'currency', 'parts', 'chemical', 'info', 'misc'];
const CATEGORY_LABELS: Record<string, string> = {
    equipped: 'Equipped', weapon: 'Weapon', armor: 'Armor', ammo: 'Ammo', ranged: 'Ranged', vehicle: 'Vehicle',
    consumable: 'Consumable', medical: 'Medical', tool: 'Tool', key: 'Key', currency: 'Currency',
    parts: 'Parts', chemical: 'Chemical', info: 'Info', misc: 'Misc',
};

export type InventoryListRenderRow = (args: {
    it: InventoryItem;
    onUpdate: (id: string, patch: Partial<InventoryItem>) => void;
    onRemove: (id: string) => void;
}) => React.ReactNode;

function DefaultInventoryRow({
    it,
    onUpdate,
    onRemove,
}: {
    it: InventoryItem;
    onUpdate: (id: string, patch: Partial<InventoryItem>) => void;
    onRemove: (id: string) => void;
}) {
    const [expanded, setExpanded] = useState(false);
    return (
        <div className={`border rounded transition-colors border-border/30 hover:border-border/60`}>
            <div className="flex items-center gap-2 px-2 py-1 text-[10px]">
                <input
                    type="checkbox"
                    checked={it.equipped}
                    onChange={(e) => onUpdate(it.id, { equipped: e.target.checked, locationTag: e.target.checked ? 'inventory' : it.locationTag })}
                    title="Equipped"
                />
                <button
                    onClick={() => setExpanded(!expanded)}
                    className="text-text-dim/40 hover:text-text-primary w-3 text-center"
                >
                    {expanded ? '▼' : '▶'}
                </button>
                <input
                    className="flex-1 bg-transparent outline-none text-text-primary px-1 min-w-[0]"
                    value={it.name}
                    onChange={(e) => onUpdate(it.id, { name: e.target.value })}
                />
                <span className="text-[8px] px-1 rounded bg-void border border-border/40 text-text-dim/70 shrink-0 max-w-[80px] truncate" title={`Location: ${it.locationTag || 'inventory'}`}>
                    {it.locationTag || 'inventory'}
                </span>
                <input
                    className="w-8 bg-transparent outline-none text-text-primary text-center"
                    type="number"
                    value={it.qty}
                    min={1}
                    onChange={(e) => onUpdate(it.id, { qty: Math.max(1, Number(e.target.value)) })}
                />
                <select
                    className="bg-void border border-border/50 rounded text-[9px] outline-none focus:border-terminal"
                    value={it.category}
                    onChange={(e) => onUpdate(it.id, { category: e.target.value as InventoryItemCategory })}
                >
                    {(['weapon', 'armor', 'ammo', 'ranged', 'vehicle', 'consumable', 'medical', 'tool', 'key', 'currency', 'parts', 'chemical', 'info', 'misc'] as InventoryItemCategory[]).map((c) => (
                        <option key={c} value={c}>{c[0].toUpperCase()}{c.slice(1)}</option>
                    ))}
                </select>
                <button onClick={() => onRemove(it.id)} className="text-danger/60 hover:text-danger px-1">×</button>
            </div>
            {expanded && (
                <div className="px-2 pb-2 space-y-1 border-t border-border/20 pt-1">
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] text-text-dim/50 w-14">Location Tag</span>
                        <input
                            className="flex-1 bg-void border border-border/30 rounded text-[10px] px-1 outline-none focus:border-terminal"
                            placeholder="Tag location (e.g. inventory, player base, mom's house)"
                            value={it.locationTag || 'inventory'}
                            onChange={(e) => onUpdate(it.id, { locationTag: e.target.value })}
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] text-text-dim/50 w-14">Keywords</span>
                        <KeywordsInput
                            value={it.keywords}
                            syncKey={it.id}
                            onCommit={(keywords) => onUpdate(it.id, { keywords })}
                            className="flex-1 bg-void border border-border/30 rounded text-[10px] px-1 outline-none focus:border-terminal"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] text-text-dim/50 w-14">Notes</span>
                        <input
                            className="flex-1 bg-void border border-border/30 rounded text-[10px] px-1 outline-none focus:border-terminal"
                            value={it.notes}
                            onChange={(e) => onUpdate(it.id, { notes: e.target.value })}
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[9px] text-text-dim/50 w-14">Importance</span>
                        <input
                            className="w-12 bg-void border border-border/30 rounded text-[10px] px-1 outline-none focus:border-terminal"
                            type="number"
                            value={it.importance}
                            min={1}
                            max={10}
                            onChange={(e) => onUpdate(it.id, { importance: Math.max(1, Math.min(10, Number(e.target.value))) })}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}

export function InventoryList({
    items,
    onUpdate,
    onRemove,
    selectedIds,
    onToggleSelect,
    renderRow,
}: {
    items: InventoryItem[];
    onUpdate: (id: string, patch: Partial<InventoryItem>) => void;
    onRemove: (id: string) => void;
    selectedIds?: Set<string>;
    onToggleSelect?: (id: string) => void;
    renderRow?: InventoryListRenderRow;
}) {
    void selectedIds;
    void onToggleSelect;
    const groups = CATEGORY_ORDER
        .map(category => ({ category, items: items.filter(item => item.category === category).sort((a, b) => a.name.localeCompare(b.name)) }))
        .filter(group => group.items.length > 0);
    return (
        <div className="space-y-1 max-h-[300px] overflow-y-auto pr-1 custom-scrollbar">
            {groups.map(group => (
                <section key={group.category} className="mb-2">
                    <h3 className="px-1 mb-1 text-[9px] uppercase tracking-wider text-text-dim/70 border-b border-border/30">
                        {CATEGORY_LABELS[group.category]} ({group.items.length})
                    </h3>
                    {group.items.map((it) => (
                        <div key={it.id}>
                            {renderRow
                                ? renderRow({ it, onUpdate, onRemove })
                                : <DefaultInventoryRow it={it} onUpdate={onUpdate} onRemove={onRemove} />}
                        </div>
                    ))}
                </section>
            ))}
            {items.length === 0 && (
                <div className="text-[10px] text-text-dim/40 text-center py-4">No items in this category.</div>
            )}
        </div>
    );
}

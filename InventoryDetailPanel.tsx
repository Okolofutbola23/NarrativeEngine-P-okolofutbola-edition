import { useState } from 'react';
import { Package, Trash2, Sword, Shield, FlaskConical, Target, Cog, TestTube, FileText, Coins, Key, Heart, Wrench, Crosshair, Truck, type LucideIcon } from 'lucide-react';
import type { InventoryItem, InventoryItemCategory } from '../../types';
import { clampArmorAc } from '../../types';
import { KeywordsInput } from './KeywordsInput';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
    weapon: Sword, armor: Shield, consumable: FlaskConical, ammo: Target,
    parts: Cog, chemical: TestTube, info: FileText, currency: Coins, key: Key,
    medical: Heart, tool: Wrench, misc: Package, ranged: Crosshair, vehicle: Truck,
};

const ALL_CATEGORIES: InventoryItemCategory[] = [
    'weapon', 'armor', 'consumable', 'ammo', 'ranged', 'vehicle', 'medical', 'tool', 'parts', 'chemical', 'info', 'key', 'currency', 'misc',
];

const CATEGORY_LABELS: Record<string, string> = {
    weapon: 'Weapon', armor: 'Armor', consumable: 'Consumable', ammo: 'Ammo',
    ranged: 'Ranged', vehicle: 'Vehicle', medical: 'Medical', tool: 'Tool', parts: 'Parts', chemical: 'Chemical',
    info: 'Info', key: 'Key', currency: 'Currency', misc: 'Misc',
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <label className="block text-[9px] uppercase tracking-wider text-text-dim/50 mb-1">{label}</label>
            {children}
        </div>
    );
}

function inputClass(): string {
    return 'w-full bg-void border border-border/50 rounded text-[11px] px-2 py-1.5 text-text-primary placeholder:text-text-dim/40 focus:outline-none focus:border-terminal transition-colors';
}

export function InventoryDetailPanel({
    item,
    onUpdate,
    onRemove,
}: {
    item: InventoryItem;
    onUpdate: (id: string, patch: Partial<InventoryItem>) => void;
    onRemove: (id: string) => void;
}) {
    const [confirmDelete, setConfirmDelete] = useState(false);

    const Icon = CATEGORY_ICONS[item.category] ?? Package;

    return (
        <div className="sticky top-0 z-20 shrink-0 w-56 border-l border-border bg-void/50 p-3 flex flex-col gap-3 overflow-y-auto">
            <div className="flex items-center gap-2">
                <Icon size={16} className="text-terminal shrink-0" />
                <div className="flex-1 min-w-0">
                    <input
                        className="w-full bg-transparent text-[12px] font-bold text-text-primary outline-none truncate"
                        value={item.name}
                        onChange={(e) => onUpdate(item.id, { name: e.target.value })}
                    />
                </div>
            </div>

            <Field label="Quantity">
                <div className="flex items-center gap-1">
                    <button
                        onClick={() => onUpdate(item.id, { qty: Math.max(1, item.qty - 1) })}
                        className="w-6 h-6 flex items-center justify-center bg-surface border border-border/50 rounded text-text-dim hover:text-terminal hover:border-terminal transition-colors text-[11px]"
                    >
                        -
                    </button>
                    <input
                        className="flex-1 bg-void border border-border/50 rounded text-[11px] px-2 py-1 text-text-primary text-center focus:outline-none focus:border-terminal transition-colors"
                        type="number"
                        value={item.qty}
                        min={1}
                        onChange={(e) => onUpdate(item.id, { qty: Math.max(1, Number(e.target.value)) })}
                    />
                    <button
                        onClick={() => onUpdate(item.id, { qty: item.qty + 1 })}
                        className="w-6 h-6 flex items-center justify-center bg-surface border border-border/50 rounded text-text-dim hover:text-terminal hover:border-terminal transition-colors text-[11px]"
                    >
                        +
                    </button>
                </div>
            </Field>

            {item.category === 'ammo' && (
                <>
                    <Field label={`Ammo: ${item.ammoCount ?? 0} / ${item.maxAmmo ?? '?'}`}>
                        <div className="flex items-center gap-1">
                            <button
                                onClick={() => onUpdate(item.id, { ammoCount: Math.max(0, (item.ammoCount ?? 0) - 1) })}
                                className="w-6 h-6 flex items-center justify-center bg-surface border border-border/50 rounded text-text-dim hover:text-orange-400 hover:border-orange-400 transition-colors text-[11px]"
                            >
                                -
                            </button>
                            <input
                                className="flex-1 bg-void border border-border/50 rounded text-[11px] px-2 py-1 text-text-primary text-center focus:outline-none focus:border-orange-400 transition-colors"
                                type="number"
                                value={item.ammoCount ?? 0}
                                min={0}
                                max={item.maxAmmo ?? 999}
                                onChange={(e) => onUpdate(item.id, { ammoCount: Math.min(item.maxAmmo ?? 999, Math.max(0, Number(e.target.value))) })}
                            />
                            <button
                                onClick={() => onUpdate(item.id, { ammoCount: Math.min(item.maxAmmo ?? 999, (item.ammoCount ?? 0) + 1) })}
                                className="w-6 h-6 flex items-center justify-center bg-surface border border-border/50 rounded text-text-dim hover:text-orange-400 hover:border-orange-400 transition-colors text-[11px]"
                            >
                                +
                            </button>
                        </div>
                    </Field>
                    <Field label="Max Ammo">
                        <input
                            className={inputClass() + ' focus:border-orange-400'}
                            type="number"
                            value={item.maxAmmo ?? 0}
                            min={0}
                            onChange={(e) => onUpdate(item.id, { maxAmmo: Math.max(0, Number(e.target.value)) })}
                        />
                    </Field>
                </>
            )}

            {item.category === 'ranged' && (
                <>
                    <Field label={`Ammo: ${item.ammoCount ?? 0} / ${item.maxAmmo ?? '?'}`}>
                        <div className="flex items-center gap-1">
                            <button
                                onClick={() => onUpdate(item.id, { ammoCount: Math.max(0, (item.ammoCount ?? 0) - 1) })}
                                className="w-6 h-6 flex items-center justify-center bg-surface border border-border/50 rounded text-text-dim hover:text-amber-400 hover:border-amber-400 transition-colors text-[11px]"
                            >
                                -
                            </button>
                            <input
                                className="flex-1 bg-void border border-border/50 rounded text-[11px] px-2 py-1 text-text-primary text-center focus:outline-none focus:border-amber-400 transition-colors"
                                type="number"
                                value={item.ammoCount ?? 0}
                                min={0}
                                max={item.maxAmmo ?? 999}
                                onChange={(e) => onUpdate(item.id, { ammoCount: Math.min(item.maxAmmo ?? 999, Math.max(0, Number(e.target.value))) })}
                            />
                            <button
                                onClick={() => onUpdate(item.id, { ammoCount: Math.min(item.maxAmmo ?? 99, (item.ammoCount ?? 0) + 1) })}
                                className="w-6 h-6 flex items-center justify-center bg-surface border border-border/50 rounded text-text-dim hover:text-amber-400 hover:border-amber-400 transition-colors text-[11px]"
                            >
                                +
                            </button>
                        </div>
                    </Field>
                    <Field label="Max Ammo">
                        <input
                            className={inputClass() + ' focus:border-amber-400'}
                            type="number"
                            value={item.maxAmmo ?? 0}
                            min={0}
                            onChange={(e) => onUpdate(item.id, { maxAmmo: Math.max(0, Number(e.target.value)) })}
                        />
                    </Field>
                </>
            )}

            {item.category === 'armor' && (
                <Field label="AC Bonus (character sheet)">
                    <input
                        className={inputClass() + ' focus:border-blue-400'}
                        type="number"
                        value={item.ac ?? 0}
                        min={0}
                        max={20}
                        onChange={(e) => onUpdate(item.id, { ac: clampArmorAc(Number(e.target.value)) })}
                    />
                </Field>
            )}

            {(item.category === 'weapon' || item.category === 'ranged') && (
                <>
                    <Field label="Damage Dice">
                        <input
                            className={inputClass() + ' focus:border-red-400'}
                            placeholder="2d6+5, 1d8+3..."
                            value={item.damageDice || ''}
                            onChange={(e) => onUpdate(item.id, { damageDice: e.target.value || undefined })}
                        />
                    </Field>
                    <Field label="Damage Type">
                        <select
                            className={inputClass() + ' cursor-pointer focus:border-red-400'}
                            value={item.damageType || ''}
                            onChange={(e) => onUpdate(item.id, { damageType: e.target.value || undefined })}
                        >
                            <option value="">—</option>
                            <option value="slash">Slash</option>
                            <option value="pierce">Pierce</option>
                            <option value="bash">Bash</option>
                            <option value="bullet">Bullet</option>
                            <option value="fire">Fire</option>
                            <option value="acid">Acid</option>
                            <option value="electric">Electric</option>
                        </select>
                    </Field>
                </>
            )}

            {(item.category === 'ranged' || item.category === 'ammo') && (
                <>
                    <Field label="Caliber">
                        <input
                            className={inputClass() + ' focus:border-yellow-400'}
                            placeholder="e.g. 9mm, .45ACP, 5.56x45mm"
                            value={item.ammoType || ''}
                            onChange={(e) => onUpdate(item.id, { ammoType: e.target.value || undefined })}
                        />
                    </Field>
                </>
            )}

            <Field label="Category">
                <select
                    className={inputClass() + ' cursor-pointer'}
                    value={item.category}
                    onChange={(e) => onUpdate(item.id, { category: e.target.value as InventoryItemCategory })}
                >
                    {ALL_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                    ))}
                </select>
            </Field>

            <Field label="Location Tag">
                <input
                    className={inputClass()}
                    placeholder="inventory, player base..."
                    value={item.locationTag || 'inventory'}
                    onChange={(e) => onUpdate(item.id, { locationTag: e.target.value })}
                />
            </Field>

            <Field label="Keywords">
                <KeywordsInput
                    value={item.keywords}
                    syncKey={item.id}
                    onCommit={(keywords) => onUpdate(item.id, { keywords })}
                    className={inputClass()}
                    placeholder="comma, separated"
                />
            </Field>

            <Field label="Notes">
                <textarea
                    className={inputClass() + ' resize-none min-h-[60px]'}
                    rows={3}
                    value={item.notes}
                    onChange={(e) => onUpdate(item.id, { notes: e.target.value })}
                />
            </Field>

            <Field label={`Importance: ${item.importance}/10`}>
                <input
                    type="range"
                    className="w-full accent-terminal h-1"
                    min={1}
                    max={10}
                    value={item.importance}
                    onChange={(e) => onUpdate(item.id, { importance: Math.max(1, Math.min(10, Number(e.target.value))) })}
                />
            </Field>

            <div className="flex items-center gap-2 pt-1 border-t border-border/30">
                <button
                    onClick={() => onUpdate(item.id, { equipped: !item.equipped, locationTag: item.equipped ? item.locationTag : 'inventory' })}
                    className={`flex-1 text-[9px] uppercase tracking-wider py-1.5 rounded border transition-colors ${
                        item.equipped
                            ? 'bg-terminal/10 border-terminal text-terminal'
                            : 'border-border text-text-dim hover:text-terminal hover:border-terminal'
                    }`}
                >
                    {item.equipped ? 'Equipped' : 'Equip'}
                </button>
                {confirmDelete ? (
                    <button
                        onClick={() => { onRemove(item.id); setConfirmDelete(false); }}
                        className="flex-1 text-[9px] uppercase tracking-wider py-1.5 rounded border border-danger/50 text-danger hover:bg-danger/10 transition-colors"
                    >
                        Confirm?
                    </button>
                ) : (
                    <button
                        onClick={() => setConfirmDelete(true)}
                        className="flex-1 flex items-center justify-center gap-1 text-[9px] uppercase tracking-wider py-1.5 rounded border border-border text-text-dim hover:text-danger hover:border-danger/50 transition-colors"
                    >
                        <Trash2 size={10} /> Delete
                    </button>
                )}
            </div>
        </div>
    );
}

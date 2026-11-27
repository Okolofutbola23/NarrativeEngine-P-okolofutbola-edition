import { Package, Check, X } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { toast } from '../../components/Toast';
import { uid } from '../../utils/uid';
import type { InventoryProposal, InventoryItem, InventoryItemCategory, InventoryProposalKind } from '../../types';
import { ARMOR_AC_MIN, clampArmorAc, deriveArmorAc, normalizeInventoryItem, normalizeLocationTag } from '../../types';

const KIND_TO_CATEGORY: Record<InventoryProposalKind, InventoryItemCategory> = {
    weapon: 'weapon', armor: 'armor', consumable: 'consumable',
    ammo: 'ammo', parts: 'parts', chemical: 'chemical', info: 'info',
    medical: 'medical', tool: 'tool', misc: 'misc', ranged: 'ranged', vehicle: 'vehicle',
};

function buildNotes(description?: string, properties?: string[]): string {
    return [description, properties?.length ? `(${properties.join(', ')})` : ''].filter(Boolean).join(' ');
}

/**
 * Phase 6: GM-proposed inventory change awaiting user confirmation.
 * Renders the amber staging banner above the composer; Apply commits the
 * proposal as a real delta on the inventory ledger, Dismiss drops it.
 */
export function InventoryStagingBar({
    proposal,
    onDone,
}: {
    proposal: InventoryProposal;
    onDone: () => void;
}) {
    const archiveIndex = useAppStore(s => s.archiveIndex);

    const applyInventoryProposal = (p: InventoryProposal) => {
        const store = useAppStore.getState();
        const items = store.inventoryItems ?? [];
        const lastScene = archiveIndex.length > 0 ? archiveIndex[archiveIndex.length - 1].sceneId : '000';

        const findTarget = (locTag?: string) => {
            const locNorm = locTag ? normalizeLocationTag(locTag) : undefined;
            if (locNorm) {
                const matchLoc = items.find(it => it.name.toLowerCase() === p.name.toLowerCase() && normalizeLocationTag(it.locationTag) === locNorm);
                if (matchLoc) return matchLoc;
            }
            return items.find(it => it.name.toLowerCase() === p.name.toLowerCase());
        };

        if (p.op === 'relocate') {
            const target = findTarget(p.fromLocationTag);
            const destLoc = normalizeLocationTag(p.locationTag);
            if (target) {
                store.updateInventoryItem(target.id, { locationTag: destLoc });
                toast.success(`Relocated ${p.name} to ${destLoc}`);
            } else {
                toast.warning(`"${p.name}" not found to relocate`);
            }
        } else if (p.op === 'remove') {
            const target = findTarget(p.fromLocationTag || p.locationTag);
            if (!target) {
                toast.warning(`"${p.name}" not found in inventory`);
            } else {
                const take = p.qty ?? 1;
                const remaining = target.qty - take;
                if (remaining <= 0) {
                    store.removeInventoryItem(target.id);
                    toast.info(`Removed ${p.name} (×${take})`);
                } else {
                    store.updateInventoryItem(target.id, { qty: remaining });
                    toast.info(`Removed ${take} of ${p.name} (${remaining} left)`);
                }
            }
        } else if (p.op === 'equip') {
            const target = findTarget(p.fromLocationTag || p.locationTag);
            if (target) {
                const patch: Partial<InventoryItem> = { equipped: true, locationTag: 'inventory' };
                if (target.category === 'armor' && target.ac === undefined) {
                    patch.ac = deriveArmorAc(target.rarity ?? 'common');
                }
                store.updateInventoryItem(target.id, patch);
                toast.success(`Equipped ${p.name}`);
            } else toast.warning(`"${p.name}" not found to equip`);
        } else if (p.op === 'modify') {
            const target = findTarget(p.fromLocationTag || p.locationTag);
            const patchFields = p.patch ?? {};
            if (!target) {
                toast.warning(`"${p.name}" not found to modify`);
            } else if (Object.keys(patchFields).length === 0) {
                toast.warning(`Nothing to modify on "${p.name}"`);
            } else {
                const patch: Partial<InventoryItem> = {};
                if (patchFields.name) {
                    patch.name = patchFields.name;
                    patch.keywords = patchFields.name.toLowerCase().split(/\s+/).filter(w => w.length > 2);
                }
                const nextCategory = patchFields.kind ? KIND_TO_CATEGORY[patchFields.kind] : target.category;
                if (patchFields.kind) patch.category = nextCategory;
                if (patchFields.quality) patch.rarity = patchFields.quality;
                if (patchFields.qty !== undefined) patch.qty = Math.max(1, Math.floor(patchFields.qty));
                if (patchFields.description !== undefined || patchFields.properties !== undefined) {
                    patch.notes = buildNotes(patchFields.description, patchFields.properties);
                }
                if (patchFields.locationTag) patch.locationTag = normalizeLocationTag(patchFields.locationTag);
                if (patchFields.equip !== undefined) {
                    patch.equipped = patchFields.equip;
                    if (patchFields.equip) patch.locationTag = 'inventory';
                }
                if (nextCategory === 'armor') {
                    if (patchFields.ac !== undefined) patch.ac = clampArmorAc(patchFields.ac);
                    else if (patchFields.quality && target.ac === undefined) patch.ac = deriveArmorAc(patchFields.quality);
                } else if (patchFields.kind) {
                    patch.ac = undefined;
                }
                store.updateInventoryItem(target.id, patch);
                toast.success(`Modified ${p.name}${patchFields.name ? ` → ${patchFields.name}` : ''}`);
            }
        } else {
            const category = KIND_TO_CATEGORY[p.kind] ?? 'misc';
            const newItem: InventoryItem = normalizeInventoryItem({
                id: uid(),
                name: p.name,
                qty: p.qty ?? 1,
                category,
                keywords: p.name.toLowerCase().split(/\s+/).filter(w => w.length > 2),
                equipped: p.equip,
                lastUsedScene: lastScene,
                importance: 5,
                notes: buildNotes(p.description, p.properties),
                locationTag: normalizeLocationTag(p.locationTag),
                ammoCount: p.ammoCount,
                maxAmmo: p.maxAmmo,
                damageDice: p.damageDice,
                damageType: p.damageType,
                ammoType: p.ammoType,
                rarity: p.quality,
                ac: category === 'armor' ? (p.ac ?? deriveArmorAc(p.quality)) : undefined,
            });
            store.addInventoryItem(newItem);
            toast.success(`Added ${p.name}${newItem.qty > 1 ? ` ×${newItem.qty}` : ''}`);
        }
        onDone();
    };

    const qtyLabel = (p: InventoryProposal) => {
        if (p.op === 'grant' && (p.qty ?? 1) > 1) return ` ×${p.qty}`;
        if (p.op === 'remove') return ` (take ${p.qty ?? 1})`;
        if (p.op === 'modify' && p.patch?.qty !== undefined) return ` → qty ${p.patch.qty}`;
        return '';
    };

    return (
        <div className="bg-amber-500/10 border-b border-amber-500/40 px-4 py-2 flex items-center justify-between gap-3">
            <span className="text-amber-400 text-[11px] font-mono flex items-center gap-2 min-w-0">
                <Package size={13} className="shrink-0" />
                <span className="truncate">
                    GM proposes:{' '}
                    <span className="font-bold uppercase">{proposal.op}</span>{' '}
                    <span className="text-text-primary">{proposal.name}{qtyLabel(proposal)}</span>
                    {proposal.op === 'relocate' && (
                        <span className="text-text-dim"> ({proposal.fromLocationTag || 'inventory'} → {proposal.locationTag || 'inventory'})</span>
                    )}
                    {proposal.op === 'modify' && proposal.patch?.name && (
                        <span className="text-text-dim"> → {proposal.patch.name}</span>
                    )}
                    {proposal.op === 'grant' && (
                        <span className="text-text-dim"> ({proposal.quality} {proposal.kind}, tag: {proposal.locationTag || 'inventory'})</span>
                    )}
                    {proposal.op === 'modify' && proposal.patch?.ac !== undefined && proposal.patch.ac > ARMOR_AC_MIN ? (
                        <span className="text-ice"> AC+{proposal.patch.ac}</span>
                    ) : proposal.op !== 'modify' && proposal.ac !== undefined && proposal.ac > ARMOR_AC_MIN && (
                        <span className="text-ice"> AC+{proposal.ac}</span>
                    )}
                </span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
                <button
                    onClick={() => applyInventoryProposal(proposal)}
                    className="flex items-center gap-1 bg-green-900/30 border border-green-600 text-green-400 hover:bg-green-900/50 text-[10px] uppercase tracking-wider px-2 py-1 rounded-sm transition-colors"
                >
                    <Check size={12} /> Apply
                </button>
                <button
                    onClick={onDone}
                    className="flex items-center gap-1 text-text-dim hover:text-text-primary border border-border hover:border-text-dim text-[10px] uppercase tracking-wider px-2 py-1 rounded-sm transition-colors"
                >
                    <X size={12} /> Dismiss
                </button>
            </div>
        </div>
    );
}

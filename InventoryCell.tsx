import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
    Sword, Shield, FlaskConical, Target, Cog, TestTube, FileText,
    Coins, Key, Package, Heart, Wrench, Crosshair, Truck, type LucideIcon,
} from 'lucide-react';
import type { InventoryItem } from '../../types';

const CATEGORY_ICONS: Record<string, LucideIcon> = {
    weapon: Sword, armor: Shield, consumable: FlaskConical, ammo: Target,
    parts: Cog, chemical: TestTube, info: FileText, currency: Coins, key: Key,
    medical: Heart, tool: Wrench, misc: Package, ranged: Crosshair, vehicle: Truck,
};

const CATEGORY_COLORS: Record<string, string> = {
    weapon: 'text-red-400', armor: 'text-blue-400', consumable: 'text-green-400',
    ammo: 'text-orange-400', parts: 'text-gray-400', chemical: 'text-purple-400',
    info: 'text-cyan-400', currency: 'text-yellow-400', key: 'text-amber-400',
    medical: 'text-pink-400', tool: 'text-teal-400', misc: 'text-text-dim',
    ranged: 'text-amber-500', vehicle: 'text-blue-500',
};

export function InventoryCell({
    item,
    isSelected,
    onSelect,
    bulkSelected,
    onToggleSelect,
}: {
    item: InventoryItem;
    isSelected: boolean;
    onSelect: () => void;
    bulkSelected: boolean;
    onToggleSelect: () => void;
}) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: item.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
    };

    const Icon = CATEGORY_ICONS[item.category] ?? Package;
    const iconColor = CATEGORY_COLORS[item.category] ?? 'text-text-dim';

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onClick={(e) => { e.stopPropagation(); onSelect(); }}
            className={`
                relative flex flex-col items-center justify-center
                w-28 h-[76px] rounded cursor-pointer
                border transition-all select-none
                ${isDragging ? 'opacity-40 shadow-lg z-50' : ''}
                ${isSelected
                    ? 'border-terminal ring-1 ring-terminal bg-terminal/5'
                    : 'border-border bg-surface hover:border-terminal/50'
                }
                ${bulkSelected ? 'border-ice ring-1 ring-ice' : ''}
                ${item.equipped ? 'border-l-2 border-l-terminal' : ''}
            `}
            title={`${item.name}${item.qty > 1 ? ` (x${item.qty})` : ''}${item.damageDice ? ` ${item.damageDice}${item.damageType ? ' ' + item.damageType : ''}` : ''}${item.category === 'armor' && item.ac !== undefined ? ` AC+${item.ac}` : ''}${item.category === 'ranged' && item.maxAmmo !== undefined ? ` [${item.ammoCount ?? 0}/${item.maxAmmo}]` : ''}${item.category === 'ammo' && (item.ammoCount !== undefined || item.maxAmmo !== undefined) ? ` [${item.ammoCount ?? 0}/${item.maxAmmo ?? '?'}]` : ''}`}
        >
            <input
                type="checkbox"
                checked={bulkSelected}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={onToggleSelect}
                title="Select for bulk move"
                className="absolute top-0.5 left-0.5 w-3 h-3 accent-ice z-10"
            />
            <Icon size={14} className={`${iconColor} shrink-0`} />
            <span className="text-[9px] text-text-primary text-center leading-tight mt-1 px-1 w-full line-clamp-2 break-words">
                {item.name}
            </span>
            {item.qty > 1 && item.category !== 'ammo' && (
                <span className="text-[8px] text-text-dim/60 font-mono">
                    x{item.qty}
                </span>
            )}
            {item.category === 'ammo' && (
                <>
                    <span className="text-[8px] text-orange-400/80 font-mono">
                        {item.ammoCount ?? 0}/{item.maxAmmo ?? '?'}
                    </span>
                    {item.qty > 1 && (
                        <span className="text-[8px] text-orange-400/60 font-mono ml-1">
                            x{item.qty}
                        </span>
                    )}
                </>
            )}
            {item.damageDice && (
                <span className="text-[8px] text-red-400/80 font-mono">
                    {item.damageDice}
                </span>
            )}
            {item.category === 'armor' && item.ac !== undefined && (
                <span className="text-[8px] text-blue-400/80 font-mono">
                    AC+{item.ac}
                </span>
            )}
            {item.category === 'ranged' && item.maxAmmo !== undefined && (
                <span className="text-[8px] text-amber-400/80 font-mono">
                    {item.ammoCount ?? 0}/{item.maxAmmo}
                </span>
            )}
        </div>
    );
}

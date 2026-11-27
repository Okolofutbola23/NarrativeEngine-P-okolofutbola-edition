/**
 * inventoryParser.ts
 * ------------------
 * Delta-patch parser for structured inventory.
 * Sends recent history + current inventory JSON to the LLM.
 * Expects back a JSON array of operations which are applied locally.
 */

import type { ChatMessage, ProviderConfig, EndpointConfig, InventoryItem, InventoryItemCategory } from '../../types';
import { normalizeLocationTag, normalizeInventoryItem } from '../../types';
import { llmCall } from '../../utils/llmCall';
import { AI_CALL_TIMEOUT_MS } from '../../services/llm/timeouts';
import type { ModelRequest, ModelResponse } from '../../services/turn/hostFacade';

export type InventoryOp =
    | { action: 'add'; name: string; qty: number; category?: string; keywords?: string[]; notes?: string; locationTag?: string; ammoCount?: number; maxAmmo?: number; damageDice?: string; damageType?: string; ammoType?: string; ac?: number }
    | { action: 'remove'; id: string; locationTag?: string }
    | { action: 'update'; id: string; changes: Partial<Pick<InventoryItem, 'name' | 'qty' | 'category' | 'keywords' | 'notes' | 'locationTag' | 'equipped' | 'ammoCount' | 'maxAmmo' | 'damageDice' | 'damageType' | 'ammoType' | 'ac'>> }
    | { action: 'relocate'; id: string; locationTag: string }
    | { action: 'consume'; id: string; qty: number; locationTag?: string } // decrement qty, remove if hits 0
    | { action: 'equip'; id: string }
    | { action: 'unequip'; id: string }
    | { action: 'use-ammo'; id: string; count: number }
    | { action: 'reload'; id: string }
    | { action: 'consume-ammo-pack'; id: string; count: number };

function buildInventoryJson(items: InventoryItem[]): string {
    if (items.length === 0) return '(empty)';
    return items.map(i => {
        const base = `{"id":"${i.id}","name":"${i.name}","qty":${i.qty},"cat":"${i.category}","eq":${i.equipped},"loc":"${normalizeLocationTag(i.locationTag)}"`;
        const extras: string[] = [];
        if (i.ammoCount !== undefined || i.maxAmmo !== undefined) {
            const ammo = i.ammoCount ?? 0;
            const max = i.maxAmmo !== undefined ? `,"max":${i.maxAmmo}` : '';
            extras.push(`"ammo":${ammo}${max}`);
        }
        if (i.damageDice) extras.push(`"dmg":"${i.damageDice}"`);
        if (i.damageType) extras.push(`"dmgType":"${i.damageType}"`);
        if (i.ammoType) extras.push(`"caliber":"${i.ammoType}"`);
        if (i.category === 'armor' && i.ac !== undefined) extras.push(`"ac":${i.ac}`);
        if (extras.length === 0) return base;
        return `${base},${extras.join(',')}`;
    }).join('\n');
}

export async function scanInventory(
    provider: ProviderConfig | EndpointConfig | undefined,
    messages: ChatMessage[],
    currentItems: InventoryItem[],
    modelCall?: (request: ModelRequest) => Promise<ModelResponse>
): Promise<InventoryItem[]> {
    const recentMessages = messages.slice(-15);
    if (recentMessages.length === 0) return currentItems;

    const turns = recentMessages
        .map((m) => `[${m.role.toUpperCase()}]: ${m.content}`)
        .join('\n\n');

    const prompt = `You are an AI inventory manager for an RPG. Review the recent chat and inventory below.\nIdentify items gained, lost, consumed, relocated/moved, equipped, or unequipped.\nItems carry a "loc" (locationTag, e.g. "inventory", "player base", "mom's house"). Default location is "inventory".\nFor ranged weapons, track ammoCount (current rounds in magazine) and maxAmmo (capacity).\nFor ammo packs, track ammoCount (rounds remaining in the pack) and maxAmmo (total rounds the pack started with); pack qty is the number of identical packs.\nFor weapons and ranged items, track damageDice (e.g. "2d6+5") and damageType (e.g. "slash", "pierce", "bash", "bullet", "fire").\nFor armor, track "ac" (the AC bonus, 0-20). Keep it on add/update and never drop it when editing an armor item.\nWhen a weapon's damage is mentioned in chat (e.g. "the sword deals 2d6+3 slashing"), update the item.\n\n=== CURRENT INVENTORY ===\n${buildInventoryJson(currentItems)}\n\nCategories: weapon, armor, consumable, ammo, ranged, vehicle, parts, chemical, info, medical, tool, key, currency, misc\nDamage types: slash, pierce, bash, bullet, fire, acid, electric\n\n=== RECENT CHAT HISTORY ===\n${turns}\n\n=== INSTRUCTIONS ===\nReturn ONLY a valid JSON array of operations. No other text.\nEach operation is an object with an "action" field.\n\nActions:\n- add: {action:"add", name:"Torch", qty:3, category:"misc", keywords:["fire","light"], locationTag:"inventory"}\n- add: {action:"add", name:"AK-47", qty:1, category:"ranged", keywords:["rifle","automatic"], ammoCount:30, maxAmmo:30, damageDice:"2d6+5", damageType:"bullet", locationTag:"inventory"}\n- add: {action:"add", name:"Iron Sword", qty:1, category:"weapon", keywords:["melee","slashing"], damageDice:"1d8+3", damageType:"slash", locationTag:"inventory"}\n- add: {action:"add", name:"9mm Rounds", qty:1, category:"ammo", keywords:["bullet","ammo"], ammoCount:20, maxAmmo:20, locationTag:"inventory"}\n- add: {action:"add", name:"SUV", qty:1, category:"vehicle", keywords:["car","transport"], locationTag:"player base"}\n- relocate: {action:"relocate", id:"ITEM_ID_HERE", locationTag:"player base"}\n- remove: {action:"remove", id:"ITEM_ID_HERE"}\n- update: {action:"update", id:"ITEM_ID_HERE", changes:{qty:2, locationTag:"player base"}}\n- update: {action:"update", id:"ITEM_ID_HERE", changes:{damageDice:"2d8+4", damageType:"pierce"}}\n- consume: {action:"consume", id:"ITEM_ID_HERE", qty:1}\n- equip: {action:"equip", id:"ITEM_ID_HERE"}\n- unequip: {action:"unequip", id:"ITEM_ID_HERE"}\n- use-ammo: {action:"use-ammo", id:"ITEM_ID_HERE", count:3} (ranged weapons only — decrements ammoCount by count)\n- reload: {action:"reload", id:"ITEM_ID_HERE"} (ranged weapons only — sets ammoCount = maxAmmo)\n- consume-ammo-pack: {action:"consume-ammo-pack", id:"ITEM_ID_HERE", count:20} (ammo packs only — decrements ammoCount by count)\n\nDetect damage mentions: "the sword deals 2d6+3 slash", "AK does 2d6+5 bullet", "weapon damage 1d8+2 pierce" → update with damageDice and damageType.\nDetect ammo usage: "fires", "shoots", "discharges", "opens fire", "pulls trigger", "fires a burst" → use-ammo with the number of rounds mentioned (default 1 if not specified).\nDetect reload: "reload", "loads magazine", "inserts rounds", "tops off", "changes magazine" → reload on the ranged weapon AND consume-ammo-pack on the matching ammo pack (match by caliber keyword like "9mm" or ".38"; count = how many rounds were loaded, if stated, else default to maxAmmo).\n\nIf nothing changed, return: []`;

    try {
        const result = modelCall
            ? (await modelCall({ prompt, priority: 'low', trackingLabel: 'inventory-scan', timeoutMs: AI_CALL_TIMEOUT_MS })).content
            : provider
                ? await llmCall(provider, prompt, { priority: 'low', trackingLabel: 'inventory-scan', timeoutMs: AI_CALL_TIMEOUT_MS })
                : '';
        let text = result;
        const md = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
        if (md) text = md[1];
        const arrMatch = text.match(/\[[\s\S]*\]/);
        const arr = arrMatch ? JSON.parse(arrMatch[0]) : [];
        if (!Array.isArray(arr)) return currentItems;
        return applyOps(currentItems, arr);
    } catch (e) {
        console.error('[InventoryParser]', e);
        return currentItems;
    }
}

export function applyOps(items: InventoryItem[], ops: InventoryOp[]): InventoryItem[] {
    const next = items.map(it => normalizeInventoryItem(it));
    const sceneId = String(Date.now());

    function findById(id: string) {
        const idx = next.findIndex(it => it.id === id);
        return idx !== -1 ? { idx, item: next[idx] } : undefined;
    }

    for (const op of ops) {
        if (op.action === 'add') {
            const targetLoc = normalizeLocationTag(op.locationTag);
            // Check if item with same name AND same locationTag already exists — merge instead of duplicate
            const existing = next.find(
                it => it.name.toLowerCase() === op.name.toLowerCase() && normalizeLocationTag(it.locationTag) === targetLoc
            );
            if (existing) {
                existing.qty += op.qty || 1;
            } else {
                next.push(normalizeInventoryItem({
                    id: `inv_${sceneId}_${Math.random().toString(36).slice(2, 7)}`,
                    name: op.name,
                    qty: op.qty || 1,
                    category: (op.category as InventoryItemCategory) || 'misc',
                    keywords: op.keywords || op.name.toLowerCase().split(/\s+/).filter(w => w.length > 2),
                    equipped: false,
                    lastUsedScene: sceneId,
                    importance: 5,
                    notes: op.notes || '',
                    locationTag: targetLoc,
                    ammoCount: op.ammoCount,
                    maxAmmo: op.maxAmmo,
                    damageDice: op.damageDice,
                    damageType: op.damageType,
                    ammoType: op.ammoType,
                    ac: op.ac,
                }));
            }
        } else if (op.action === 'relocate') {
            const f = findById(op.id);
            if (f) {
                f.item.locationTag = normalizeLocationTag(op.locationTag);
                f.item.lastUsedScene = sceneId;
            }
        } else if (op.action === 'remove') {
            const idx = next.findIndex(it => it.id === op.id);
            if (idx !== -1) next.splice(idx, 1);
        } else if (op.action === 'update') {
            const f = findById(op.id);
            if (!f) continue;
            if (op.changes.name !== undefined) f.item.name = op.changes.name;
            if (op.changes.qty !== undefined) f.item.qty = Math.max(0, op.changes.qty);
            if (op.changes.category !== undefined) f.item.category = op.changes.category as InventoryItemCategory;
            if (op.changes.keywords !== undefined) f.item.keywords = op.changes.keywords;
            if (op.changes.notes !== undefined) f.item.notes = op.changes.notes;
            if (op.changes.locationTag !== undefined) f.item.locationTag = normalizeLocationTag(op.changes.locationTag);
            if (op.changes.equipped !== undefined) f.item.equipped = Boolean(op.changes.equipped);
            if (op.changes.ammoCount !== undefined) f.item.ammoCount = op.changes.ammoCount;
            if (op.changes.maxAmmo !== undefined) f.item.maxAmmo = op.changes.maxAmmo;
            if (op.changes.damageDice !== undefined) f.item.damageDice = op.changes.damageDice;
            if (op.changes.damageType !== undefined) f.item.damageType = op.changes.damageType;
            if (op.changes.ammoType !== undefined) f.item.ammoType = op.changes.ammoType;
            if (op.changes.ac !== undefined) f.item.ac = op.changes.ac;
        } else if (op.action === 'consume-ammo-pack') {
            const f = findById(op.id);
            if (f && f.item.category === 'ammo' && f.item.ammoCount !== undefined) {
                f.item.ammoCount = Math.max(0, f.item.ammoCount - op.count);
                f.item.lastUsedScene = sceneId;
            }
        } else if (op.action === 'consume') {
            const f = findById(op.id);
            if (!f) continue;
            f.item.qty -= op.qty;
            f.item.lastUsedScene = sceneId;
            if (f.item.qty <= 0) {
                next.splice(f.idx, 1);
            }
        } else if (op.action === 'equip') {
            const f = findById(op.id);
            if (f) {
                f.item.equipped = true;
                f.item.locationTag = 'inventory';
                f.item.lastUsedScene = sceneId;
            }
        } else if (op.action === 'unequip') {
            const f = findById(op.id);
            if (f) f.item.equipped = false;
        } else if (op.action === 'use-ammo') {
            const f = findById(op.id);
            if (f && f.item.category === 'ranged' && f.item.ammoCount !== undefined) {
                f.item.ammoCount = Math.max(0, f.item.ammoCount - op.count);
                f.item.lastUsedScene = sceneId;
            }
        } else if (op.action === 'reload') {
            const f = findById(op.id);
            if (f && f.item.category === 'ranged' && f.item.maxAmmo !== undefined) {
                f.item.ammoCount = f.item.maxAmmo;
                f.item.lastUsedScene = sceneId;
            }
        }
    }

    return next.map(normalizeInventoryItem);
}

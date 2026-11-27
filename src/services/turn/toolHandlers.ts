import type { GameContext, LoreChunk, DiceSystemConfig, DieType, InventoryProposal, InventoryProposalPatch, ItemQuality, LocationEntry, FactionEntry, NPCEntry, QuestSuggestion, QuestRewards, QuestRewardItem, InventoryItemCategory } from '../../types';
import { INVENTORY_PROPOSAL_KINDS, ARMOR_AC_MIN, ARMOR_AC_MAX, clampArmorAc, deriveArmorAc } from '../../types';
import { searchLoreByQuery } from '../lore/loreRetriever';
import { locationLine, searchLocationsByQuery } from '../location/locationSearch';
import { uid } from '../../utils/uid';
import { sanitizeModelSlug } from '../quest/questId';
import { mapTier } from '../engine/diceTier';

// ── Constants ─────────────────────────────────────────────────────────
const MAX_NOTEBOOK_OPS = 5;
const MAX_NOTEBOOK_NOTES = 50;
/** One propose_inventory_change call may stage up to this many items at once. */
const MAX_PROPOSALS_PER_CALL = 5;

// ── Types ─────────────────────────────────────────────────────────────

export type ToolContext = {
    loreChunks: LoreChunk[];
    notebook: GameContext['notebook'];
    /** Structured place ledger — the second knowledge source `query_campaign_lore`
     *  searches. Queried INDEPENDENTLY of the lore chunks (never gated on an
     *  empty lore result). */
    locationLedger?: LocationEntry[];
    /** Structured faction ledger — optional third source. */
    factionLedger?: FactionEntry[];
    /** NPC ledger — optional fourth source. */
    npcLedger?: NPCEntry[];
    /** Optional source allowlist: 'lore' | 'locations' | 'npcs' | 'factions'.
     *  Absent = all available sources. */
    sources?: string[];
};

export type LoreHandlerResult = {
    toolResult: string;
};

export type QuestHandlerResult = {
    toolResult: string;
    questSuggestion: QuestSuggestion;
};

export type NotebookHandlerResult = {
    toolResult: string;
    updatedNotebook: GameContext['notebook'];
};

export type DiceHandlerResult = {
    toolResult: string;
};

export type ProposeInventoryHandlerResult = {
    toolResult: string;
    /** All proposals staged by this call (batch `items[]` or a single object). */
    proposals: InventoryProposal[];
    /** Compatibility alias for the first staged proposal. Undefined when the
     *  call was rejected and nothing was staged. */
    proposal?: InventoryProposal;
};

// ── Tool Definitions (JSON schemas for LLM tools array) ───────────────

const BASE_TOOLS = [
    {
        type: 'function' as const,
        function: {
            name: 'query_campaign_lore',
            description: 'Search the Game Master notes for specific lore, rules, characters, or locations. Do NOT call this sequentially or spam it. If no relevant lore is found, immediately proceed with the narrative response. IMPORTANT: You MUST use the standard JSON tool call format. NEVER output raw XML <|DSML|> tags in your response text.',
            parameters: {
                type: 'object' as const,
                properties: { query: { type: 'string' as const, description: 'The specific search query' } },
                required: ['query'],
            },
        },
    },
    {
        type: 'function' as const,
        function: {
            name: 'update_scene_notebook',
            description: 'Update the scene notebook for tracking temporary state — timers, NPC positions, environmental conditions, combat state. Actions: add (create note), remove (delete by text match), clear (wipe all). Max 50 notes, max 5 actions per call. Use sparingly — only for volatile scene state that changes within a scene.',
            parameters: {
                type: 'object' as const,
                properties: {
                    actions: {
                        type: 'array' as const,
                        items: {
                            type: 'object' as const,
                            properties: {
                                op: { type: 'string' as const, enum: ['add', 'remove', 'clear'] },
                                text: { type: 'string' as const, description: 'Note text (ignored for clear op)' },
                            },
                            required: ['op'],
                        },
                        description: 'Array of notebook actions to perform (max 5)',
                        maxItems: 5,
                    },
                },
                required: ['actions'],
            },
        },
    },
] as const;

const ROLL_DICE_TOOL = {
    type: 'function' as const,
    function: {
        name: 'roll_dice',
        description:
            "Roll dice when the player attempts an action with an uncertain outcome — combat hits, ability/skill checks, saves, contested actions. Do NOT call for descriptive moments, dialogue, or trivial actions. Mundane actions resolve as plain success without a roll.\n\n" +
            "Call roll_dice BEFORE narrating the outcome, then use the returned `tier` to shape the narrative.\n\n" +
            "Trigger: Player attempts an action with an uncertain outcome — combat hits, skill checks, saves, contested actions.\n" +
            "1. Identify core intent of the player's action.\n" +
            "2. If the outcome depends on chance, CALL `roll_dice` BEFORE narrating. Do NOT narrate the outcome first.\n" +
            "   - `dice`: use the die type appropriate to the category (e.g. Combat→d20, Social→d6, Perception→d6). Use `NdM` form (e.g. 2d6, 1d100). Optionally add `+N` or `-N` modifier.\n" +
            "   - `reason`: short label (e.g. \"Stealth check vs guard\", \"Longsword attack\")\n" +
            "   - `category`: one of Combat / Stealth / Social / Perception / Movement / Knowledge / Mundane (used for d20 tier mapping only)\n" +
            "3. Use the returned `tier` (outcome band label, e.g. Catastrophe / Failure / Success / Triumph / Narrative Boon) to shape the narrative. If no tier is returned (non-d20 rolls without configured bands), interpret the raw `result` per the campaign's Action Resolution rules.\n" +
            "4. Do NOT call `roll_dice` for descriptive moments, dialogue, or trivial actions.\n\n" +
            "Advantage: if the player explicitly leverages a known weakness or superior tool, call `roll_dice` twice and use the higher result. If explicitly impaired (blinded, wounded, overwhelmed), call twice and use the lower. Otherwise, single roll.\n\n" +
            "Outcome band semantics (when tier is returned):\n" +
            "- Catastrophe: severe unexpected failure, consequences beyond simple loss.\n" +
            "- Failure: fails. Damage, setback, or resource loss.\n" +
            "- Success: succeeds exactly as intended.\n" +
            "- Triumph: succeeds with an unexpected additional benefit.\n" +
            "- Narrative Boon: flawless. Massive strategic or narrative advantage.\n" +
            "Other custom bands: interpret per the campaign's Action Resolution rules.",
        parameters: {
            type: 'object' as const,
            properties: {
                dice:     { type: 'string' as const, description: "Dice expression: '1d20', '2d6', '1d100', '1d4', optionally with '+N' or '-N' modifier. Use the die type matching the action's category." },
                reason:   { type: 'string' as const, description: "Short label, e.g. 'Stealth check vs guard' or 'Longsword attack'" },
                category: { type: 'string' as const, enum: ['Combat','Perception','Stealth','Social','Movement','Knowledge','Mundane'], description: 'Skill category for tier mapping (used for d20 only)' }
            },
            required: ['dice', 'reason']
        }
    }
} as const;

import { normalizeLocationTag } from '../../types';

const PROPOSE_INVENTORY_ITEM_SCHEMA = {
    type: 'object' as const,
    properties: {
        name:            { type: 'string' as const, description: 'Item name. For modify, the name of the EXISTING item to find.' },
        newName:         { type: 'string' as const, description: 'New name for modify (renames the found item). Ignored for other ops.' },
        op:              { type: 'string' as const, enum: ['grant', 'remove', 'equip', 'relocate', 'modify'], description: "Operation. Default 'grant'. 'remove' takes qty copies out of a stack; 'modify' edits an existing item in place." },
        kind:            { type: 'string' as const, enum: [...INVENTORY_PROPOSAL_KINDS], description: "Item kind. Default 'misc'." },
        quality:         { type: 'string' as const, enum: ['common', 'uncommon', 'rare', 'epic', 'legendary'], description: "Rarity/quality tier. Default 'common'. Also drives armor AC when 'ac' is omitted." },
        scalingStat:     { type: 'string' as const, enum: ['PWR', 'SPD', 'WIL'], description: "Scaling stat for weapons. Default 'PWR'." },
        range:           { type: 'string' as const, enum: ['Close', 'Reach', 'Ranged'], description: "Weapon range. Default 'Close'." },
        properties:      { type: 'array' as const, items: { type: 'string' as const }, description: 'Flavor tags, e.g. ["fire","heavy"].' },
        equip:           { type: 'boolean' as const, description: 'Equip on confirm (weapons/armor). Default false.' },
        description:     { type: 'string' as const, description: 'Short flavor text.' },
        qty:             { type: 'number' as const, description: "Stack count (>= 1). grant: copies to add; remove: copies to take out of the stack (default 1, stack is deleted at 0); modify: the new absolute quantity. For ammo this is the number of identical packs/boxes, NOT the rounds per pack — use ammoCount/maxAmmo for that." },
        ac:              { type: 'number' as const, description: `Armor AC bonus, ${ARMOR_AC_MIN}..${ARMOR_AC_MAX}. Only for kind 'armor'. Omit to derive it from quality. Ignored for non-armor.` },
        fromLocationTag: { type: 'string' as const, description: 'Source location tag for relocate/remove/modify lookup (e.g. "player base").' },
        locationTag:     { type: 'string' as const, description: 'Destination/target location tag (e.g. "inventory", "player base"). Default "inventory".' },
        ammoCount:       { type: 'number' as const, description: "Rounds in ONE pack/magazine. Only for kind 'weapon', 'ranged', or 'ammo'. For ammo packs this is rounds remaining in the pack." },
        maxAmmo:         { type: 'number' as const, description: "Magazine/pack capacity. Only for kind 'weapon', 'ranged', or 'ammo'. For ammo packs this is the total rounds the pack started with." },
        damageDice:      { type: 'string' as const, description: "Damage dice, e.g. '2d6'. Only for kind 'weapon', 'ranged', or 'ammo'." },
        damageType:      { type: 'string' as const, description: "Damage type, e.g. 'ballistic'. Only for kind 'weapon', 'ranged', or 'ammo'." },
        ammoType:        { type: 'string' as const, description: "Caliber, e.g. '9mm'. Only for kind 'weapon', 'ranged', or 'ammo'." },
    },
} as const;

const PROPOSE_INVENTORY_TOOL = {
    type: 'function' as const,
    function: {
        name: 'propose_inventory_change',
        description:
            "Propose adding, removing, equipping, relocating, or MODIFYING item(s) in the player's inventory when the fiction materially changes their gear (loot found, a weapon gifted/bought/broken, armor repaired/upgraded, gear stashed at base or retrieved). This only proposes -- the player must confirm before anything changes. Supply EITHER the top-level fields for ONE item (which needs a top-level `name`) OR an `items` array for up to 5 at once; every entry needs its own non-empty `name` and an `op`. " +
            "Operations: grant (add qty copies, default 1), remove (take qty copies OUT of a stack, default 1; the stack is deleted when it reaches 0), equip, relocate (fromLocationTag -> locationTag), modify (edit an existing item in place — supply only the fields that change, e.g. newName, ac, qty, kind, quality, equip, description, locationTag). For modify, `name` identifies the item to find; `newName` renames it. " +
            "Armor items carry an `ac` bonus (0..20) that feeds the character sheet's AC while equipped. You MAY supply `ac` for kind 'armor'; when omitted the engine derives it from `quality` (common 1, uncommon 2, rare 3, epic 4, legendary 5). Never output AC for non-armor. The engine owns HP and weapon bonuses -- never output those. You MAY supply qty, damageDice, damageType, ammoCount, maxAmmo, and ammoType ONLY when kind is 'weapon', 'ranged', or 'ammo' (leave them out otherwise). Default quality to 'common'. Default location tag to 'inventory'. For kind 'ammo', `qty` is the number of packs/boxes in the stack while `ammoCount`/`maxAmmo` track rounds per pack — do not put the round count into `qty`. " +
            "Entries with no name, or an op outside grant/remove/equip/relocate/modify, are REJECTED and listed back to you -- if the result reports status 'rejected' or lists 'rejected' entries, call again with the corrected shape, and do NOT narrate the dropped items as acquired. Never narrate a change as done unless this call reports status 'staged' with count > 0; the player confirms it separately. Do NOT use this to re-add items the player already received or claimed from roll_loot -- those are granted directly with their tags. Use it only for fiction-driven changes outside loot drops (purchased, gifted, broken, upgraded, stashed). You may also call this tool multiple times in one turn.",
        parameters: {
            type: 'object' as const,
            properties: {
                name:            PROPOSE_INVENTORY_ITEM_SCHEMA.properties.name,
                newName:         PROPOSE_INVENTORY_ITEM_SCHEMA.properties.newName,
                op:              PROPOSE_INVENTORY_ITEM_SCHEMA.properties.op,
                kind:            PROPOSE_INVENTORY_ITEM_SCHEMA.properties.kind,
                quality:         PROPOSE_INVENTORY_ITEM_SCHEMA.properties.quality,
                scalingStat:     PROPOSE_INVENTORY_ITEM_SCHEMA.properties.scalingStat,
                range:           PROPOSE_INVENTORY_ITEM_SCHEMA.properties.range,
                properties:      PROPOSE_INVENTORY_ITEM_SCHEMA.properties.properties,
                equip:           PROPOSE_INVENTORY_ITEM_SCHEMA.properties.equip,
                description:     PROPOSE_INVENTORY_ITEM_SCHEMA.properties.description,
                qty:             PROPOSE_INVENTORY_ITEM_SCHEMA.properties.qty,
                ac:              PROPOSE_INVENTORY_ITEM_SCHEMA.properties.ac,
                fromLocationTag: PROPOSE_INVENTORY_ITEM_SCHEMA.properties.fromLocationTag,
                locationTag:     PROPOSE_INVENTORY_ITEM_SCHEMA.properties.locationTag,
                ammoCount:       PROPOSE_INVENTORY_ITEM_SCHEMA.properties.ammoCount,
                maxAmmo:         PROPOSE_INVENTORY_ITEM_SCHEMA.properties.maxAmmo,
                damageDice:      PROPOSE_INVENTORY_ITEM_SCHEMA.properties.damageDice,
                damageType:      PROPOSE_INVENTORY_ITEM_SCHEMA.properties.damageType,
                ammoType:        PROPOSE_INVENTORY_ITEM_SCHEMA.properties.ammoType,
                items: {
                    type: 'array' as const,
                    items: PROPOSE_INVENTORY_ITEM_SCHEMA,
                    description: 'Propose multiple items in one call (max 5). Use instead of the top-level fields.',
                    maxItems: MAX_PROPOSALS_PER_CALL,
                },
            },
        },
    },
} as const;

const CREATE_QUEST_TOOL = {
    type: 'function' as const,
    function: {
        name: 'create_quest',
        description:
            "Record a new quest in real time as it arises in the fiction -- an NPC request, a discovered objective, a bounty. This only suggests -- the player approves before the quest is committed. Supply title (required), optional idSlug, description, giver, objectives (list of short goal strings), and rewards (xp / items list).",
        parameters: {
            type: 'object' as const,
            properties: {
                title:        { type: 'string' as const, description: 'Quest title (required).' },
                idSlug:       { type: 'string' as const, description: "Permanent id: 2-4 lowercase ENGLISH words joined by hyphens, naming the quest's pressure. Becomes the quest id and is quoted back later, so keep it unique and stable. Example: \"debt-collector-sent\". Do not use the title's own words verbatim if they are not English." },
                description:  { type: 'string' as const, description: 'Short description of the quest.' },
                giver:        { type: 'string' as const, description: 'Who gives the quest.' },
                sceneId:      { type: 'string' as const, description: 'Current scene id, if known.' },
                rationale:    { type: 'string' as const, description: 'Why this quest arises now.' },
                objectives:   { type: 'array' as const, items: { type: 'string' as const }, description: 'Objective/task strings (order matters).' },
                isSideQuest:  { type: 'boolean' as const, description: 'True for a side/optional quest.' },
                rewards: {
                    type: 'object' as const,
                    properties: {
                        xp:    { type: 'number' as const, description: 'XP reward, if any.' },
                        items: {
                            type: 'array' as const,
                            items: {
                                type: 'object' as const,
                                properties: {
                                    name:     { type: 'string' as const },
                                    qty:      { type: 'number' as const },
                                    category: { type: 'string' as const, enum: ['weapon','armor','consumable','misc'] as const },
                                },
                                required: ['name'],
                            },
                        },
                        note: { type: 'string' as const, description: 'Free-text reward note.' },
                    },
                },
            },
            required: ['title'],
        },
    },
} as const;

export function getToolDefinitions(opts: { allowDiceTool: boolean }): unknown[] {
    const tools: unknown[] = [...BASE_TOOLS];
    if (opts.allowDiceTool) tools.push(ROLL_DICE_TOOL);
    // propose_inventory_change is combat-independent — always offered.
    tools.push(PROPOSE_INVENTORY_TOOL);
    tools.push(CREATE_QUEST_TOOL);
    return tools;
}

export const TOOL_DEFINITIONS = BASE_TOOLS;

// ── Handlers ──────────────────────────────────────────────────────────

const MAX_LEDGER_PLACES_PER_TOOL = 4;

/** Cheap independent name/alias match for faction + NPC ledgers. */
function matchLedger<T extends { name: string; aliases?: string }>(
    rows: readonly T[],
    query: string,
    cap: number,
): T[] {
    const q = query.toLowerCase().trim();
    if (!q) return [];
    const terms = new Set(q.split(/\s+/).filter(t => t.length > 2));
    const scored: { row: T; score: number }[] = [];
    for (const row of rows) {
        const name = row.name.toLowerCase();
        const aliases = (row.aliases ?? '').toLowerCase();
        let score = 0;
        if (name.includes(q) || q.includes(name)) score += 3;
        for (const term of terms) {
            if (name.includes(term)) score += 2;
            else if (aliases.includes(term)) score += 1;
        }
        if (score > 0) scored.push({ row, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, cap).map(s => s.row);
}

/**
 * Handles `query_campaign_lore` tool calls.
 *
 * Queries MULTIPLE knowledge sources INDEPENDENTLY rather than falling through
 * to the ledgers only when lore came back empty: the shipped locale chunks are
 * English while ledger entries are commonly not, so a lore hit says nothing
 * about whether a place/faction/NPC is recorded. Gating a ledger on an empty
 * lore result is what suppressed the row that actually held the answer.
 * `sources` (optional allowlist) lets a caller narrow the search.
 */
export function handleLoreTool(
    toolArguments: string,
    ctx: ToolContext
): LoreHandlerResult {
    let query = '';
    let sources: string[] | undefined;
    try {
        const parsed = JSON.parse(toolArguments);
        query = typeof parsed?.query === 'string' ? parsed.query : '';
        if (Array.isArray(parsed?.sources)) {
            sources = parsed.sources.filter((s: unknown): s is string => typeof s === 'string');
        }
    } catch {
        // Malformed JSON (e.g. duplicate tool calls concatenated). Fall back to
        // regex extraction of the first "query" value.
        const match = toolArguments.match(/"query"\s*:\s*"([^"]+)"/);
        if (match) query = match[1];
    }

    const sections: string[] = [];
    const wants = (name: string) => !sources || sources.length === 0 || sources.includes(name);

    if (query) {
        if (wants('lore')) {
            const found = searchLoreByQuery(ctx.loreChunks, query);
            if (found.length > 0) {
                sections.push(found.map(c => `### ${c.header}\n${c.content}`).join('\n\n'));
            }
        }

        if (wants('locations')) {
            const ledger = ctx.locationLedger ?? [];
            const places = searchLocationsByQuery(ledger, query, MAX_LEDGER_PLACES_PER_TOOL);
            if (places.length > 0) {
                const body = places.map(place => {
                    const details = locationLine(place, ledger);
                    return `### ${place.name}\n${details || '(no description recorded)'}`;
                }).join('\n\n');
                sections.push(`[LOCATION LEDGER — matches]\n${body}\n[END LOCATION LEDGER]`);
            }
        }

        if (wants('factions') && ctx.factionLedger?.length) {
            const hits = matchLedger(ctx.factionLedger, query, MAX_LEDGER_PLACES_PER_TOOL);
            if (hits.length > 0) {
                const body = hits.map(f =>
                    `### ${f.name}\n${[f.description, f.storyRelevance, f.goals?.short, f.headquarters].filter(Boolean).join(' · ') || '(no description recorded)'}`
                ).join('\n\n');
                sections.push(`[FACTION LEDGER — matches]\n${body}\n[END FACTION LEDGER]`);
            }
        }

        if (wants('npcs') && ctx.npcLedger?.length) {
            const hits = matchLedger(ctx.npcLedger, query, MAX_LEDGER_PLACES_PER_TOOL);
            if (hits.length > 0) {
                const body = hits.map(n =>
                    `### ${n.name}\n${[n.faction, n.disposition, n.storyRelevance, n.goals].filter(Boolean).join(' · ') || '(no description recorded)'}`
                ).join('\n\n');
                sections.push(`[NPC LEDGER — matches]\n${body}\n[END NPC LEDGER]`);
            }
        }
    }

    return { toolResult: sections.length > 0 ? sections.join('\n\n') : 'No relevant lore found.' };
}

/**
 * Handles `update_scene_notebook` tool calls.
 * Returns the tool result string and mutated notebook — caller handles payload/message dispatch.
 */
export function handleNotebookTool(
    toolArguments: string,
    ctx: ToolContext
): NotebookHandlerResult {
    let notebookActions: { op: string; text?: string }[] = [];
    try { notebookActions = JSON.parse(toolArguments).actions || []; } catch { /* Ignore */ }

    const currentNotebook = [...(ctx.notebook ?? [])];
    let opsCount = 0;

    for (const action of notebookActions) {
        if (opsCount >= MAX_NOTEBOOK_OPS) break;
        if (action.op === 'add' && action.text && currentNotebook.length < MAX_NOTEBOOK_NOTES) {
            currentNotebook.push({ id: uid(), text: action.text.trim(), timestamp: Date.now() });
        } else if (action.op === 'remove' && action.text) {
            const searchLower = action.text.toLowerCase().trim();
            const idx = currentNotebook.findIndex(n => n.text.toLowerCase().includes(searchLower));
            if (idx !== -1) currentNotebook.splice(idx, 1);
        } else if (action.op === 'clear') {
            currentNotebook.length = 0;
        }
        opsCount++;
    }

    const toolResult = `Notebook updated. ${currentNotebook.length} notes active.`;
    console.log(`[Notebook] Updated: ${currentNotebook.length} notes active (${opsCount} ops)`);

    return { toolResult, updatedNotebook: currentNotebook };
}

const VALID_OPS = new Set<string>(['grant', 'remove', 'equip', 'relocate', 'modify']);
const VALID_KINDS = new Set<string>(INVENTORY_PROPOSAL_KINDS);
const VALID_QUALITIES = new Set<string>(['common', 'uncommon', 'rare', 'epic', 'legendary']);
const VALID_SCALING_STATS = new Set<string>(['PWR', 'SPD', 'WIL']);
const VALID_RANGES = new Set<string>(['Close', 'Reach', 'Ranged']);

type ProposalParse =
    | { ok: true; proposal: InventoryProposal }
    | { ok: false; reason: string };

/** Parse one proposal entry. Returns a reason on rejection rather than null,
 *  because the model can only correct itself if the tool tells it which field
 *  was wrong — a silent drop is indistinguishable from a staged proposal. */
function parseProposalArgs(raw: unknown): ProposalParse {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'not an object' };
    const args = raw as Record<string, unknown>;

    const name = typeof args.name === 'string' ? args.name.trim() : '';
    if (!name) return { ok: false, reason: 'missing "name"' };

    const rawOp = typeof args.op === 'string' ? args.op.trim() : '';
    if (rawOp && !VALID_OPS.has(rawOp)) {
        return { ok: false, reason: `"op":"${rawOp}" is not one of grant/remove/equip/relocate/modify` };
    }
    const op: InventoryProposal['op'] = VALID_OPS.has(rawOp) ? (rawOp as InventoryProposal['op']) : 'grant';

    const rawKind = typeof args.kind === 'string' ? args.kind : '';
    const kind: InventoryProposal['kind'] = VALID_KINDS.has(rawKind) ? (rawKind as InventoryProposal['kind']) : 'misc';

    const rawQuality = typeof args.quality === 'string' ? args.quality : '';
    const quality: InventoryProposal['quality'] = VALID_QUALITIES.has(rawQuality) ? (rawQuality as InventoryProposal['quality']) : 'common';

    const rawScalingStat = typeof args.scalingStat === 'string' ? args.scalingStat : '';
    const scalingStat: InventoryProposal['scalingStat'] = VALID_SCALING_STATS.has(rawScalingStat) ? (rawScalingStat as InventoryProposal['scalingStat']) : 'PWR';

    const rawRange = typeof args.range === 'string' ? args.range : '';
    const range: InventoryProposal['range'] = VALID_RANGES.has(rawRange) ? (rawRange as InventoryProposal['range']) : 'Close';

    let properties: string[] = [];
    if (Array.isArray(args.properties)) {
        properties = args.properties.filter((p: unknown): p is string => typeof p === 'string').map(p => p.trim()).filter(Boolean);
    }

    const equip = typeof args.equip === 'boolean' ? args.equip : false;
    const description = typeof args.description === 'string' ? args.description : '';

    const hasOwn = (key: string) => Object.prototype.hasOwnProperty.call(args, key);

    // `remove` without qty takes exactly one copy out of the stack; `grant`
    // without qty adds one. `modify` leaves qty untouched when it is absent —
    // it is the NEW ABSOLUTE quantity, not a delta, so a default would be a
    // silent overwrite of the player's stack.
    let qty = typeof args.qty === 'number' && Number.isFinite(args.qty)
        ? Math.max(1, Math.floor(args.qty))
        : undefined;
    if (op === 'remove' && qty === undefined) qty = 1;
    if (op === 'grant' && qty === undefined) qty = 1;

    // AC is the single number the GM may supply. It is an armor-only bonus on
    // top of the sheet's baseAC; when omitted the engine derives it from rarity.
    // A GM-supplied value is clamped so a hallucination cannot produce AC 999.
    const rawAc = typeof args.ac === 'number' && Number.isFinite(args.ac) ? args.ac : undefined;
    let ac: number | undefined;
    if (kind === 'armor') {
        ac = rawAc !== undefined ? clampArmorAc(rawAc) : deriveArmorAc(quality as ItemQuality);
    }

    const newName = typeof args.newName === 'string' && args.newName.trim() ? args.newName.trim() : undefined;

    const fromLocationTag = typeof args.fromLocationTag === 'string' && args.fromLocationTag.trim()
        ? normalizeLocationTag(args.fromLocationTag)
        : undefined;

    const locationTag = typeof args.locationTag === 'string' && args.locationTag.trim()
        ? normalizeLocationTag(args.locationTag)
        : 'inventory';

    let patch: InventoryProposalPatch | undefined;
    if (op === 'modify') {
        const p: InventoryProposalPatch = {};
        if (newName) p.name = newName;
        if (hasOwn('kind')) p.kind = kind;
        if (hasOwn('quality')) p.quality = quality;
        if (hasOwn('scalingStat')) p.scalingStat = scalingStat;
        if (hasOwn('range')) p.range = range;
        if (hasOwn('properties')) p.properties = properties;
        if (hasOwn('description')) p.description = description;
        if (hasOwn('equip')) p.equip = equip;
        if (hasOwn('qty')) p.qty = Math.max(1, Math.floor(Number(args.qty)) || 1);
        if (hasOwn('ac')) p.ac = rawAc !== undefined ? clampArmorAc(rawAc) : deriveArmorAc(quality as ItemQuality);
        if (hasOwn('locationTag')) p.locationTag = locationTag;
        patch = p;
    }

    const ammoCount = typeof args.ammoCount === 'number' && Number.isFinite(args.ammoCount) ? args.ammoCount : undefined;
    const maxAmmo = typeof args.maxAmmo === 'number' && Number.isFinite(args.maxAmmo) ? args.maxAmmo : undefined;
    const damageDice = typeof args.damageDice === 'string' && args.damageDice.trim() ? args.damageDice.trim() : undefined;
    const damageType = typeof args.damageType === 'string' && args.damageType.trim() ? args.damageType.trim() : undefined;
    const ammoType = typeof args.ammoType === 'string' && args.ammoType.trim() ? args.ammoType.trim() : undefined;

    return {
        ok: true,
        proposal: {
            name, op, kind, quality, scalingStat, range, properties, equip, description,
            fromLocationTag, locationTag,
            qty, ammoCount, maxAmmo, damageDice, damageType, ammoType,
            ac, patch,
        },
    };
}

/** Shape hint the model gets back when it staged nothing, so it can retry. */
const PROPOSE_SHAPE_ERROR =
    'Nothing was staged. Provide EITHER a top-level "name" for a single item, OR an "items" array of up to ' +
    `${MAX_PROPOSALS_PER_CALL} objects. Every entry needs a non-empty "name" and an "op" of grant / remove / equip / relocate / modify. ` +
    'Do not narrate the change as done until this call reports status "staged" with count > 0 — the player must confirm it first.';

/**
 * Handles `propose_inventory_change` tool calls. Pure parsing + clamping — no LLM
 * call, no mutation. Returns every normalized {@link InventoryProposal} for the
 * caller to stage for user confirmation. Accepts either a single top-level item
 * or an `items` array (batch); malformed entries are rejected with a reason the
 * model can act on instead of silently becoming "Unknown Item" rows.
 */
export function handleProposeInventoryTool(
    toolArguments: string
): ProposeInventoryHandlerResult {
    let args: Record<string, unknown> = {};
    let parsedJson = true;
    try { args = JSON.parse(toolArguments); } catch { parsedJson = false; }

    if (!parsedJson || args === null || typeof args !== 'object' || Array.isArray(args)) {
        return { toolResult: JSON.stringify({ status: 'rejected', count: 0, items: [], error: PROPOSE_SHAPE_ERROR }), proposals: [] };
    }

    const rejected: { index: number; reason: string }[] = [];
    const proposals: InventoryProposal[] = [];

    const collect = (raw: unknown, index: number) => {
        if (proposals.length >= MAX_PROPOSALS_PER_CALL) {
            rejected.push({ index, reason: `over the ${MAX_PROPOSALS_PER_CALL}-item cap` });
            return;
        }
        const parsed = parseProposalArgs(raw);
        if (parsed.ok) proposals.push(parsed.proposal);
        else rejected.push({ index, reason: parsed.reason });
    };

    if (Array.isArray(args.items)) {
        if (args.items.length === 0) rejected.push({ index: -1, reason: '"items" was an empty array' });
        for (let i = 0; i < args.items.length; i++) collect(args.items[i], i);
    } else if (args.items !== undefined) {
        rejected.push({ index: -1, reason: '"items" must be an array of objects' });
    } else {
        collect(args, 0);
    }

    if (proposals.length === 0) {
        return {
            toolResult: JSON.stringify({
                status: 'rejected',
                count: 0,
                items: [],
                rejected,
                error: PROPOSE_SHAPE_ERROR,
            }),
            proposals,
        };
    }

    return {
        toolResult: JSON.stringify({
            status: 'staged',
            count: proposals.length,
            items: proposals.map(p => ({
                name: p.name, op: p.op, kind: p.kind, qty: p.qty ?? 1,
                ...(p.ac !== undefined ? { ac: p.ac } : {}),
                ...(p.patch?.name ? { newName: p.patch.name } : {}),
                ...(p.op === 'modify' ? { modifiedFields: Object.keys(p.patch ?? {}) } : {}),
            })),
            ...(rejected.length > 0 ? { rejected } : {}),
            ...(rejected.length > 0 ? { note: 'Some entries were dropped — see "rejected". Narrate ONLY the items listed in "items".' } : {}),
            more: true,
        }),
        proposals,
        proposal: proposals[0],
    };
}

const VALID_REWARD_CATEGORIES: readonly InventoryItemCategory[] = [
    'weapon', 'armor', 'consumable', 'currency', 'key', 'parts', 'chemical',
    'info', 'ammo', 'medical', 'tool', 'misc', 'equipped', 'ranged',
];
const VALID_REWARD_CATEGORIES_SET = new Set<string>(VALID_REWARD_CATEGORIES);
const isInventoryItemCategory = (value: string): value is InventoryItemCategory =>
    VALID_REWARD_CATEGORIES_SET.has(value);

/** Handles `create_quest` tool calls. Pure parsing — returns a normalized
 *  suggestion for the caller to stage for player approval (never mutates). */
export function handleCreateQuestTool(
    toolArguments: string
): QuestHandlerResult {
    let args: Record<string, unknown> = {};
    try { args = JSON.parse(toolArguments); } catch { /* ignore */ }

    const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : 'Untitled Quest';

    let objectives: string[] = [];
    if (Array.isArray(args.objectives)) {
        objectives = args.objectives.filter((o: unknown): o is string => typeof o === 'string').map(o => o.trim()).filter(Boolean);
    }

    let rewards: QuestRewards | undefined;
    if (args.rewards && typeof args.rewards === 'object') {
        const r = args.rewards as Record<string, unknown>;
        const parsed: QuestRewards = {};
        if (typeof r.xp === 'number') parsed.xp = r.xp;
        if (Array.isArray(r.items)) {
            const items = r.items
                .filter((x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object')
                .map((x): QuestRewardItem => {
                    const rawName = typeof x.name === 'string' ? x.name.trim() : '';
                    const rawCategory = typeof x.category === 'string' ? x.category : '';
                    return {
                        name: rawName || 'Unknown Item',
                        qty: typeof x.qty === 'number' ? Math.max(1, Math.floor(x.qty) || 1) : undefined,
                        category: isInventoryItemCategory(rawCategory) ? rawCategory : 'misc',
                    };
                });
            if (items.length > 0) parsed.items = items;
        }
        if (typeof r.note === 'string' && r.note.trim()) parsed.note = r.note.trim();
        if (Object.keys(parsed).length > 0) rewards = parsed;
    }

    const suggestion: QuestSuggestion = {
        id: uid(),
        kind: 'new',
        title,
        idSlug: sanitizeModelSlug(args.idSlug),
        description: typeof args.description === 'string' && args.description.trim() ? args.description.trim() : undefined,
        giver: typeof args.giver === 'string' && args.giver.trim() ? args.giver.trim() : undefined,
        sceneId: typeof args.sceneId === 'string' && args.sceneId.trim() ? args.sceneId.trim() : undefined,
        rationale: typeof args.rationale === 'string' && args.rationale.trim() ? args.rationale.trim() : undefined,
        objectives,
        isSideQuest: typeof args.isSideQuest === 'boolean' ? args.isSideQuest : undefined,
        rewards,
        firstSeen: Date.now(),
    };

    return {
        toolResult: JSON.stringify({ status: 'suggested', title, objectives: objectives.length }),
        questSuggestion: suggestion,
    };
}

function parseAndRoll(expr: string): { total: number; breakdown: string; sides: number; count: number } {
    const match = expr.trim().toLowerCase().match(/^(\d+)d(\d+)([+-]\d+)?$/);
    if (!match) {
        // Fallback: d20 single roll (legacy default)
        const single = Math.floor(Math.random() * 20) + 1;
        return { total: single, breakdown: `${single}`, sides: 20, count: 1 };
    }
    const count = Math.min(parseInt(match[1], 10), 100);
    const sides = parseInt(match[2], 10);
    const modifier = match[3] ? parseInt(match[3], 10) : 0;
    const rolls: number[] = [];
    for (let i = 0; i < count; i++) rolls.push(Math.floor(Math.random() * sides) + 1);
    const sum = rolls.reduce((a, b) => a + b, 0);
    const total = sum + modifier;
    const breakdown = modifier !== 0 ? `[${rolls.join('+')}]${modifier > 0 ? '+' : ''}${modifier} = ${total}` : `[${rolls.join('+')}] = ${total}`;
    return { total, breakdown, sides, count };
}

export function handleDiceTool(
    toolArguments: string,
    ctx: { diceSystem?: DiceSystemConfig | null }
): DiceHandlerResult {
    let args: { dice?: string; reason?: string; category?: string } = {};
    try { args = JSON.parse(toolArguments); } catch { /* ignore */ }

    const { total, breakdown, sides } = parseAndRoll(args.dice ?? '1d20');

    // Look up the DieType by face count for tier mapping
    let tier: string | null = null;
    if (ctx.diceSystem) {
        const dieType: DieType | undefined = ctx.diceSystem.dieTypes.find(d => d.faces === sides);
        if (dieType) tier = mapTier(total, dieType);
    }

    const payload: Record<string, unknown> = {
        dice: args.dice ?? '1d20',
        reason: args.reason ?? '',
        result: total,
        breakdown
    };
    if (tier) payload.tier = tier;

    return { toolResult: JSON.stringify(payload) };
}

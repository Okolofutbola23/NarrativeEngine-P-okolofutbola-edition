// ─── Character / NPC Types ────────────────────────────────────────────────

import type { AdventureRef } from '../services/adventure/types';

export type InventoryItemCategory = 'weapon' | 'armor' | 'consumable' | 'currency' | 'key' | 'parts' | 'chemical' | 'info' | 'ammo' | 'medical' | 'tool' | 'misc' | 'equipped' | 'ranged' | 'vehicle';

/** Rarity tiers shared by inventory items and GM inventory proposals. */
export type ItemQuality = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** Legal `kind` values of a GM inventory proposal. Every value is also a legal
 *  `InventoryItemCategory`, so a proposal maps to a stored item without a
 *  translation table: `armor` stays `armor`, `ranged` stays `ranged`. */
export const INVENTORY_PROPOSAL_KINDS = [
    'weapon', 'armor', 'consumable', 'ammo', 'parts', 'chemical',
    'info', 'medical', 'tool', 'misc', 'ranged', 'vehicle',
] as const;
export type InventoryProposalKind = typeof INVENTORY_PROPOSAL_KINDS[number];

export type InventoryScalingStat = 'PWR' | 'SPD' | 'WIL';
export type InventoryRange = 'Close' | 'Reach' | 'Ranged';

/** Armor AC is stored as a bonus on top of `ArmorSystem.baseAC` (10), exactly
 *  like `ArmorItem.acBonus`. Bounded so a hallucinated number cannot produce a
 *  character sheet with an absurd AC. */
export const ARMOR_AC_MIN = 0;
export const ARMOR_AC_MAX = 20;

/** Engine-derived AC bonus when neither `ac` nor `rarity` is available. */
export const AC_BY_QUALITY: Record<ItemQuality, number> = {
    common: 1,
    uncommon: 2,
    rare: 3,
    epic: 4,
    legendary: 5,
};

export function clampArmorAc(value: number): number {
    if (!Number.isFinite(value)) return ARMOR_AC_MIN;
    return Math.min(ARMOR_AC_MAX, Math.max(ARMOR_AC_MIN, Math.round(value)));
}

export function deriveArmorAc(quality: ItemQuality): number {
    return clampArmorAc(AC_BY_QUALITY[quality] ?? AC_BY_QUALITY.common);
}

export type InventoryItem = {
    id: string;
    name: string;
    qty: number;
    category: InventoryItemCategory;
    keywords: string[];
    equipped: boolean;
    lastUsedScene: string;
    importance: number;
    notes: string;
    status?: string;
    locationTag?: string;
    ammoCount?: number;
    maxAmmo?: number;
    damageDice?: string;
    damageType?: string;
    ammoType?: string;     // caliber (e.g. "9mm", "556", ".45ACP", "5.56x45mm")
    /** AC bonus contributed to `AdvancedCharacterSheet.armor` while this armor
     *  item is equipped. Armor-only: `normalizeInventoryItem` strips it from
     *  every other category. Mirrored into `sheet.armor.items` by
     *  `syncArmorFromInventory`. */
    ac?: number;
    /** Loot Tables 2.0 propagation (from loot drops / trade pricing). */
    rarity?: ItemQuality;
    value?: number;
};

// Staged inventory change proposed by the GM via the `propose_inventory_change`
// tool. Bounded labels + optional damage dice (damageDice/damageType). The engine
// still owns bonus and damage resolution; AC is the one number the GM MAY supply
// for armor, and falls back to a rarity-derived value otherwise.
export type InventoryProposalOperation = 'grant' | 'remove' | 'equip' | 'relocate' | 'modify';

/** Only the fields the GM actually supplied for a `modify` proposal. Missing
 *  keys mean "leave unchanged" — a modify that only sets `ac` must not reset
 *  the item's quality, kind or notes to their defaults. */
export type InventoryProposalPatch = {
    name?: string;
    kind?: InventoryProposalKind;
    quality?: ItemQuality;
    scalingStat?: InventoryScalingStat;
    range?: InventoryRange;
    properties?: string[];
    description?: string;
    equip?: boolean;
    qty?: number;
    ac?: number;
    locationTag?: string;
};

export type InventoryProposal = {
    name: string;
    /** grant: copies to add (default 1). remove: copies to take out of the
     *  stack (default 1; the stack is deleted when it reaches 0). modify:
     *  the new absolute quantity. */
    qty?: number;
    op: InventoryProposalOperation;
    kind: InventoryProposalKind;
    quality: ItemQuality;
    scalingStat: InventoryScalingStat;
    range: InventoryRange;
    properties: string[];
    equip: boolean;
    description: string;
    fromLocationTag?: string;
    locationTag?: string;
    ammoCount?: number;
    maxAmmo?: number;
    damageDice?: string;
    damageType?: string;
    ammoType?: string;     // caliber (e.g. "9mm", "556", ".45ACP", "5.56x45mm")
    /** AC bonus for armor items. Derived from `quality` when the GM omits it. */
    ac?: number;
    /** Present only for `op: 'modify'`. */
    patch?: InventoryProposalPatch;
};

// ── Trade feature (built-in barter with NPCs) ──
// `TradeItemCategory` mirrors InventoryProposal.kind plus 'currency' so trades
// can price goods in coin/pellets without a separate currency system.
export type TradeItemCategory =
    | 'weapon' | 'armor' | 'consumable' | 'ammo' | 'parts' | 'chemical'
    | 'info' | 'medical' | 'tool' | 'misc' | 'ranged' | 'currency'
    | 'treasure' | 'material' | 'keyitem' | 'vehicle';

// A good an NPC keeps in stock. Persisted on the NPC and evolved by completed trades.
export type TradeStockEntry = {
    name: string;
    category: TradeItemCategory;
    qty: number;
    price?: number; // currency units per unit
    locationTag?: string; // where the goods sit / are sourced on offer
    description?: string; // item description when granted via trade
    subcategory?: string;   // granular subcategory (e.g. "pistol", "rifle", "shotgun")
    damageDice?: string;    // e.g. "1d8" (weapon / ranged)
    damageType?: string;    // e.g. "slash", "pierce", "ballistic"
    ammo?: number;          // current ammo count (ranged / ammo)
    ammoMax?: number;       // max ammo capacity (ranged only)
    ammoType?: string;      // caliber (e.g. "9mm", "556", ".45ACP")
};

// One side of a proposed deal (used in the TradeWindow).
export type TradeLine = {
    name: string;
    category: TradeItemCategory;
    qty: number;
    price?: number;
    locationTag?: string; // where received goods land in the player inventory
    subcategory?: string;   // granular subcategory (e.g. "pistol", "rifle")
    damageDice?: string;    // e.g. "1d8" (weapon / ranged)
    damageType?: string;    // e.g. "slash", "pierce", "ballistic"
    ammo?: number;          // current ammo count (ranged / ammo)
    ammoMax?: number;       // max ammo capacity (ranged only)
    ammoType?: string;      // caliber (e.g. "9mm", "556", ".45ACP")
};

// A staged, player-confirmed trade proposal. AI-proposed (open_trade tool) or
// player-initiated (opened from the NPC ledger). Provenance fields let the
// TradeWindow show *why* these items exist (lore/NPC grounding).
export type TradeProposal = {
    counterpartyId?: string;
    counterpartyName: string;
    faction?: string;
    region?: string;
    basis?: string; // short provenance note, e.g. "Ryuten docks merchant — salvaged tech per kit"
    offers: TradeLine[]; // NPC gives the player
    asks: TradeLine[];   // player gives the NPC
    note?: string;
};

export type CharacterProfile = {
    name: string;
    race: string;
    class: string;
    level: number;
    hp: { current: number; max: number };
    mp?: { current: number; max: number };
    stats: Record<string, number>;
    skills: string[];
    abilities: string[];
    traits: string[];
    notes: string;
};

// ── Structured PC profile (WO-G — scene-tagged smart injection) ──
// Replaces the legacy flat-string `characterProfile` blob with a bounded,
// supersession-aware trait list. Lives alongside `CharacterProfile` (the sheet)
// — `CharacterProfileState` is the narrative-trait view, `CharacterProfile`
// is the stat-block view.

import type { DivergenceCategory } from './divergence';
import type { SceneEventType } from './archive';
import type { ProgressionSystem } from './progression';

/**
 * A single structured narrative fact about the player character.
 * - `category` reuses DivergenceCategory (party_facts is the natural home for
 *   most PC narrative state).
 * - `eventTags` drives scene-aware retrieval: the planner emits eventTypes per
 *   turn; traits whose tags don't intersect the planner's set are dropped from
 *   the extended tier. Core-tier traits (see CORE_FLOOR_TRAITS) bypass this.
 * - `superseded: true` marks a trait replaced by a newer one with the same
 *   `subject` + `category`. The parser sets this instead of appending, fixing
 *   the append-only trait bloat bug.
 */
export type CharacterTrait = {
    id: string;
    subject: string;                  // PC name (or entity name for PC-adjacent traits)
    category: DivergenceCategory;     // which kind of fact this is
    text: string;                     // the narrative fact, one short sentence
    importance: number;                // 1-10 narrative weight; drives retrieval scoring
    eventTags: SceneEventType[];       // which scene types this trait is relevant to
    sceneEstablished: string;          // sceneId where this trait was first recorded
    superseded: boolean;               // true if a newer trait with same subject+category replaced this
    source: 'llm' | 'manual' | 'seed'; // origin: parser / user edit / wizard seed
};

/**
 * Core identity fields ALWAYS injected for the PC, regardless of scene tags.
 * These live outside the trait list because they're structural (name/race/class
 * don't change per scene and aren't subject to supersession).
 */
export type CharacterIdentity = {
    name?: string;
    race?: string;
    class?: string;
    archetype?: string;
    level?: number;
};

/**
 * Structured replacement for the flat `characterProfile: string` field.
 * - `identity` is always injected (Tier 1 core).
 * - `activeTraits` are scored + scene-filtered + budget-capped at injection
 *   time by `queryTraits` (the PC analogue of `queryFacts`).
 * - `legacyNotes` is a frozen read-only blob from the old flat-string profile.
 *   NEVER injected into the prompt — kept only so users don't lose data on
 *   upgrade. The parser rebuilds `activeTraits` over a few turns.
 */
export type CharacterProfileState = {
    identity: CharacterIdentity;
    stats?: Record<string, number>;
    activeTraits: CharacterTrait[];
    legacyNotes?: string;
};

/** Number of PC traits always injected regardless of scene tags. */
export const CORE_FLOOR_TRAITS = 5;

// ═══════════════════════════════════════════════════════════════
// ADVANCED CHARACTER SHEET SYSTEM (migrated from character-sheet mod)
// ═══════════════════════════════════════════════════════════════

// 6 базовых характеристик (1-20)
export type CoreStats = {
    strength: number;
    dexterity: number;
    constitution: number;
    perception: number;
    intelligence: number;
    charisma: number;
};

// 14 навыков (0-10)
export type CoreSkills = {
    mechanics: number;
    crafting: number;
    chemistry: number;
    transport: number;
    medicine: number;
    computers: number;
    shooting: number;
    melee: number;
    throwing: number;
    dodge: number;
    sewing: number;
    survival: number;
    cooking: number;
    stealth: number;
};

// Система опыта (XP)
export type XPSource =
    | 'scene_completed'
    | 'quest_completed'
    | 'roleplay'
    | 'manual';

export type XPHistoryEntry = {
    id: string;
    amount: number;
    reason: string;
    source: XPSource;
    sceneId: string;
    timestamp: number;
    /** В какой пул ушло: английский ключ навыка, либо undefined → общий XP. */
    skill?: string;
};

export type XPAutoGrantConfig = {
    enabled: boolean;
    questCompletion: number;
    /**
     * Ceiling on the SUM of `[[XP:+N]]` tags per turn, applied to the skill
     * pools and to the level ladder independently. Raised from 5 to 150 because
     * tags now train skills directly and a training event (a mentor session, a
     * manual) is legitimately worth 20-50 — the old default would have silently
     * truncated a third of it.
     */
    maxPerTurn: number;
    parseGMTags: boolean;
};

export type XPSystem = {
    /** Общий опыт — ТОЛЬКО лестница уровней. Источники: квесты, нераспознанные теги GM, /xp add. */
    totalXp: number;
    /**
     * Отдельный пул на каждый навык. Накапливается, никогда не тратится —
     * пересечение порога САМО поднимает уровень навыка.
     *
     * Ключи — английские ключи `CoreSkills` (mechanics, crafting, …). Тип
     * намеренно `Record<string, number>`, а не `Record<keyof CoreSkills, number>`:
     * значение приходит из разбираемых тегов ГМ, а не из компилируемого литерала,
     * и жёсткий тип заставит кастовать в каждом месте. Отсутствующий ключ
     * читается как 0 — пул может быть неполным (старый сейв, новый навык).
     */
    skillXp: Record<string, number>;
    history: XPHistoryEntry[];
    autoGrant: XPAutoGrantConfig;
};

// Система брони
export type ArmorItem = {
    id: string;
    name: string;
    acBonus: number;
    equipped: boolean;
};

export type DamageResistances = {
    blunt: number;
    cut: number;
    ballistic: number;
    fire: number;
    chemical: number;
    radiation: number;
};

export type ArmorSystem = {
    ac: number;
    baseAC: number;
    dexModifier: number;
    dodgeBonus: number;
    equipmentBonus: number;
    items: ArmorItem[];
    resistances: DamageResistances;
};

// Система перков
// Perk is no longer a priced good bought with XP — it is a level reward. Hence
// `minLevel` + `requires` (the gate) and `appliesTo` (the single mechanical
// number the GM applies) instead of `category`/`attribute`/`minValue`.
export type PerkTag = 'combat' | 'survival' | 'craft' | 'social' | 'exploration' | 'medical';

/**
 * A rule the GM applies instead of a flat number.
 *
 * The original 69-perk database had nothing but `appliesTo: +1`, which cannot
 * express anything a character actually finds interesting — "reroll a natural
 * 1", "once per scene, get back up", "crit on 19 as well as 20". Those are the
 * perks people remember from other games, so the shape had to grow. Modelled on
 * CDDA's mutation records, where the flavour text and the `enchantments` block
 * are separate fields.
 *
 * `kind` is machine-readable so tests can assert the mix and so a future engine
 * could act on it; `text` is the instruction as it reaches the GM, so it must be
 * written as an imperative, not as player-facing prose.
 */
export type PerkRuleKind =
    /** Once per scene, under a stated trigger. Bounded by construction. */
    | 'once_per_scene'
    /** Always on, but conditional on a situation the GM judges. */
    | 'conditional'
    /** Changes how one specific roll resolves. */
    | 'roll_modifier'
    /** Shifts a social interaction, not a physical check. */
    | 'social'
    /** Gives something up. A perk without an upside is a flaw, not a perk. */
    | 'tradeoff';

export type PerkRule = {
    kind: PerkRuleKind;
    /** Imperative to the GM, injected verbatim into the prompt. */
    text: string;
};

/**
 * Social pressure shifts, on separate axes rather than one flattened bonus.
 * Borrowed from CDDA's `social_modifiers`, which tracks `intimidate`,
 * `persuade`, and `lie` independently: a character can be terrifying without
 * being likeable, and a single charisma number cannot express that.
 */
export type PerkSocial = {
    intimidate?: number;
    persuade?: number;
    lie?: number;
};

export type Perk = {
    id: string;
    name: string;
    /** Ситуативная конкретика, без пафоса. Не «Ты — мираж», а «первым замечаешь, где в драке не стоять». */
    description: string;
    /** Короткая сводка эффекта для интерфейса. Не обязана быть числом. */
    effect: string;
    /** Гейт по уровню. Допустимые значения: 1,2,3,5,6,7,9,10,11,13,14,15,17,18,20 (без 4/8/12/16/19 — те под ASI). */
    minLevel: number;
    /** Доп. условия: стат ≥14 или скилл ≥7. */
    requires: Array<{ type: 'stat' | 'skill'; key: string; min: number }>;
    tags: PerkTag[];
    /**
     * Flat mechanical bonus. Optional — a perk may be purely `rule`/`social`.
     * At least one of `appliesTo`, `rule`, `social` must be present; a perk with
     * none of them describes nothing and would render as a blank card.
     */
    appliesTo?: { type: 'stat' | 'skill'; key: string; bonus: number };
    /** A rule the GM applies. See `PerkRule`. */
    rule?: PerkRule;
    /** Social shifts on independent axes. See `PerkSocial`. */
    social?: PerkSocial;
    /**
     * Id of a perk this one makes unavailable. CDDA's `cancels` — mutual
     * exclusivity as data rather than as a hand-maintained pair, so the two
     * halves of a pair cannot drift apart. Validated to reference a real id.
     */
    cancels?: string;
    acquired: boolean;
    acquiredAt?: number;
};

export type PerkSystem = {
    owned: Perk[];
};

// Полная система персонажа (замена CharacterProfile)
export type AdvancedCharacterSheet = {
    name: string;
    race: string;
    class: string;
    // NOTE: there is deliberately NO `level` field here. The single source of
    // truth is `progression.level` (see `./progression`) — `rewards` and `plan`
    // are both keyed by level and live there, so a second copy on the sheet
    // could silently disagree with them. Read `sheet.progression.level`.

    stats: CoreStats;
    skills: CoreSkills;
    xp: XPSystem;
    progression: ProgressionSystem;
    armor: ArmorSystem;
    perks: PerkSystem;

    hp: { current: number; max: number };
    mp?: { current: number; max: number };

    abilities: string[];
    traits: string[];
    notes: string;
};

// Дефолтные значения
export const DEFAULT_CORE_STATS: CoreStats = {
    strength: 10,
    dexterity: 10,
    constitution: 10,
    perception: 10,
    intelligence: 10,
    charisma: 10,
};

export const DEFAULT_CORE_SKILLS: CoreSkills = {
    mechanics: 0, crafting: 0, chemistry: 0, transport: 0,
    medicine: 0, computers: 0, shooting: 0, melee: 0,
    throwing: 0, dodge: 0, sewing: 0, survival: 0,
    cooking: 0, stealth: 0,
};

export const DEFAULT_XP_SYSTEM: XPSystem = {
    totalXp: 0,
    // Built from DEFAULT_CORE_SKILLS on purpose: `{}` typechecks, but the UI
    // and the migration then index keys that may not exist. Deriving the list
    // means a 15th skill cannot be added to CoreSkills and forgotten here.
    skillXp: Object.fromEntries(
        Object.keys(DEFAULT_CORE_SKILLS).map((key) => [key, 0])
    ),
    history: [],
    autoGrant: {
        enabled: true,
        questCompletion: 5,
        maxPerTurn: 150,
        parseGMTags: true,
    },
};

export const DEFAULT_ARMOR_SYSTEM: ArmorSystem = {
    ac: 10,
    baseAC: 10,
    dexModifier: 0,
    dodgeBonus: 0,
    equipmentBonus: 0,
    items: [],
    resistances: {
        blunt: 0, cut: 0, ballistic: 0,
        fire: 0, chemical: 0, radiation: 0,
    },
};

export const DEFAULT_PERK_SYSTEM: PerkSystem = {
    owned: [],
};

// ═══ Функции расчёта ═══

export function calculateStatModifier(statValue: number): number {
    return Math.floor((statValue - 10) / 2);
}

export function calculateArmorClass(
    baseAC: number,
    dexModifier: number,
    dodgeBonus: number,
    equipmentBonus: number
): number {
    return baseAC + dexModifier + dodgeBonus + equipmentBonus;
}

export type NPCVisualProfile = {
    race: string;
    gender: string;
    ageRange: string;
    build: string;
    symmetry: string; // ugly / pretty / handsome etc.
    hairStyle: string;
    eyeColor: string;
    skinTone: string;
    gait: string;
    distinctMarks: string;
    clothing: string;
    artStyle: string;
};

export const DEFAULT_VISUAL_PROFILE: NPCVisualProfile = {
    race: '', gender: '', ageRange: '', build: '', symmetry: '',
    hairStyle: '', eyeColor: '', skinTone: '', gait: '', distinctMarks: '', clothing: '', artStyle: 'Stylized Game Realism',
};

export type NPCBehavioralTrigger = {
    keyword: string;
    shift: string;
};

export type NPCPressureHistory = {
    turn: number;
    type: 'ignored' | 'engaged';
    delta: number;
    reason: string;
};

export type NPCDrives = {
    coreWant: string;
    sessionWant: string;
    sceneWant: string;
};

export type NPCPressure = {
    ignored: number;
    engaged: number;
    lastDecayTurn: number;
    lastActiveTurn?: number;
    history: NPCPressureHistory[];
};

/** One mood-metric change, for the mini history in the inspector. */
export type NPCMoodHistoryEntry = {
    turn: number;
    metric: string;
    delta: number;
};

/**
 * NPC mood metrics (v1) — short-term state that shapes roleplay this beat.
 *
 * Distinct from `pressure` (how the player has pushed them) and `personalityHex`
 * (who they fundamentally are): these five 0–100 values move every turn, decay
 * toward their neutral seed in calm scenes, and only change via the mood engine
 * (deterministic rules) plus the updater's delta-only `mood` channel.
 *
 * Seeded lazily by `moodEngine.ensureMood` — absent field means "defaults",
 * so old campaigns migrate for free.
 */
export type NPCMood = {
    /** How much the player can push before they snap (neutral seed 50). */
    patience: number;
    /** General current feeling (neutral seed 50). */
    mood: number;
    /** Accumulated tension/fear from conflict (neutral seed 10). */
    stress: number;
    /** Tendency to snap at the player (neutral seed 50). Bursts at 90. */
    temper: number;
    /** How far they've come to trust the player (neutral seed 50). */
    trust: number;
    lastTurn: number;
    history: NPCMoodHistoryEntry[];
};

/** A name the auto-detector noticed but did NOT add — the player decides. (WO-11.3) */
export type NpcSuggestion = { name: string; context?: string; firstSeen: number };

/**
 * Scene actor (v1) — a character the GM put on stage (`👥 [Present]`) that is
 * deliberately NOT in the NPC ledger: mobs, crowds, generic guards, one-off
 * extras. `npcDetector` filters generic roles out of the ledger on purpose, so
 * these would otherwise be invisible to mood, the NPC Actor picker, and the
 * prompt.
 *
 * One actor per normalized name (a horde collapses to a single `goblin` actor —
 * no per-instance split when the GM does not number them). Kept in
 * `GameContext.sceneActors`, dropped after `SCENE_ACTOR_RETENTION_SCENES`
 * scenes without a `Present` mention.
 */
export type SceneActorKind = 'mob' | 'anon';

/**
 * A reduced NPC card for a nameless actor — enough for the NPC Actor to write
 * this character consistently, and nothing else.
 *
 * Deliberately narrower than `NPCEntry`: a mob has no ledger, no signature kit,
 * no trade stock, no faction. What it does need is a voice, because the actor
 * prompt's Voice & Style contract asks for lines that sound like the example —
 * and without an example every mob spoke the same clipped register.
 *
 * Filled lazily, once, the first time the player arms this actor (see
 * `sceneActorPersona`). Cached on the record so it persists with the campaign
 * and survives the actor aging out and coming back.
 */
export type SceneActorPersona = {
    /** One-line read of who this is, for the actor prompt's IDENTITY block. */
    personality: string;
    /** How this character talks — register, cadence, verbal habits. */
    voice: string;
    /**
     * One line in this character's own voice. The tuning fork for the Voice &
     * Style contract: the actor is told to sound like this.
     */
    exampleOutput: string;
    /** Standing disposition toward strangers, e.g. "wary, defers to force". */
    disposition?: string;
    /** Concrete behaviours, 2-5 short phrases. */
    traits?: string[];
    /** Engine-derived voice instruction (from the personality hex). */
    voiceDirective?: string;
};

/**
 * One durable entry in an NPC's personal long-term memory bank: what the NPC
 * saw and felt across scenes (a promise received, a debt incurred, a grudge,
 * a favor, a witnessed deed). Actor-private data — it never rides the GM
 * payload; it is injected only into the NPC actor's own prompt.
 */
export type NpcMemory = {
    id: string;
    /** Display turn when the memory was recorded (eviction tiebreaker). */
    turn: number;
    /** Archive scene id, when the recording scene is known. */
    sceneId?: string;
    /** One capitalized verb of what happened: the memory's shape. */
    kind: 'Deed' | 'Promise' | 'Debt' | 'Grudge' | 'Favor' | 'Note';
    /** One short third-person sentence in NPC-facing terms, <= 140 chars. */
    text: string;
    /** 1 (marginal chatter) .. 5 (a promise/grudge that will pay off later). */
    importance: number;
    /** Dominant feeling at the moment the memory formed (writer-chosen). */
    emotion?: NpcMemoryEmotion;
    /** Turns survived without reinforcement — drives gradual forgetting. */
    age?: number;
    /** Player-pinned memories are never auto-evicted or auto-decayed. */
    pinned?: boolean;
};

const MEMORY_KINDS = ['Deed', 'Promise', 'Debt', 'Grudge', 'Favor', 'Note'] as const;

export { MEMORY_KINDS };

const MEMORY_EMOTIONS = ['calm', 'fear', 'anger', 'sorrow', 'trust', 'joy'] as const;
export type NpcMemoryEmotion = typeof MEMORY_EMOTIONS[number];
export { MEMORY_EMOTIONS };

export type SceneActor = {
    /** `scene:<slug>` — stable, derived from the normalized label. */
    id: string;
    /** The label as the GM wrote it (after light count/article cleanup). */
    label: string;
    kind: SceneActorKind;
    /** Same five metrics as NPC mood; absent = defaults (lazy seed). */
    mood?: NPCMood;
    /**
     * Lazily generated voice card. Absent = never armed, or generation failed
     * (in which case `deterministicPersona` fills the gap without a call).
     */
    persona?: SceneActorPersona;
    /** Personal long-term memory bank. Dies with the actor's retention. */
    memories?: NpcMemory[];
    /** Consecutive parsed `Present` headers in which this actor was absent. */
    missedScenes: number;
    /** Display turn when first seen (debug/UI only). */
    firstSeenTurn: number;
};

/**
 * NPC Signature Kit — the durable, bounded loadout that keeps an NPC's gear and
 * powers consistent across the campaign (the anti-drift analogue of personalityHex).
 * Bounded on purpose: this is a signature, not an inventory. Seeded at generation,
 * injected every turn in the CORE tier, and changed ONLY on a narrated gain/loss/
 * transformation by the NPC updater (supersede-in-place, never append/re-roll).
 */
export type NPCSignatureKit = {
    equipment: string[];   // signature gear; <=8 entries; each a short noun phrase, e.g. "Excalibur (holy longsword)"
    abilities: string[];   // signature powers/techniques; <=8 entries, e.g. "fire magic", "regeneration"
    element?: string;      // optional single affinity/damage-type tag, e.g. "fire"
};

/** NPC Archetype — Jungian-style core identity, assigned once on first activation.
 *  Jungian archetypes: the banker, the ruler, the sage, the innocent, the explorer,
 *  the outlaw, the magician, the hero, the lover, the jester, the caregiver,
 *  the creator, the destroyer, the rebel, the everyman, the orphan...
 */
export type NPCArchetype =
    | 'bandit'        // бандит
    | 'saint'         // святоша
    | 'merchant'      // торговец
    | 'a-man-with-no-name' // человек без имени
    | 'man-of-duty'   // человек долга
    | 'lost'          // потерянный
    | 'fool'          // шут
    | 'hero'          // герой
    | 'cynic'         // циник
    | 'caregiver'     // опекун
    | 'rebel'         // бунтарь
    | 'creator'       // творец
    | 'ruler'         // правитель
    | 'sage'          // мудрец
    | 'explorer'      // странник
    | 'innocent'      // невинный
    | 'magician'      // маг
    | 'everyman'      // простой человек
    | 'lover'         // влюбленный/романтик
    | 'destroyer';    // разрушитель

/** NPC Alignment: moral axis × lawful axis, assigned once on first activation. */
export type NPCAlignment = {
    moral: 'good' | 'neutral' | 'evil';
    lawful: 'lawful' | 'neutral' | 'chaotic';
};

export type NPCEntry = {
    id: string;
    name: string;
    aliases: string;
    appearance: string;
    visualProfile?: NPCVisualProfile;
    artStyle?: string;
    faction: string;
    storyRelevance: string;
    disposition?: string;
    status: string;
    goals?: string;
    voice: string;
    personality: string;
    exampleOutput: string;
    affinity?: number;
    portrait?: string;
    wantsProvenance?: 'pool' | 'inferred';
    // ---- Agency-engine referenced fields (Phase 2 port; all optional → lazy migration) ----
    isPC?: boolean;
    tier?: 'recurring' | 'oneshot' | 'walkon';
    condition?: 'healthy' | 'wounded' | 'critical' | 'dead';
    previousSnapshot?: {
        personality: string;
        voice: string;
        affinity?: number;
        personalityHex?: PersonalityHex;
        pcRelation?: number;
        skillRung?: number;
    };
    shiftNote?: string;
    shiftTurnCount?: number;
    drives?: NPCDrives;
    behavioralTriggers?: NPCBehavioralTrigger[];
    hardBoundaries?: string[];
    softBoundaries?: string[];
    pressure?: NPCPressure;
    archived?: boolean;
    archivedAtTurn?: number;
    archivedReason?: string;
    // ---- NPC Agency fields (Phase 1, all optional → lazy migration) ----
    wants?: NPCWants;
    personalityHex?: PersonalityHex;
    // ---- NPC Agency Phase 5 (Voice Card + Instinct Agency) ----
    agencyType?: AgencyType;                   // undefined → 'sapient' (lazy migration); 'instinct' = bestial, no Goal Engine
    voiceCard?: VoiceCard | null;              // auto-generated via Utility AI during profile generation
    instinctProfile?: InstinctProfile;         // present only when agencyType === 'instinct'
    // ---- NPC Archetype & Alignment (new) ----
    // Archetype: Jungian-style core identity, assigned once on first activation.
    archetype?: NPCArchetype;
    // Alignment: moral axis × lawful axis, assigned once on first activation.
    alignment?: NPCAlignment;
    // ---- NPC Signature Kit (v1) — durable loadout; anti-drift for gear + powers ----
    signatureKit?: NPCSignatureKit;
    // ---- PC-only meta (set by the Character module; ignored for NPCs) ----
    pcMeta?: {
        archetype?: string;
        stats?: Record<string, number>;
        combatTier?: number | string;
    };
    traits?: string[];            // <=5, controlled vocab (see services/npc/agencyPools.ts)
    region?: string;              // coarse location: 'academy' | 'Ryuten' | ...
    haunt?: string;               // flavor only, for reports ('the garden')
    relations?: RelationGraph;    // NPC->NPC sparse directed edges
    pcRelation?: number;          // -3..+3 — dedicated NPC->PC slot (re-homed from affinity)
    populated?: boolean;          // false/undefined = not yet generated (Phase-2 lazy fill)
    agencyLocked?: boolean;       // true = player authors this NPC; skip agency updates
    goalRecords?: Goal[];         // Phase-3 engine layer (hidden cols); seeded from wants.medium/long
    // ---- NPC Agency Phase 4: power-rung ladder ----
    skillRung?: number;           // 0..4 ladder position; undefined = not yet set (default Novice=0 on fill)
    rungCeiling?: number;         // 0..4 talent cap; LLM-set once, default 3
    // ---- NPC Agency Phase 4: promotion / audition ----
    agencyActivity?: { value: number; tick: number };
    // ---- NPC Autonomous Actor (lazy migration: undefined = off) ----
    actorMode?: 'off' | 'reactive' | 'proactive';
    actorProviderId?: string;
    // ---- NPC Inner Repression (peaceful social masking) — WO-D ----
    repressionPressure?: number;
    // ---- NPC Mood metrics (v1) — short-term state, shaped by moodEngine + the
    // updater's delta-only mood channel. Absent = defaults (lazy seed). ----
    mood?: NPCMood;
    // ---- Relationship meter (engine-owned affinity accumulator) — WO-C ----
    relationMeter?: number;
    // ---- NPC Generation Refit (Phase 1) — SOCIAL/disposition groups — WO-A ----
    primaryGroup?: string;
    secondaryGroup?: string;
    /**
     * Scene-type tags per profile field, used for smart context injection.
     * Key = field name (e.g. 'voice'), value = SceneEventType[] indicating which scene
     * types this field is relevant to. Fields not in the map (or NPCs without fieldTags)
     * always inject — preserving the backward-compatible default.
     */
    fieldTags?: Partial<Record<string, import('./archive').SceneEventType[]>>;
    // ---- AI Tier gating: last scene this NPC received an LLM profile update ----
    lastUpdateScene?: number;
    // ---- Cross-campaign import: NPC brought from another campaign under "isekai" mode.
    // Origin-campaign memories are framed (in storyRelevance) as past-life recollections. ----
    transmigrated?: boolean;
    // ---- Trade feature: persistent, evolving shop stock for barter ----
    isTrader?: boolean;                // true = AI determined this NPC is a merchant/trader
    tradeStock?: TradeStockEntry[];
    // ---- Combat module linkage ----
    bestiaryRefId?: string;        // reference to BestiaryEntry.id for combat stats
    combatParticipated?: boolean;  // true if NPC has been in combat
    // ---- NPC-to-NPC Relationship System (Phase 6 of NPC-fix) ----
    // History of relationships with other NPCs, enables social web awareness
    relationshipHistory?: RelationshipState[];
    // ---- NPC Goal Management System (Phase 3 of NPC-fix) ----
    // Enhanced goals with priority, urgency, importance, and conflict tracking
    enhancedGoals?: EnhancedGoal[];
    // ---- Personal long-term memory bank (Phase A of actor memory) ----
    // Actor-private (like knownFacts, never in the GM payload); capped at
    // NPC_MEMORY_MAX, evicted by lowest importance then oldest turn.
    memories?: NpcMemory[];
    // ---- Adventure ledger integration (entities created by adventure import) ----
    description?: string;
    knownFacts?: string[];
    location?: string;
    source?: 'llm' | 'manual' | 'seed' | 'adventure';
    createdAt?: number;
    updatedAt?: number;
    adventureRef?: AdventureRef;
};

// ---- NPC Agency (Phase 1: schema only — no dice/heat/karma/tick logic) ----

// Personality hexagon: 6 spectrum axes, each stored -3..+3 (0 = neutral center).
export type HexAxis = 'drive' | 'diligence' | 'boldness' | 'warmth' | 'empathy' | 'composure';
export type PersonalityHex = Record<HexAxis, number>;

// Tiered wants. Sits beside the legacy NPCDrives (seeded from it in Phase 2; not deleted).
export type NPCWants = {
    short: string[];   // needs/flavor pool draws; repeats allowed; no LLM
    medium: string[];  // goal templates (pool); LLM-updated in Phase 2
    long: string;      // single long goal; LLM-generated at creation (Phase 2)
};

// Scene danger gradient (Phase 3). Gates which goal tiers may tick: `dangerous` blocks
// long-goals + relaxing.
export type SceneStakes = 'calm' | 'tense' | 'dangerous';
export type GoalHorizon = 'med' | 'long';
export type GoalState = 'active' | 'achieved' | 'blocked' | 'retired';
export type Goal = {
    text: string;                 // reaches LLM (display); the only payload-visible field
    horizon: GoalHorizon;
    tier: 'default' | 'mature';   // content gate
    base_heat: number;            // Piece A
    lastAdvancedTick: number;     // Piece A: neglect = now - this
    failStreak: number;           // Piece B (karma, NEVER in payload)
    progress: number;             // Piece C
    quota: number;                // Piece C (scales with magnitude)
    state: GoalState;
    justifiedEventFlag?: boolean; // set by Crit Success, consumed by tier-cross (Piece C)
};

// EnhancedGoal: sophisticated goal management with priority/urgency/importance
// Phase 3 of NPC-fix: Goal system with dynamic prioritization and conflict resolution
export type EnhancedGoal = {
    text: string;
    horizon: GoalHorizon;
    priority: 'immediate' | 'short_term' | 'medium_term' | 'long_term' | 'life_goal';
    urgency: number; // 0-10 scale (time-sensitive factors)
    importance: number; // 0-10 scale (value to NPC)
    dependencies: string[]; // Goal IDs this goal depends on
    conflictsWith: string[]; // Goal IDs that conflict with this one
    progressSources: string[]; // What activities advance this goal
    progressDrains: string[]; // What activities hinder this goal
    abandonmentThreshold: number; // Progress level below which goal is abandoned
    failureTolerance: number; // How many failures before reconsidering
    state: GoalState;
    progress: number;
    quota: number;
};

// Relationship event in NPC-to-NPC history
export type RelationshipEvent = {
    id: string;
    timestamp: number;
    eventType: 'alliance_formed' | 'rivalry_began' | 'romance_started' |
           'betrayal_occurred' | 'favor_exchanged' | 'conflict_resolved' |
           'shared_victory' | 'mutual_disrespect' | 'custom';
    description: string;
    emotionalImpact: number; // -3 to +3 for each participant
    circumstances: string;
    witnesses: string[]; // Who saw/heard about it
    verification: 'direct' | 'hearsay' | 'rumor';
};

// Relationship state between two NPCs with full history
export type RelationshipState = {
    npcs: [string, string]; // The two NPC IDs
    currentStatus: 'ally' | 'friend' | 'neutral' | 'rival' | 'enemy' | 'unknown';
    strength: number; // 0-10 (how strong the bond is)
    history: RelationshipEvent[]; // Chronological list of significant interactions
    balanceSheet: {
        favorsGiven: number;
        favorsReceived: number;
        harmsDone: number;
        harmsReceived: number;
        apologiesMade: number;
        apologiesAccepted: number;
    };
    sharedExperiences: string[]; // Memory IDs of events they both experienced
    relationshipModifiers: {
        drive: number;
        diligence: number;
        boldness: number;
        warmth: number;
        empathy: number;
        composure: number;
    };
    contextDependent: boolean; // Whether relationship changes based on situation
    contextModifiers: Record<string, RelationshipState>; // Different states in different contexts
};

// Sparse, directed NPC->NPC relation graph. Key = target NPC id; absent key = Neutral (0).
// Only non-neutral edges are stored. Each value -3..+3.
export type RelationGraph = Record<string, number>;


export type AgencyType = 'sapient' | 'instinct';

export interface VoiceCard {
    signaturePhrases: string[];
    syntaxStyle: 'terse' | 'verbose' | 'formal' | 'broken' | 'rambling';
    tabooTopics?: string[];
    addressStyle: string;
    speechQuirk?: string;
    generatedAt: string;
    isManuallyEdited: boolean;
}

export interface InstinctProfile {
    stimuliPriority: Array<'noise' | 'scent_blood' | 'movement' | 'light' | 'fire' | 'nearby_prey'>;
    perceptionRadius: number;
    aggression: number; // -3..3
    volatility: number; // -3..3
    noLongTermIntent: true;
}


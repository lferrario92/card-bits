export type CardType = 'spell' | 'creature'

export type EffectTarget = 'opponent' | 'player' | 'self' | 'all'

export type EffectAction = 'damage' | 'heal' | 'shield' | 'summon' | 'add_copy' | 'draw' | 'buff_board'

/**
 * When an effect fires:
 * - 'on_play'     -> immediately when the card is played (default)
 * - 'on_death'    -> when the creature hosting it reaches 0 HP (Deathrattle)
 * - 'on_turn_end' -> at the end of its controller's turn
 */
export type EffectTrigger = 'on_play' | 'on_death' | 'on_turn_end'

export type Side = 'player' | 'opponent'

/**
 * A single atomic effect. Cards hold an ordered list of these which are
 * executed sequentially when the card is played.
 *
 * - target: who the effect lands on.
 *     "opponent" -> the opposing side
 *     "player"   -> the player entity (absolute)
 *     "self"     -> the caster's own side (relative to who played the card)
 * - action: what happens.
 * - value:  amount applied. For "summon" it may instead be a full card
 *   template object describing the token to create.
 */
export interface CardEffect {
  target: EffectTarget
  action: EffectAction
  value: number | CardTemplate
  /**
   * For "summon" / "add_copy": the card template to instantiate.
   */
  card?: CardTemplate
  /**
   * Optional scaling hook. When set, the effect's value is multiplied by the
   * referenced counter at resolution time (e.g. Storm).
   */
  scaleBy?: 'cardsPlayedThisTurn' | 'boardCount'
  /**
   * For scaling effects: which side's board count to use (defaults to 'self').
   */
  scaleTarget?: 'self' | 'opponent' | 'all'
  /**
   * For "buff_board": which stat(s) to modify.
   */
  statTarget?: 'attack' | 'health' | 'both'
  /**
   * When this effect triggers. Defaults to 'on_play' when omitted.
   */
  trigger?: EffectTrigger
}

export interface CardData {
  id: number
  image: string
  title: string
  description: string
  type: CardType
  /** Mana required to play this card. */
  manaCost: number
  attack?: number
  /** Creature hit points. Ignored for spells. */
  health?: number
  rarity?: string
  /**
   * Keyword: Charge. A creature with charge may attack the turn it is played
   * instead of waiting a full turn (summoning sickness).
   */
  charge?: boolean
  taunt?: boolean
  /** Combined effects, executed in order. For creatures these are on-play effects. */
  effects: CardEffect[]
}

/**
 * A card definition without a runtime id, used to build decks.
 *
 * `cardId` is the database card id (`cards.id`) when known. Decks store full
 * snapshots of card data, so the app-start sync (`useDeckSync`) keys off this
 * to refresh them when the backend rebalances a card. Optional because static
 * predefined decks and decks saved before id-tracking don't carry it — the
 * sync backfills it by matching card titles (unique in the catalog).
 */
export type CardTemplate = Omit<CardData, 'id'> & {
  cardId?: string
}

/** A participant in the battle (player or opponent). */
export interface Entity {
  name: string
  hp: number
  maxHp: number
  shield: number
  /** Mana available this turn. */
  mana: number
  /** Maximum mana, grows by 1 per turn up to a cap. */
  maxMana: number
}

/** A creature that has been played onto the board. */
export interface BoardCreature {
  instanceId: number
  side: Side
  card: CardData
  attack: number
  hp: number
  maxHp: number
  shield: number
  /** True while the creature may still attack this turn. */
  canAttack: boolean
  /** True until its controller's next turn (unless it has Charge). */
  summoningSick: boolean
  /** Taunt: must be targeted first. */
  taunt?: boolean
  /**
   * True for creatures summoned by an effect (tokens). When they die they are
   * exiled instead of going to the discard pile, so they can't flood the deck.
   */
  exileOnDeath?: boolean
}

/** Where a creature attack can be directed. */
export type AttackTarget =
  | { type: 'hero' }
  | { type: 'creature'; instanceId: number }

export type BattlePhase = 'player' | 'opponent' | 'over'

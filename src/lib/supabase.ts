import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CardTemplate, EffectTarget } from '@/game/types'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error(
    'Supabase env vars are missing. Create a .env file with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.'
  )
}

/**
 * The single Supabase browser client for the app.
 *
 * SECURITY: only `VITE_*` variables are inlined into the bundle. Never read
 * `DATABASE_PASSWORD` (or any other non-prefixed key) from this module — the
 * anon key is the only credential that is allowed to reach the client, and it
 * is protected by Row Level Security.
 */
export const supabase: SupabaseClient = createClient(url, anonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

// ---------------------------------------------------------------------------
// Card combat data types
// ---------------------------------------------------------------------------

export interface TcgCombatData {
  type: 'spell' | 'creature'
  manaCost: number
  attack?: number
  health?: number
  charge?: boolean
  taunt?: boolean
  effects: Array<{
    target: EffectTarget
    action: 'damage' | 'heal' | 'shield' | 'summon' | 'add_copy' | 'draw' | 'buff_board'
    value: number
    scaleBy?: 'cardsPlayedThisTurn' | 'boardCount'
    scaleTarget?: 'self' | 'opponent' | 'all'
    statTarget?: 'attack' | 'health' | 'both'
  }>
}

// ---------------------------------------------------------------------------
// Booster types
// ---------------------------------------------------------------------------

export interface DbBooster {
  id: string
  name: string
  description: string | null
  price: number
  card_count: number
  cover_image: string | null
  release_date: string | null
  /** Only TCG-relevant boosters (true) are listed in the swap view. */
  tcg_booster: boolean
  is_released: boolean
}

export interface DbOpenedCard {
  id: string
  name: string
  rarity: string
  image: string | null
  description: string | null
  tcg_combat_data: TcgCombatData | null
}

export interface OpenBoosterResult {
  success: boolean
  message: string
  cards: DbOpenedCard[]
  card_ids: string[]
  booster_id: string
  booster_name: string
  booster_price: number
  new_balance: number
}

export interface DbUserCard {
  id: string
  user_id: string
  card_id: string
  count: number
  cards: {
    id: string
    name: string
    image: string | null
    rarity: string
    description: string | null
    tcg_available: boolean
    tcg_combat_data: TcgCombatData | null
  }
}

// ---------------------------------------------------------------------------
// Booster client functions
// ---------------------------------------------------------------------------

export async function fetchAvailableBoosters(): Promise<DbBooster[]> {
  // v2 = filtered to tcg_booster = true; the legacy key held the unfiltered
  // list and must not be reused for its remaining TTL.
  const CACHE_KEY = 'boosters_cache_v2'
  const LEGACY_CACHE_KEY = 'boosters_cache'
  const CACHE_DURATION = 60 * 60 * 1000 // 60 minutes in milliseconds

  try {
    localStorage.removeItem(LEGACY_CACHE_KEY)
  } catch {
    /* storage unavailable — nothing to clean up */
  }

  // Check cache
  const cached = localStorage.getItem(CACHE_KEY)
  if (cached) {
    const { data, timestamp } = JSON.parse(cached)
    const now = Date.now()
    if (now - timestamp < CACHE_DURATION) {
      // Ensure cached data has is_released field
      const dataWithReleased = (data ?? []).map((b: any) => ({
        ...b,
        is_released: b.is_released !== false
      }))
      return dataWithReleased
    }
  }

  // Fetch fresh data — only boosters flagged for the TCG market.
  const { data, error } = await supabase
    .from('boosters')
    .select('id, name, description, price, card_count, cover_image, release_date, tcg_booster, is_released')
    .eq('tcg_booster', true)
    .order('price', { ascending: true })

  if (error) throw error
  const boosters = (data ?? []) as DbBooster[]

  // Cache the result
  localStorage.setItem(CACHE_KEY, JSON.stringify({
    data: boosters,
    timestamp: Date.now()
  }))

  return boosters
}

export async function openBooster(
  userId: string,
  boosterId?: string
): Promise<OpenBoosterResult> {
  const { data, error } = await supabase
    .rpc('open_booster', {
      p_user_id: userId,
      p_booster_id: boosterId ?? null
    })
    .single<OpenBoosterResult>()

  if (error) throw error
  if (!data) throw new Error('No data returned from booster opening')
  if (!data.success) throw new Error(data.message || 'Failed to open booster')
  return data
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export interface DbProfile {
  id: string
  username: string | null
  avatar_url: string | null
  credits: number | null
  created_at: string
  updated_at: string
}

/**
 * Reads the signed-in user's row from `profiles` (username, avatar and the
 * credit balance). Mirrors {@link fetchUserCards}: one call, no cache — the
 * caller (useCredits) decides when a read is actually needed.
 */
export async function fetchUserProfile(userId: string): Promise<DbProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, avatar_url, credits, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  return (data as DbProfile | null) ?? null
}

export async function fetchUserCards(userId: string): Promise<DbUserCard[]> {
  const { data, error } = await supabase
    .from('user_cards')
    .select('*, cards(id, tcg_available, image, name, rarity, description, tcg_combat_data)')
    .eq('user_id', userId)

  if (error) throw error

  // Filter to only include cards where tcg_available is true
  const filteredData = (data ?? []).filter(
    (item: any) => item.cards && item.cards.tcg_available === true
  )

  return filteredData as DbUserCard[]
}

/**
 * Helper function to convert a database card to a CardTemplate
 * Extracts combat data from tcg_combat_data if available
 */
export function dbCardToTemplate(dbCard: DbOpenedCard | DbUserCard['cards']): CardTemplate {
  const combatData = dbCard.tcg_combat_data

  return {
    // Backend id — lets deck snapshots be matched against fresh profile data
    // (see useDeckSync). Omitted only if a caller passes a partial row.
    cardId: dbCard.id,
    title: dbCard.name,
    image: dbCard.image ?? '',
    description: dbCard.description ?? '',
    type: combatData?.type ?? 'spell',
    manaCost: combatData?.manaCost ?? 0,
    attack: combatData?.attack,
    health: combatData?.health,
    rarity: dbCard.rarity ?? 'Common',
    charge: combatData?.charge,
    taunt: combatData?.taunt,
    effects: combatData?.effects ?? []
  }
}



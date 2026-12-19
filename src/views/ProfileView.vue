<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuth, type MatchStats } from '@/composables/useAuth'
import { useCredits, CREDIT_STEP } from '@/composables/useCredits'
import { fetchUserCards, type DbUserCard } from '@/lib/supabase'
import TcgCard from '@/components/TcgCard.vue'

const router = useRouter()
const { displayName, initials, email, memberSince, busy, authError, signOut, updateDisplayName, fetchStats, user } =
  useAuth()

const stats = ref<MatchStats>({ wins: 0, losses: 0, draws: 0, matches: 0 })
const loading = ref(false)
const editing = ref(false)
const nameDraft = ref('')
const savedFlash = ref(false)
const loadError = ref('')
const userCards = ref<DbUserCard[]>([])
const cardsLoading = ref(false)
const cardsError = ref('')

// Filter state
const filterMenuOpen = ref(false)
const filterType = ref<'all' | 'creature' | 'spell'>('all')
const filterManaCost = ref<'all' | 1 | 2 | 3 | 4 | 5 | 6 | 7>('all')
const filterCharge = ref<'all' | 'has' | 'no'>('all')
const filterTaunt = ref<'all' | 'has' | 'no'>('all')

// --- Daily credit timer -----------------------------------------------------
// Credits are awarded twice a day, so the countdown runs 12h → 0 and resets
// at 00:00 and 12:00 UTC. The epoch is UTC-aligned and a 12h period divides
// the day evenly, so `Date.now() / 1000 % PERIOD_SECS` lands exactly on those
// boundaries. At the cap (4 packs × 5k = 20k) the clock freezes, gray.
const { credits } = useCredits()

const PERIOD_SECS = 12 * 60 * 60
const PACK_COUNT = 4
const MAX_CREDITS = PACK_COUNT * CREDIT_STEP // 20,000 — all packs lit

const nowSecs = ref(Math.floor(Date.now() / 1000))
let clockTimer: number | null = null

/** Capped accounts get no further bonus — pause the clock instead. */
const timerFrozen = computed(() => credits.value !== null && credits.value >= MAX_CREDITS)

const remainingSecs = computed(() => {
  if (timerFrozen.value) return 0
  const into = nowSecs.value % PERIOD_SECS
  // On the boundary second itself the timer reads 0, then restarts at 12h.
  return into === 0 ? 0 : PERIOD_SECS - into
})

const timerLabel = computed(() => {
  const total = remainingSecs.value
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
})

/** One pack lights up per full 5,000 credits owned (4 × 5k = 20k). */
const litPacks = computed(() => {
  const owned = credits.value ?? 0
  return Math.min(PACK_COUNT, Math.floor(owned / CREDIT_STEP))
})

async function loadStats() {
  loading.value = true
  loadError.value = ''
  const result = await fetchStats()
  stats.value = result
  loading.value = false
}

async function loadUserCards() {
  if (!user.value?.id) return
  cardsLoading.value = true
  cardsError.value = ''
  try {
    // Collection showcase: only cards the user actually owns. 0-copy rows may
    // still exist in `user_cards` (deck bookkeeping) but don't belong here.
    const owned = await fetchUserCards(user.value.id)
    userCards.value = owned.filter((card) => card.count > 0)
  } catch (err) {
    console.error('Error loading user cards:', err)
    cardsError.value = err instanceof Error ? err.message : 'Failed to load cards'
  } finally {
    cardsLoading.value = false
  }
}

onMounted(() => {
  loadStats()
  loadUserCards()
  clockTimer = window.setInterval(() => {
    nowSecs.value = Math.floor(Date.now() / 1000)
  }, 1000)
})

onUnmounted(() => {
  if (clockTimer !== null) {
    window.clearInterval(clockTimer)
    clockTimer = null
  }
})

const winRate = computed(() =>
  stats.value.matches > 0 ? Math.round((stats.value.wins / stats.value.matches) * 100) : 0
)

const filteredCards = computed(() => {
  return userCards.value.filter(card => {
    const combatData = card.cards.tcg_combat_data
    if (!combatData) return false

    // Filter by type
    if (filterType.value !== 'all' && combatData.type !== filterType.value) {
      return false
    }

    // Filter by mana cost
    if (filterManaCost.value !== 'all' && combatData.manaCost !== filterManaCost.value) {
      return false
    }

    // Filter by charge
    if (filterCharge.value !== 'all') {
      const hasCharge = combatData.charge === true
      const noCharge = combatData.charge === false || combatData.charge === undefined
      if (filterCharge.value === 'has' && !hasCharge) return false
      if (filterCharge.value === 'no' && !noCharge) return false
    }

    // Filter by taunt
    if (filterTaunt.value !== 'all') {
      const hasTaunt = combatData.taunt === true
      const noTaunt = combatData.taunt === false || combatData.taunt === undefined
      if (filterTaunt.value === 'has' && !hasTaunt) return false
      if (filterTaunt.value === 'no' && !noTaunt) return false
    }

    return true
  })
})

const joinedLabel = computed(() => {
  if (!memberSince.value) return ''
  const d = new Date(memberSince.value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'long' })
})

function startEdit() {
  nameDraft.value = displayName.value
  editing.value = true
  savedFlash.value = false
}

async function saveName() {
  const ok = await updateDisplayName(nameDraft.value)
  if (ok) {
    editing.value = false
    savedFlash.value = true
    window.setTimeout(() => (savedFlash.value = false), 2200)
  }
}

async function onSignOut() {
  await signOut()
  router.replace('/login')
}
</script>

<template>
  <div class="min-h-screen bg-gray-50 dark:bg-gray-950">
    <header class="sticky top-0 z-40 px-4 py-4 bg-white/80 dark:bg-gray-900/80 backdrop-blur-sm border-b border-gray-200 dark:border-gray-700">
      <h1 class="text-xl font-bold text-center text-gray-900 dark:text-white">Profile</h1>
    </header>

    <main class="px-4 pt-6 pb-28 max-w-md mx-auto space-y-4">
      <!-- Identity card -->
      <section class="rounded-3xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm p-5">
        <div class="flex items-center gap-4">
          <div class="shrink-0 w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-600 text-white text-xl font-bold flex items-center justify-center shadow-lg">
            {{ initials }}
          </div>
          <div class="min-w-0 flex-1">
            <template v-if="!editing">
              <div class="flex items-center gap-2">
                <p class="min-w-0 truncate text-lg font-bold text-gray-900 dark:text-white">{{ displayName }}</p>
                <button @click="startEdit"
                  class="shrink-0 text-[11px] font-bold px-2 py-1 rounded-lg bg-primary/10 text-primary">
                  Edit
                </button>
              </div>
            </template>
            <template v-else>
              <div class="flex items-center gap-2">
                <input v-model="nameDraft" type="text" maxlength="24" placeholder="Display name"
                  class="min-w-0 flex-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-2.5 py-1.5 text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-primary/60" />
                <button @click="saveName"
                  class="shrink-0 text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-emerald-500 text-white">Save</button>
                <button @click="editing = false"
                  class="shrink-0 text-[11px] font-bold px-2.5 py-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200">✕</button>
              </div>
            </template>

            <p class="mt-1 text-sm text-gray-500 dark:text-gray-400 truncate">{{ email }}</p>
            <p v-if="joinedLabel" class="text-xs text-gray-400 dark:text-gray-500">Member since {{ joinedLabel }}</p>
          </div>
        </div>

        <p v-if="savedFlash" class="mt-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          Display name updated.
        </p>
        <p v-if="authError" class="mt-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
          {{ authError }}
        </p>
      </section>

      <!-- Daily credit bonus: countdown + booster pack progress -->
      <section class="rounded-3xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-sm font-bold text-gray-900 dark:text-white">Next credit bonus</h2>
          <span class="text-[10px] font-semibold uppercase tracking-wide"
            :class="timerFrozen ? 'text-gray-400 dark:text-gray-500' : 'text-primary'">
            {{ timerFrozen ? 'Complete' : 'Twice a day' }}
          </span>
        </div>

        <div class="rounded-2xl py-4 text-center"
          :class="timerFrozen
            ? 'bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700'
            : 'bg-primary/10 border border-primary/20'">
          <div class="text-3xl font-black tabular-nums tracking-widest"
            :class="timerFrozen ? 'text-gray-400 dark:text-gray-500' : 'text-primary'">
            {{ timerLabel }}
          </div>
          <p class="text-[11px] mt-1 font-medium"
            :class="timerFrozen ? 'text-gray-400 dark:text-gray-500' : 'text-gray-500 dark:text-gray-400'">
            {{ timerFrozen ? 'Bonus fully collected' : 'until the next credit bonus' }}
          </p>
        </div>

        <!-- Four mini packs = 20k credits; unearned ones stay gray -->
        <div class="mt-4 flex justify-center gap-3">
          <img
            v-for="pack in PACK_COUNT"
            :key="pack"
            src="/booster_pack.jpg"
            alt="Booster pack"
            class="w-14 h-[76px] object-cover rounded-lg shadow-sm transition-all duration-300"
            :class="pack <= litPacks
              ? 'grayscale-0 opacity-100'
              : 'grayscale opacity-40'"
          />
        </div>
      </section>

      <!-- Match record -->
      <section class="rounded-3xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-sm font-bold text-gray-900 dark:text-white">PvP Record (no se updatea un carajo)</h2>
          <button @click="loadStats" class="text-[11px] font-bold text-primary">Refresh</button>
        </div>

        <p v-if="loadError" class="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-3">{{ loadError }}</p>

        <div class="grid grid-cols-4 gap-2 text-center">
          <div class="rounded-2xl bg-emerald-50 dark:bg-emerald-900/25 py-3">
            <div class="text-xl font-bold text-emerald-600 dark:text-emerald-300">{{ stats.wins }}</div>
            <div class="text-[10px] font-semibold uppercase tracking-wide text-emerald-700/70 dark:text-emerald-300/70">Wins</div>
          </div>
          <div class="rounded-2xl bg-rose-50 dark:bg-rose-900/25 py-3">
            <div class="text-xl font-bold text-rose-600 dark:text-rose-300">{{ stats.losses }}</div>
            <div class="text-[10px] font-semibold uppercase tracking-wide text-rose-700/70 dark:text-rose-300/70">Losses</div>
          </div>
          <div class="rounded-2xl bg-gray-100 dark:bg-gray-800 py-3">
            <div class="text-xl font-bold text-gray-600 dark:text-gray-300">{{ stats.draws }}</div>
            <div class="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">Draws</div>
          </div>
          <div class="rounded-2xl bg-indigo-50 dark:bg-indigo-900/25 py-3">
            <div class="text-xl font-bold text-indigo-600 dark:text-indigo-300">{{ stats.matches }}</div>
            <div class="text-[10px] font-semibold uppercase tracking-wide text-indigo-700/70 dark:text-indigo-300/70">Total</div>
          </div>
        </div>

        <div class="mt-4">
          <div class="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
            <span>Win rate</span>
            <span class="font-bold text-gray-800 dark:text-gray-200">{{ winRate }}%</span>
          </div>
          <div class="h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
            <div class="h-full bg-gradient-to-r from-emerald-400 to-emerald-600 transition-all duration-500"
              :style="{ width: winRate + '%' }" />
          </div>
        </div>

        <p v-if="loading" class="mt-3 text-center text-xs text-gray-400 dark:text-gray-500">Loading record…</p>
        <p v-else-if="stats.matches === 0" class="mt-3 text-center text-xs text-gray-400 dark:text-gray-500">
          No finished PvP matches yet — create one from the Fight screen.
        </p>
      </section>

      <!-- User Cards -->
      <section class="rounded-3xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm p-5">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-sm font-bold text-gray-900 dark:text-white">My Cards</h2>
          <div class="flex gap-2">
            <button @click="filterMenuOpen = !filterMenuOpen" class="text-[11px] font-bold text-primary">Filter</button>
            <button @click="loadUserCards" class="text-[11px] font-bold text-primary">Refresh</button>
          </div>
        </div>

        <!-- Filter Menu -->
        <div v-if="filterMenuOpen" class="mb-4 p-3 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
          <div class="space-y-3">
            <!-- Type Filter -->
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Card Type</label>
              <div class="flex gap-2">
                <button
                  @click="filterType = 'all'"
                  :class="filterType === 'all' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  All
                </button>
                <button
                  @click="filterType = 'creature'"
                  :class="filterType === 'creature' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  Creature
                </button>
                <button
                  @click="filterType = 'spell'"
                  :class="filterType === 'spell' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  Spell
                </button>
              </div>
            </div>

            <!-- Mana Cost Filter -->
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Mana Cost</label>
              <div class="flex gap-2 flex-wrap">
                <button
                  @click="filterManaCost = 'all'"
                  :class="filterManaCost === 'all' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  All
                </button>
                <button
                  v-for="cost in [1, 2, 3, 4, 5, 6, 7]"
                  :key="cost"
                  @click="filterManaCost = cost"
                  :class="filterManaCost === cost ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  {{ cost }}
                </button>
              </div>
            </div>

            <!-- Charge Filter -->
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Charge</label>
              <div class="flex gap-2">
                <button
                  @click="filterCharge = 'all'"
                  :class="filterCharge === 'all' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  All
                </button>
                <button
                  @click="filterCharge = 'has'"
                  :class="filterCharge === 'has' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  ⚡ Has Charge
                </button>
                <button
                  @click="filterCharge = 'no'"
                  :class="filterCharge === 'no' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  No Charge
                </button>
              </div>
            </div>

            <!-- Taunt Filter -->
            <div>
              <label class="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-2">Taunt</label>
              <div class="flex gap-2">
                <button
                  @click="filterTaunt = 'all'"
                  :class="filterTaunt === 'all' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  All
                </button>
                <button
                  @click="filterTaunt = 'has'"
                  :class="filterTaunt === 'has' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  🛡 Has Taunt
                </button>
                <button
                  @click="filterTaunt = 'no'"
                  :class="filterTaunt === 'no' ? 'bg-primary text-white' : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'"
                  class="px-3 py-1 rounded-lg text-xs font-medium transition-colors"
                >
                  No Taunt
                </button>
              </div>
            </div>

            <!-- Clear Filters -->
            <button
              @click="filterType = 'all'; filterManaCost = 'all'; filterCharge = 'all'; filterTaunt = 'all'"
              class="text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
            >
              Clear all filters
            </button>
          </div>
        </div>

        <p v-if="cardsError" class="text-xs font-semibold text-rose-600 dark:text-rose-400 mb-3">{{ cardsError }}</p>

        <div v-if="cardsLoading" class="text-center text-xs text-gray-400 dark:text-gray-500">Loading cards…</div>
        <div v-else-if="userCards.length === 0" class="text-center text-xs text-gray-400 dark:text-gray-500">
          No cards yet — open boosters to collect cards!
        </div>
        <div v-else-if="filteredCards.length === 0" class="text-center text-xs text-gray-400 dark:text-gray-500">
          No cards match your filters.
        </div>
        <div v-else class="grid grid-cols-2 gap-3">
          <TcgCard
            v-for="userCard in filteredCards"
            :key="userCard.id"
            :card="userCard"
          />
        </div>
      </section>

      <!-- Session -->
      <section class="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-gray-900 shadow-sm p-5">
        <button @click="onSignOut" :disabled="busy"
          class="w-full py-3 rounded-xl bg-rose-500 text-white text-sm font-bold shadow disabled:opacity-50 active:scale-[0.99] transition flex items-center justify-center gap-2">
          <span v-if="busy" class="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin" />
          <span>{{ busy ? 'Signing out…' : 'Sign out' }}</span>
        </button>
      </section>
    </main>
  </div>
</template>

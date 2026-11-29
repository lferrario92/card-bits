import { useBattle } from '../src/game/useBattle'
import type { CardTemplate } from '../src/game/types'

const token: CardTemplate = {
  title: 'Gordonita Token',
  description: 'Token 1/1',
  type: 'creature',
  manaCost: 0,
  attack: 1,
  health: 1,
  image: '',
  rarity: 'Common',
  charge: false,
  effects: [],
}

const gordona: CardTemplate = {
  title: 'Gordona',
  description: '',
  type: 'creature',
  manaCost: 1,
  attack: 4,
  health: 5,
  image: '',
  rarity: 'Common',
  charge: false,
  effects: [
    { trigger: 'on_turn_end', action: 'summon', target: 'self', value: token as any },
  ],
}

const filler: CardTemplate = {
  title: 'Filler',
  description: '',
  type: 'spell',
  manaCost: 0,
  image: '',
  rarity: 'Common',
  effects: [],
}

const battle = useBattle({
  playerDeck: [gordona, ...Array(14).fill(filler)],
  opponentDeck: Array(15).fill(filler),
  playerName: 'P',
  opponentName: 'O',
  opponentDelay: 0,
})

// Play Gordona as soon as it's in hand (mana ramps each turn), then run a
// few more rounds to confirm the token spawns every turn end.
let played = false
let roundsAfterPlay = 0
for (let turn = 0; turn < 15 && !battle.state.winner; turn++) {
  const g = battle.state.hand.find(c => c.title === 'Gordona')
  if (!played && g && battle.state.player.mana >= g.manaCost) {
    battle.playCard(g, 'player')
    played = true
    console.log(`turn ${battle.state.turn}: played Gordona`)
  }
  await battle.endTurn()
  if (played) roundsAfterPlay++
  const tokensAfter = battle.state.playerBoard.filter(c => c.card.title === 'Gordonita Token').length
  const gordonaAlive = battle.state.playerBoard.some(c => c.card.title === 'Gordona')
  console.log(
    `after round: turn=${battle.state.turn} phase=${battle.state.phase} ` +
    `tokens=${tokensAfter} gordonaAlive=${gordonaAlive} ` +
    `board=${battle.state.playerBoard.map(c => `${c.card.title}:${c.hp}`).join(',')}`
  )
  if (played && (!gordonaAlive || roundsAfterPlay >= 4)) break
}

import { useBattle } from '../src/game/useBattle'
import type { CardTemplate } from '../src/game/types'

const token = (name: string): CardTemplate => ({
  title: name,
  description: 'Token',
  type: 'creature',
  manaCost: 0,
  attack: 1,
  health: 1,
  image: '',
  rarity: 'Common',
  charge: false,
  effects: [],
})

const summoner = (title: string, tokenName: string): CardTemplate => ({
  title,
  description: '',
  type: 'creature',
  manaCost: 1,
  attack: 2,
  health: 5,
  image: '',
  rarity: 'Common',
  charge: false,
  effects: [
    { trigger: 'on_turn_end', action: 'summon', target: 'self', value: token(tokenName) as any },
  ],
})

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
  playerDeck: [summoner('Gordona', 'Gordonita'), summoner('Gordito', 'Gordonito2'), ...Array(13).fill(filler)],
  opponentDeck: Array(15).fill(filler),
  playerName: 'P',
  opponentName: 'O',
  opponentDelay: 0,
})

let playedBoth = false
for (let turn = 0; turn < 15 && !battle.state.winner; turn++) {
  for (const name of ['Gordona', 'Gordito']) {
    const g = battle.state.hand.find(c => c.title === name)
    if (g && battle.state.player.mana >= g.manaCost) {
      battle.playCard(g, 'player')
      console.log(`turn ${battle.state.turn}: played ${name}`)
    }
  }
  playedBoth = battle.state.playerBoard.filter(c => c.card.title.startsWith('Gordon')).length >= 2
  if (playedBoth && battle.state.playerBoard.some(c => c.card.title === 'Gordito')) break
  await battle.endTurn()
}

console.log('--- board before endTurn ---')
console.log(battle.state.playerBoard.map(c => `${c.card.title}:${c.hp}`).join(', '))
await battle.endTurn()
console.log('--- board after endTurn ---')
console.log(battle.state.playerBoard.map(c => `${c.card.title}:${c.hp}`).join(', '))
console.log('log tail:', battle.state.log.slice(-8))

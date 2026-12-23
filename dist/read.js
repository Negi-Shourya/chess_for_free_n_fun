import { parseGames } from './imports.js'
onmessage = ({ data }) => {
  try {
    postMessage({ games: parseGames(data) })
  } catch (e) {
    postMessage({ error: e.message })
  }
}

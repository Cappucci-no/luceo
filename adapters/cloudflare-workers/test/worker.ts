import { Luceo } from 'luceo'
import { upgradeWebSocket } from '../src/index'

const app = new Luceo()

app.get(
  '/ws',
  upgradeWebSocket(() => ({
    onMessage(event, ws) {
      ws.send(event.data as string)
    },
  }))
)

export default app

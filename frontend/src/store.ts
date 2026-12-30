import { create } from 'zustand'
export type Agent = { id: string; role: string; status: string }
export type Task = { id: number; title: string; agent: string; status: string; progress: number; result: string }
type S = { agents: Agent[]; tasks: Task[]; events: { id: number; text: string }[]; online: boolean
  selected: string; view: { name: string }; dark: boolean; high: boolean; select: (id: string) => void }
export const useStore = create<S>(set => ({ agents: [], tasks: [], events: [], online: false,
  selected: 'NOVA', view: { name: 'Overview' }, dark: false, high: true,
  select: id => set({ selected: id, view: { name: 'Agent' } }) }))

export function connect() {
  let ws: WebSocket, stop = false
  const open = () => {
    ws = new WebSocket(`ws://${location.host}/ws`)
    ws.onopen = () => useStore.setState({ online: true })
    ws.onmessage = e => useStore.setState(JSON.parse(e.data))
    ws.onclose = () => { useStore.setState({ online: false }); if (!stop) setTimeout(open, 2000) }
  }
  open()
  return () => { stop = true; ws.close() }
}

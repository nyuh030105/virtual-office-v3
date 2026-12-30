import { useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, Html, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { useStore } from './store'

type V = [number, number, number]
type P = [number, number] // x, z
// 8 phòng ban: 4 phòng phía trên, 4 phòng phía dưới, sảnh chính ở giữa
const ROOMS = [
  ['Điều hành', 'NOVA', 'VERA', '#8c7ae6'], ['Lập trình', 'ATLAS', 'BOLT', '#3b82c4'], ['Marketing', 'LINH', 'MUSE', '#e8708a'], ['Chứng khoán', 'ECHO', 'SAGE', '#2a9d5c'],
  ['Edit Video', 'KAI', 'SPARK', '#d9822b'], ['Thiết kế', 'PIXEL', 'PIKA', '#c25bc2'], ['Nghiên cứu', 'QUILL', '', '#2b9ea8'], ['Sản phẩm & QA', 'IRIS', 'ORION', '#8a8f3c'],
].map(([name, a, b, color], i) => ({ name, ids: [a, b].filter(Boolean), color, x: -12 + (i % 4) * 8, side: i < 4 ? -1 : 1 }))
const HOME: Record<string, P> = {}
ROOMS.forEach(r => r.ids.forEach((id, k) => (HOME[id] = [r.x + (k ? 2.2 : -2.2), r.side * 7.4])))
const IDS = Object.keys(HOME)
// chỗ tụ tập ở sảnh: nhóm 0 và 3 ngồi, nhóm 1 và 2 đứng
const GROUPS = [-12, -5, 5, 12]
const OFF: P[] = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const SLOTS: P[] = GROUPS.flatMap(x => OFF.map(([a, b]) => [x + a, b] as P))
const taken: Record<string, number> = {}
const arrived = new Set<string>()
const POS: Record<string, THREE.Vector3> = {}
const CHAT = ['abc@#xyz', '😄', '🤔', '☕', '👍', '!?#$%', '😂', '💡', 'zxc&*?', '🎉']
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
const load = (id: string): P | null => { try { return JSON.parse(localStorage.getItem('vo-' + id) || 'null') } catch { return null } }
const keep = (id: string) => { try { localStorage.setItem('vo-' + id, JSON.stringify([POS[id].x, POS[id].z])) } catch { /* bỏ qua */ } }

// đi theo lối: ghế → giữa phòng → cửa → sảnh → cửa → ghế, không xuyên tường
function route(from: THREE.Vector3, to: P) {
  const col = (x: number) => -12 + Math.max(0, Math.min(3, Math.round((x + 12) / 8))) * 8
  const inA = Math.abs(from.z) > 4, inB = Math.abs(to[1]) > 4
  const same = inA && inB && col(from.x) === col(to[0]) && from.z * to[1] > 0
  const pts: P[] = []
  if (inA && !same) pts.push([col(from.x), from.z], [col(from.x), Math.sign(from.z) * 3])
  if (inB && !same) pts.push([col(to[0]), Math.sign(to[1]) * 3], [col(to[0]), to[1]])
  return [...pts, to].map(([x, z]) => new THREE.Vector3(x, 0, z))
}

const Mat = ({ c, o = 1 }: { c: string; o?: number }) => <meshStandardMaterial color={c} roughness={.75} transparent={o < 1} opacity={o} />
const B = ({ p, s, c, o = 1 }: { p: V; s: V; c: string; o?: number }) =>
  <RoundedBox position={p} args={s} radius={Math.min(.08, Math.min(...s) * .4)} smoothness={2} castShadow={o === 1} receiveShadow><Mat c={c} o={o} /></RoundedBox>
const Ball = ({ p, r, c, part = Math.PI }: { p: V; r: number; c: string; part?: number }) =>
  <mesh position={p} castShadow><sphereGeometry args={[r, 20, 14, 0, Math.PI * 2, 0, part]} /><Mat c={c} /></mesh>

const Plant = ({ p, h }: { p: P; h: number }) => (
  <group position={[p[0], 0, p[1]]}><B p={[0, .25, 0]} s={[.5, .5, .5]} c="#f4f2f6" /><B p={[0, .5 + h / 2, 0]} s={[.12, h, .12]} c="#8a5a38" />
    <Ball p={[0, .65 + h, 0]} r={.45} c="#3f8f5f" /><Ball p={[.2, .95 + h, 0]} r={.28} c="#58a86b" /></group>)

const Shelf = ({ p }: { p: V }) => (
  <group position={p}>
    {[-1, 1].map(x => <B key={x} p={[x, .8, 0]} s={[.1, 1.6, .45]} c="#7a4b3c" />)}
    {[.35, .9, 1.45].map(y => <group key={y}><B p={[0, y, 0]} s={[2.1, .08, .45]} c="#e0a873" />
      {[-.75, -.55, -.35, .15, .35, .7].map((x, i) => <B key={x} p={[x, y + .2, 0]} s={[.14, .3, .28]} c={['#e8586a', '#3bb8d8', '#f4f2f6', '#35b866'][i % 4]} />)}</group>)}
  </group>)

const Stool = ({ x, z }: { x: number; z: number }) => (
  <group position={[x, 0, z]}><B p={[0, .48, 0]} s={[.65, .14, .65]} c="#f3cd94" />
    {[-.22, .22].flatMap(a => [-.22, .22].map(b => <B key={`${a}${b}`} p={[a, .21, b]} s={[.09, .42, .09]} c="#7a4b3c" />))}</group>)

function Room({ r }: { r: (typeof ROOMS)[number] }) {
  const z = (v: number) => r.side * v
  return (<group>
    <B p={[r.x, .02, z(7)]} s={[7.9, .04, 5.9]} c={r.color} o={.35} />
    <B p={[r.x, .7, z(10)]} s={[8, 1.4, .15]} c="#eeedf4" />
    {[-4, 4].map(x => <B key={x} p={[r.x + x, .6, z(7)]} s={[.15, 1.2, 6]} c="#eeedf4" />)}
    {[-2.5, 2.5].map(x => <B key={x} p={[r.x + x, .4, z(4)]} s={[3, .8, .15]} c={r.color} />)}
    {r.ids.map(id => { const x = HOME[id][0]; return <group key={id}>
      <B p={[x, .85, z(8.35)]} s={[2.4, .1, 1.15]} c="#f6d9b8" />
      {[-1, 1].map(d => <B key={d} p={[x + d, .42, z(8.35)]} s={[.1, .8, .95]} c="#7a4b3c" />)}
      {[-.5, .5].map(d => <group key={d}><B p={[x + d, 1.4, z(8.6)]} s={[.85, .55, .07]} c="#dcdbe6" />
        <B p={[x + d, 1.38, z(8.55)]} s={[.72, .42, .03]} c="#9fb4ee" /><B p={[x + d, 1.02, z(8.62)]} s={[.1, .3, .08]} c="#aaa8b8" /></group>)}
      <B p={[x, .92, z(8.05)]} s={[.7, .04, .25]} c="#ffffff" />
      <B p={[x + .95, 1, z(8.1)]} s={[.16, .2, .16]} c="#ffffff" />
      <B p={[x, .45, z(7.4)]} s={[.75, .14, .7]} c="#f4f2f6" />
      <B p={[x, .95, z(6.98)]} s={[.72, .7, .14]} c="#f4f2f6" />
      <B p={[x, .22, z(7.4)]} s={[.12, .4, .12]} c="#9a98a8" />
      <B p={[x, .06, z(7.4)]} s={[.7, .08, .12]} c="#9a98a8" /><B p={[x, .06, z(7.4)]} s={[.12, .08, .7]} c="#9a98a8" /></group> })}
    {r.name === 'Điều hành' && <><B p={[r.x, .06, z(5.3)]} s={[4, .05, 1.6]} c="#f2cf2e" o={.6} />
      <Html position={[r.x, .2, z(4.6)]} center zIndexRange={[1, 0]}><small style={{ color: '#1d2140', fontWeight: 700, whiteSpace: 'nowrap' }}>Nhận &amp; bàn giao việc</small></Html></>}
    <Shelf p={[r.x, 0, z(9.7)]} />
    <Plant p={[r.x - 3.4, z(4.8)]} h={.4} /><Plant p={[r.x + 3.4, z(9.3)]} h={1.1} />
    <Html position={[r.x, 1.9, z(r.side < 0 ? 10 : 4.2)]} center zIndexRange={[1, 0]}><div className="bubble" style={{ fontSize: 13, background: r.color, color: '#fff', borderRadius: 8 }}>{r.name}</div></Html>
  </group>)
}

const LOOK = ['#4a332b', '#241c1c', '#e8c06a', '#b5481f', '#54423c']
const SHIRT = ['#f2eee8', '#7a2e35', '#2f7a55', '#3d5a99', '#d9822b', '#5b4bd6']

function Person({ id, i }: { id: string; i: number }) {
  const agent = useStore(s => s.agents.find(a => a.id === id))
  const selected = useStore(s => s.selected === id), select = useStore(s => s.select)
  const status = agent?.status ?? 'Idle', busy = status !== 'Idle'
  const root = useRef<THREE.Group>(null), body = useRef<THREE.Group>(null)
  const [view, setView] = useState({ sit: false, walking: false, label: '', say: '' })
  const st = useRef<any>(null)
  if (!st.current) {
    const saved = load(id), p = saved ?? (Math.random() < .5 ? HOME[id] : SLOTS[i])
    POS[id] = new THREE.Vector3(p[0], 0, p[1])
    st.current = { path: [], steps: [], step: null, wait: Math.random() * 6, talk: 0, known: false, busy: false, first: true }
  }
  const home = (label = '') => ({ to: HOME[id], label, stay: 0 })
  const leave = () => { delete taken[id]; arrived.delete(id) }
  const go = (steps: object[]) => { leave(); Object.assign(st.current, { steps, step: null, path: [], wait: 0 }) }
  useEffect(() => {
    if (!agent) return
    const s = st.current, desk: P = [-13.2 + (i % 5) * .6, -5 - Math.floor(i / 5) * .55] // phòng Điều hành
    if (!s.known) { s.known = true; if (busy) go([home()]) }
    else if (busy && !s.busy) go([{ to: desk, label: 'Nhận việc', stay: 1.5 }, home()])
    else if (!busy && s.busy && useStore.getState().tasks.find(t => t.agent === id && ['Completed', 'Failed', 'Cancelled'].includes(t.status))?.status === 'Completed')
      go([{ to: desk, label: '✓ Bàn giao', stay: 2 }])
    s.busy = busy
  }, [busy, !!agent])
  useFrame(({ clock }, dt) => {
    const s = st.current, d = Math.min(dt, .1), pos = POS[id], t = clock.elapsedTime
    if (!s.step && s.steps.length) { s.step = s.steps.shift(); s.path = route(pos, s.step.to); s.wait = s.step.stay || 8 + Math.random() * 14 }
    if (s.path.length) {
      const next: THREE.Vector3 = s.path[0], gap = pos.distanceTo(next), move = d * 3.5
      if (gap <= move) { pos.copy(next); s.path.shift(); if (!s.path.length) keep(id) }
      else { root.current!.rotation.y = Math.atan2(next.x - pos.x, next.z - pos.z); pos.lerp(next, move / gap) }
    } else {
      s.wait -= d
      if (s.wait <= 0) {
        if (s.step && s.steps.length) s.step = null
        else if (!busy) {
          s.step = null
          if (Math.random() < .4) go([home()])
          else {
            const free = SLOTS.map((_, k) => k).filter(k => !Object.entries(taken).some(([o, v]) => o !== id && v === k))
            const social = free.filter(k => Object.values(taken).some(v => Math.floor(v / 4) === Math.floor(k / 4)))
            const k = pick(social.length && Math.random() < .7 ? social : free)
            go([{ to: SLOTS[k], label: '', stay: 0 }]); taken[id] = k
          }
        } else s.step = null
      }
      if (taken[id] !== undefined) arrived.add(id)
    }
    const walking = s.path.length > 0, slot = taken[id], group = slot === undefined ? -1 : Math.floor(slot / 4)
    const atHome = !walking && pos.distanceTo(new THREE.Vector3(HOME[id][0], 0, HOME[id][1])) < .1
    const sit = atHome || (!walking && (group === 0 || group === 3))
    if (!walking) root.current!.rotation.y = atHome ? (HOME[id][1] < 0 ? Math.PI : 0) : group >= 0 ? Math.atan2(GROUPS[group] - pos.x, -pos.z) : 0
    root.current!.position.copy(pos)
    body.current!.position.y = (sit ? .1 : 0) + (walking || (busy && atHome) ? Math.abs(Math.sin(t * 8 + i)) * .07 : 0)
    s.talk -= d
    let say = view.say
    if (s.talk <= 0) {
      s.talk = 2 + Math.random() * 3
      const company = [...arrived].some(o => o !== id && Math.floor(taken[o] / 4) === group)
      say = !walking && group >= 0 && company && Math.random() < .6 ? pick(CHAT) : ''
    }
    if (walking || busy) say = ''
    const label = s.step?.label ?? ''
    if (sit !== view.sit || walking !== view.walking || label !== view.label || say !== view.say) setView({ sit, walking, label, say })
  })
  const { sit, label, say } = view, hair = LOOK[i % 5], shirt = SHIRT[i % 6]
  return (
    <group ref={root} onClick={e => { e.stopPropagation(); select(id) }}>
      {selected && <mesh position={[0, .06, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[.6, .75, 28]} /><meshBasicMaterial color="#6fe0ff" /></mesh>}
      <group ref={body}>
        {[-.15, .15].map(x => <B key={x} p={sit ? [x, .5, .28] : [x, .22, 0]} s={sit ? [.2, .2, .5] : [.2, .44, .22]} c="#4a4f63" />)}
        <mesh position={[0, .78, 0]} castShadow><capsuleGeometry args={[.28, .25, 5, 14]} /><Mat c={shirt} /></mesh>
        <Ball p={[0, 1.42, 0]} r={.42} c="#e9b596" />
        <group position={[0, 1.45, -.03]} rotation={[-.45, 0, 0]}><Ball p={[0, 0, 0]} r={.46} c={hair} part={Math.PI * .52} /></group>
        {[-.15, .15].map(x => <Ball key={x} p={[x, 1.4, .4]} r={.04} c="#2a1d1a" />)}
      </group>
      <Html position={[0, 2.35, 0]} center zIndexRange={[2, 0]}>
        {say ? <span className="bubble" style={{ fontSize: 14 }}>{say}</span>
          : <button className="badge" style={{ background: busy ? '#e8586a' : selected ? '#2563c9' : '#3d4266', fontSize: 11, padding: '1px 6px' }} onClick={() => select(id)}>{id}{(busy || label) && <small>{label || (status === 'Waiting for approval' ? 'Chờ duyệt' : 'Đang làm')}</small>}</button>}
      </Html>
    </group>)
}

function Lobby() {
  return (<>
    <B p={[0, -.1, 0]} s={[32.4, .2, 20.4]} c="#d9d5ea" />
    {GROUPS.map((x, g) => <group key={x}>
      <B p={[x, .72, 0]} s={[.9, .12, .9]} c="#fbfaff" /><B p={[x, .76, 0]} s={[.6, .08, .6]} c="#e78ae0" />
      <B p={[x, .35, 0]} s={[.16, .7, .16]} c="#7a4b3c" /><B p={[x, .9, 0]} s={[.16, .2, .16]} c="#ffffff" />
      {(g === 0 || g === 3) && OFF.map(([a, b]) => <Stool key={`${a}${b}`} x={x + a} z={b} />)}</group>)}
    <group position={[0, 0, 0]}><B p={[0, .35, 0]} s={[3, .45, 1]} c="#f1eef6" /><B p={[0, .8, -.4]} s={[3, .6, .25]} c="#f1eef6" />
      {[-1.5, 1.5].map(x => <B key={x} p={[x, .55, 0]} s={[.28, .55, 1]} c="#f1eef6" />)}</group>
    {[-15.4, -8.5, 8.5, 15.4].map(x => <Plant key={x} p={[x, 0]} h={1.5} />)}
  </>)
}

function Rig() {
  const view = useStore(s => s.view), selected = useStore(s => s.selected), size = useThree(s => s.size)
  const controls = useThree(s => s.controls) as any
  const goal = useRef<[THREE.Vector3, THREE.Vector3] | null>(null)
  useEffect(() => {
    const k = Math.max(1, 1.45 / (size.width / size.height)), p = POS[selected] ?? new THREE.Vector3()
    const v: Record<string, [V, V]> = { Overview: [[0, 34 * k, 29 * k], [0, 0, .5]], Meeting: [[0, 13, 15], [0, 0, 0]],
      'Top down': [[0, 46 * k, .1], [0, 0, 0]], Agent: [[p.x + 4, 9, p.z + 9], [p.x, 1, p.z]] }
    const [a, b] = v[view.name] ?? v.Overview
    goal.current = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
  }, [view, selected, size, controls])
  useFrame(({ camera }, dt) => {
    if (!goal.current || !controls) return
    const k = 1 - Math.exp(-5 * dt)
    camera.position.lerp(goal.current[0], k); controls.target.lerp(goal.current[1], k); controls.update()
    if (camera.position.distanceTo(goal.current[0]) < .05) goal.current = null
  })
  return <OrbitControls makeDefault maxPolarAngle={1.35} onStart={() => (goal.current = null)} />
}

export default function Scene() {
  const dark = useStore(s => s.dark), high = useStore(s => s.high)
  return (
    <Canvas key={String(high)} flat shadows={high} dpr={high ? [1, 2] : 1} camera={{ position: [0, 34, 29], fov: 32 }}>
      <color attach="background" args={[dark ? '#1d1848' : '#362c7c']} />
      <ambientLight intensity={dark ? 1.4 : 1.9} />
      <directionalLight position={[6, 18, 10]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={20} shadow-camera-bottom={-20} />
      <Lobby />
      {ROOMS.map(r => <Room key={r.name} r={r} />)}
      {IDS.map((id, i) => <Person key={id} id={id} i={i} />)}
      <Rig />
    </Canvas>)
}

import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import Scene from './Scene'
import { useStore, connect, Task, Agent } from './store'
import './style.css'

const VI: Record<string, string> = { Assigned: 'Đã giao', 'In Progress': 'Đang làm', 'Waiting for Approval': 'Chờ duyệt', Completed: 'Hoàn thành', Failed: 'Lỗi', Cancelled: 'Đã huỷ' }
const DONE = ['Completed', 'Failed', 'Cancelled']
const PAGES = [['📊', 'Tổng quan'], ['🏢', 'Văn phòng 3D'], ['📦', 'Sản phẩm'], ['🎬', 'Edit Video'], ['📈', 'Chứng khoán'], ['🕘', 'Hoạt động']]
type A = Agent & { dept?: string }

function exportCsv(tasks: Task[]) {
  const cell = (v: unknown) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`
  const text = [['ID', 'Công việc', 'Nhân viên', 'Trạng thái', 'Kết quả'], ...tasks.map(t => [t.id, t.title, t.agent, VI[t.status], t.result])].map(r => r.map(cell).join(',')).join('\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = 'bao-cao.csv'; a.click()
  URL.revokeObjectURL(a.href)
}

function App() {
  const s = useStore()
  const [page, setPage] = useState('Tổng quan'), [query, setQuery] = useState(''), [dept, setDept] = useState('')
  const [title, setTitle] = useState(''), [sensitive, setSensitive] = useState(false), [msg, setMsg] = useState('')
  const [size, setSize] = useState(6), [n, setN] = useState(0), [video, setVideo] = useState<{ name: string; url: string }[]>([])
  useEffect(connect, [])
  const agents = s.agents as A[]
  const deptOf = (id: string) => agents.find(a => a.id === id)?.dept ?? ''
  const post = async (url: string, body?: object) => {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
      setMsg(r.ok ? '' : `Yêu cầu thất bại (${r.status})`); return r.ok
    } catch { setMsg('Không kết nối được backend'); return false }
  }
  const list = s.tasks.filter(t => (!dept || deptOf(t.agent) === dept) && `${t.title} ${t.agent}`.toLowerCase().includes(query.toLowerCase()))
  const shown = page === 'Sản phẩm' ? list.filter(t => t.status === 'Completed') : list
  const pages = Math.max(1, Math.ceil(shown.length / size)), cur = Math.min(n, pages - 1)
  const count = (...x: string[]) => list.filter(t => x.includes(t.status)).length
  const top = agents.map(a => ({ a, done: list.filter(t => t.agent === a.id && t.status === 'Completed').length })).filter(x => x.done).sort((x, y) => y.done - x.done).slice(0, 3)

  const table = <div className="panel">
    <div className="tr th"><span>Công việc</span><span>Nhân viên</span><span>Trạng thái</span><span>Tiến độ</span><span /></div>
    {!shown.length && <p className="muted">Chưa có dữ liệu.</p>}
    {shown.slice(cur * size, (cur + 1) * size).map(t => <div className="tr" key={t.id}>
      <span><b>{t.title}</b><small>{page === 'Sản phẩm' ? t.result : `#${t.id}`}</small></span>
      <span>{t.agent}<small>{deptOf(t.agent)}</small></span><span>{VI[t.status]}</span><span><progress max={100} value={t.progress} /></span>
      <span>{t.status === 'Waiting for Approval' && <button onClick={() => post(`/api/tasks/${t.id}/approve`)}>Duyệt</button>}
        {!DONE.includes(t.status) && <button onClick={() => post(`/api/tasks/${t.id}/cancel`)}>Huỷ</button>}</span>
    </div>)}
    <div className="pager"><span className="muted">{shown.length} bản ghi</span>
      <select value={size} onChange={e => setSize(+e.target.value)}>{[6, 12, 24].map(x => <option key={x} value={x}>{x} dòng</option>)}</select>
      <button disabled={!cur} onClick={() => setN(cur - 1)}>‹ Trước</button><span>{cur + 1}/{pages}</span><button disabled={cur >= pages - 1} onClick={() => setN(cur + 1)}>Sau ›</button></div>
  </div>

  const assign = <div className="panel row">
    <select value={s.selected} onChange={e => useStore.setState({ selected: e.target.value })}>{agents.map(a => <option key={a.id} value={a.id}>{a.id} · {a.dept}</option>)}</select>
    <input className="grow" maxLength={200} value={title} placeholder="Giao việc mới…" onChange={e => setTitle(e.target.value)} />
    <label><input type="checkbox" checked={sensitive} onChange={e => setSensitive(e.target.checked)} /> Cần duyệt</label>
    <button disabled={!title.trim() || !s.online} onClick={async () => { if (await post('/api/tasks', { title, agent: s.selected, sensitive })) setTitle('') }}>Giao việc</button>
  </div>

  return (
    <div className="shell">
      <div className="rail">{PAGES.map(([icon, p]) => <button key={p} title={p} aria-label={p} className={page === p ? 'on' : ''} onClick={() => setPage(p)}>{icon}</button>)}</div>
      <div className="side"><h3>🏢 Virtual Office</h3>{PAGES.map(([icon, p]) => <button key={p} className={page === p ? 'on' : ''} onClick={() => setPage(p)}>{icon} {p}</button>)}
        <p className="muted">{s.online ? '🟢 Đã kết nối' : '🔴 Mất kết nối'}</p></div>
      <main>
        <input className="search" value={query} placeholder="🔍 Tìm công việc hoặc nhân viên…" onChange={e => { setQuery(e.target.value); setN(0) }} />
        <div className="row"><h1 className="grow">{page}</h1>
          <select value={dept} onChange={e => { setDept(e.target.value); setN(0) }}><option value="">Tất cả phòng ban</option>{[...new Set(agents.map(a => a.dept))].map(d => <option key={d}>{d}</option>)}</select>
          <button disabled={!shown.length} onClick={() => exportCsv(shown)}>⤓ Xuất CSV</button></div>
        {msg && <p role="alert">{msg}</p>}
        <div className={page === 'Văn phòng 3D' ? 'office' : 'office off'}><Scene />
          <div className="row views">{[['Overview', 'Toàn cảnh'], ['Meeting', 'Sảnh'], ['Top down', 'Trên cao'], ['Agent', 'Nhân viên']].map(([v, l]) => <button key={v} onClick={() => useStore.setState({ view: { name: v } })}>{l}</button>)}</div></div>
        {page === 'Văn phòng 3D' && assign}
        {page === 'Tổng quan' && <>
          <div className="cards">{[['Hoàn thành', count('Completed')], ['Đang thực hiện', count('Assigned', 'In Progress')], ['Chờ duyệt', count('Waiting for Approval')]].map(([k, v]) => <div className="panel" key={k}>{k}<strong>{v}</strong><small>Trong 50 việc gần nhất</small></div>)}</div>
          <div className="panel"><b>Nhân viên nổi bật</b><div className="cards">{top.map(({ a, done }) => <div className="panel" key={a.id}><b>{a.id}</b><small>{a.dept} · {done} việc xong</small></div>)}</div>{!top.length && <p className="muted">Chưa có việc hoàn thành.</p>}</div>
          {assign}{table}</>}
        {(page === 'Sản phẩm' || page === 'Hoạt động') && table}
        {page === 'Hoạt động' && <div className="panel">{s.events.map(e => <p key={e.id}>{e.text}</p>)}</div>}
        {page === 'Edit Video' && <>
          <div className="panel"><b>Thư viện video</b><p className="muted">Chọn video trong máy để xem. File không được tải lên đâu cả và sẽ mất khi tải lại trang.</p>
            <input type="file" accept="video/*" multiple onChange={e => setVideo(Array.from(e.target.files ?? []).map(f => ({ name: f.name, url: URL.createObjectURL(f) })))} /></div>
          <div className="cards">{video.map(v => <div className="panel" key={v.url}><video src={v.url} controls /><small>{v.name}</small></div>)}</div></>}
        {page === 'Chứng khoán' && <div className="panel"><b>Sàn giao dịch: chưa kết nối</b><p>Chưa có dữ liệu giá hay lệnh thật. Cần chọn sàn hoặc công ty chứng khoán có API, rồi thêm phần kết nối ở backend (khoá API không đặt trong trình duyệt).</p></div>}
        <p className="muted">Việc giao thủ công đang chạy giả lập, chưa có AI thật.</p>
      </main>
    </div>)
}
createRoot(document.getElementById('root')!).render(<App />)

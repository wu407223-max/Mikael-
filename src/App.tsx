import { useEffect, useMemo, useRef, useState } from 'react'
import { GlobeMap, type GlobeHandle, type MapLabel } from '@/globe/GlobeMap.tsx'
import { Button } from '@/components/ui/button.tsx'
import { Input } from '@/components/ui/input.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx'
import { countryById } from '@/data/countries/index.ts'
import { provinces } from '@/data/provinces.ts'
import {
  isCountryNameCorrect,
  isProvinceNameCorrect,
  judgeProvinceBoth,
} from '@/data/quiz.ts'
import { normalize } from '@/lib/match.ts'
import { createClickGate } from '@/lib/gesture.ts'
import { HELP_KEY, emptyProgress, loadProgress, saveProgress } from '@/lib/storage.ts'
import type { ChinaMode, Country, DashCollection, GeoCollection, ModeKey, Province, Scope } from '@/types.ts'
import { modeKey } from '@/types.ts'

type Panel =
  | null
  | { type: 'quiz'; id: string }
  | { type: 'fact'; id: string }
  | { type: 'result'; id: string; tone: 'ok' | 'bad' | 'reveal'; title: string; detail: string }

type Place = { kind: 'country'; data: Country } | { kind: 'province'; data: Province }

const provinceById = new Map(provinces.map((province) => [province.id, province]))

function placeOf(scope: Scope, id: string): Place | null {
  if (scope === 'world') {
    const data = countryById.get(id)
    return data ? { kind: 'country', data } : null
  }
  const data = provinceById.get(id)
  return data ? { kind: 'province', data } : null
}

function indexGeo(collection: GeoCollection | null) {
  const map = new Map<string, GeoCollection['features'][number]['properties']>()
  for (const feature of collection?.features ?? []) map.set(feature.properties.id, feature.properties)
  return map
}

export default function App() {
  const globeRef = useRef<GlobeHandle>(null)
  const gateRef = useRef(createClickGate())
  const composingRef = useRef(false)
  const [scope, setScope] = useState<Scope>('world')
  const [chinaMode, setChinaMode] = useState<ChinaMode>('name')
  const [progress, setProgress] = useState(loadProgress)
  const [panel, setPanel] = useState<Panel>(null)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [nameInput, setNameInput] = useState('')
  const [abbrInput, setAbbrInput] = useState('')
  const [capitalInput, setCapitalInput] = useState('')
  const [shake, setShake] = useState(false)
  const [query, setQuery] = useState('')
  const [helpOpen, setHelpOpen] = useState(() => localStorage.getItem(HELP_KEY) !== '1')
  const [resetOpen, setResetOpen] = useState(false)
  const [bearing, setBearing] = useState(-18)
  const [imageryNote, setImageryNote] = useState('卫星影像')
  const [world, setWorld] = useState<GeoCollection | null>(null)
  const [worldMicro, setWorldMicro] = useState<GeoCollection | null>(null)
  const [china, setChina] = useState<GeoCollection | null>(null)
  const [chinaMicro, setChinaMicro] = useState<GeoCollection | null>(null)
  const [dash, setDash] = useState<DashCollection | null>(null)
  const [loadError, setLoadError] = useState('')

  const key: ModeKey = modeKey(scope, chinaMode)
  const modeProgress = progress[key]
  const solved = useMemo(() => new Set(modeProgress.solved), [modeProgress.solved])
  const revealed = useMemo(() => new Set(modeProgress.revealed), [modeProgress.revealed])
  const total = scope === 'world' ? countryById.size : provinces.length
  const regions = scope === 'world' ? world : china
  const micro = scope === 'world' ? worldMicro : chinaMicro
  const geoIndex = useMemo(() => indexGeo(regions), [regions])
  const activePlace = activeId ? placeOf(scope, activeId) : null

  useEffect(() => {
    saveProgress(progress)
  }, [progress])

  useEffect(() => {
    let cancelled = false
    const geo = (name: string) => `${import.meta.env.BASE_URL}geo/${name}`
    Promise.all([
      fetch(geo('world.json')).then((response) => response.json()),
      fetch(geo('micro.json')).then((response) => response.json()),
      fetch(geo('china.json')).then((response) => response.json()),
      fetch(geo('china-micro.json')).then((response) => response.json()),
      fetch(geo('china-dash.json')).then((response) => response.json()),
    ])
      .then(([worldData, microData, chinaData, chinaMicroData, dashData]) => {
        if (cancelled) return
        setWorld(worldData)
        setWorldMicro(microData)
        setChina(chinaData)
        setChinaMicro(chinaMicroData)
        setDash(dashData)
      })
      .catch(() => {
        if (!cancelled) setLoadError('地理数据未能载入，请刷新页面后重试。')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      const typing = target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
      if (event.key === 'Escape') {
        setPanel(null)
        setActiveId(null)
        return
      }
      if (typing) return
      if (event.key === '+' || event.key === '=') globeRef.current?.zoomBy(0.7)
      if (event.key === '-' || event.key === '_') globeRef.current?.zoomBy(-0.7)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const labels = useMemo<MapLabel[]>(() => {
    const items: MapLabel[] = []
    for (const id of new Set([...modeProgress.solved, ...modeProgress.revealed])) {
      const point = geoIndex.get(id)
      const place = placeOf(scope, id)
      if (!point || !place) continue
      const kind = solved.has(id) ? 'solved' : 'revealed'
      const text =
        place.kind === 'country'
          ? place.data.short
          : chinaMode === 'name'
            ? place.data.name
            : `${place.data.abbr} · ${place.data.capital}`
      items.push({ id, text, lon: point.lon, lat: point.lat, kind, span: point.span })
    }
    return items
  }, [chinaMode, geoIndex, modeProgress.revealed, modeProgress.solved, scope, solved])

  function clearInputs() {
    setNameInput('')
    setAbbrInput('')
    setCapitalInput('')
  }

  function markSolved(id: string) {
    setProgress((current) => {
      const mode = current[key]
      if (mode.solved.includes(id)) return current
      return {
        ...current,
        [key]: {
          solved: [...mode.solved, id],
          revealed: mode.revealed.filter((item) => item !== id),
        },
      }
    })
  }

  function markRevealed(id: string) {
    setProgress((current) => {
      const mode = current[key]
      if (mode.solved.includes(id) || mode.revealed.includes(id)) return current
      return { ...current, [key]: { ...mode, revealed: [...mode.revealed, id] } }
    })
  }

  function answerText(place: Place) {
    if (place.kind === 'country') return `${place.data.short}（${place.data.name}）`
    if (chinaMode === 'both') return `${place.data.name}　简称 ${place.data.abbr}　${place.data.kind === '直辖市' || place.data.kind === '特别行政区' ? '行政中心' : '省会'} ${place.data.capital}`
    return place.data.name
  }

  function openSingle(id: string) {
    const place = placeOf(scope, id)
    if (!place) return
    clearInputs()
    if (solved.has(id)) {
      setPanel({ type: 'result', id, tone: 'ok', title: '已答对', detail: answerText(place) })
      return
    }
    setPanel({ type: 'quiz', id })
  }

  function openFact(id: string) {
    if (!placeOf(scope, id)) return
    setPanel({ type: 'fact', id })
  }

  function reveal(id: string) {
    const place = placeOf(scope, id)
    if (!place) return
    if (!solved.has(id)) markRevealed(id)
    setPanel({
      type: 'result',
      id,
      tone: solved.has(id) ? 'ok' : 'reveal',
      title: solved.has(id) ? '已答对' : '已揭晓',
      detail: solved.has(id) ? answerText(place) : `${answerText(place)}。揭晓不计入答对。`,
    })
  }

  function onRegionClick(id: string) {
    setActiveId(id)
    gateRef.current.click(id, { single: openSingle, double: openFact, triple: reveal })
  }

  function onEmptyClick() {
    gateRef.current.cancel()
    setPanel(null)
    setActiveId(null)
  }

  function switchScope(next: Scope) {
    if (next === scope) return
    gateRef.current.cancel()
    setScope(next)
    setPanel(null)
    setActiveId(null)
    setQuery('')
    globeRef.current?.frame(next)
  }

  function switchChinaMode(next: ChinaMode) {
    if (next === chinaMode) return
    gateRef.current.cancel()
    setChinaMode(next)
    setPanel(null)
    clearInputs()
  }

  function submit() {
    const retrying = panel?.type === 'result' && panel.tone === 'bad'
    if (!activePlace || (!retrying && panel?.type !== 'quiz')) return
    if (activePlace.kind === 'country') {
      if (isCountryNameCorrect(activePlace.data, nameInput)) {
        markSolved(activePlace.data.id)
        setPanel({ type: 'result', id: activePlace.data.id, tone: 'ok', title: '回答正确', detail: answerText(activePlace) })
      } else {
        setShake(true)
        window.setTimeout(() => setShake(false), 360)
        setPanel({ type: 'result', id: activePlace.data.id, tone: 'bad', title: '回答不正确', detail: '可以改一改再提交。连续点同一地区三次可揭晓，揭晓不计为答对。' })
      }
      return
    }
    if (chinaMode === 'name') {
      if (isProvinceNameCorrect(activePlace.data, nameInput)) {
        markSolved(activePlace.data.id)
        setPanel({ type: 'result', id: activePlace.data.id, tone: 'ok', title: '回答正确', detail: answerText(activePlace) })
      } else {
        setShake(true)
        window.setTimeout(() => setShake(false), 360)
        setPanel({ type: 'result', id: activePlace.data.id, tone: 'bad', title: '回答不正确', detail: '名称不匹配。可试试通称、全称，或连续点三次揭晓。' })
      }
      return
    }
    const judged = judgeProvinceBoth(activePlace.data, abbrInput, capitalInput)
    if (judged.ok) {
      markSolved(activePlace.data.id)
      setPanel({ type: 'result', id: activePlace.data.id, tone: 'ok', title: '回答正确', detail: answerText(activePlace) })
      return
    }
    setShake(true)
    window.setTimeout(() => setShake(false), 360)
    const detail = judged.abbrOk ? '简称正确，省会或行政中心不正确。' : judged.capitalOk ? '省会或行政中心正确，简称不正确。' : '简称和省会都不正确。'
    setPanel({ type: 'result', id: activePlace.data.id, tone: 'bad', title: '尚未答对', detail })
  }

  function flyTo(id: string) {
    const point = geoIndex.get(id)
    if (!point) return
    globeRef.current?.flyTo(point.lon, point.lat, point.zoom)
    setActiveId(id)
    gateRef.current.cancel()
    openSingle(id)
    setQuery('')
  }

  const searchPool = scope === 'world' ? [...countryById.values()] : provinces
  const results = query.trim()
    ? searchPool
        .filter((item) => {
          const needle = normalize(query)
          const haystack = [item.name, item.short, ...item.aliases].map((part) => normalize(part))
          return haystack.some((part) => part.includes(needle))
        })
        .slice(0, 8)
    : []

  const factPlace = panel?.type === 'fact' ? placeOf(scope, panel.id) : null
  const quizPlace = panel && panel.type !== 'fact' ? placeOf(scope, panel.id) : null

  return (
    <div className={`app-shell ${panel ? 'sheet-open' : ''}`}>
      <GlobeMap
        ref={globeRef}
        scope={scope}
        regions={regions}
        micro={micro}
        dash={dash}
        solvedIds={modeProgress.solved}
        revealedIds={modeProgress.revealed}
        activeId={activeId}
        labels={labels}
        onRegionClick={onRegionClick}
        onEmptyClick={onEmptyClick}
        onBearing={setBearing}
        onImageryFallback={() => setImageryNote('备用云量影像')}
      />
      <div className="scanlines" />
      <header className="hud topbar">
        <div className="panel" style={{ padding: 12 }}>
          <div className="brand-row">
            <div className="brand">
              <h1>寰宇识图</h1>
              <p>三维地理测验</p>
            </div>
            <div className="seg" role="group" aria-label="地图范围">
              <button type="button" aria-pressed={scope === 'world'} onClick={() => switchScope('world')}>世界</button>
              <button type="button" aria-pressed={scope === 'china'} onClick={() => switchScope('china')}>中国</button>
            </div>
            {scope === 'china' ? (
              <div className="seg" role="group" aria-label="中国测验模式">
                <button type="button" aria-pressed={chinaMode === 'name'} onClick={() => switchChinaMode('name')}>省名</button>
                <button type="button" aria-pressed={chinaMode === 'both'} onClick={() => switchChinaMode('both')}>简称+省会</button>
              </div>
            ) : null}
            <div className="progress-block">
              <div>答对 <strong>{modeProgress.solved.length}/{total}</strong></div>
              <div className="progress-track" aria-hidden="true">
                <span style={{ width: `${(modeProgress.solved.length / total) * 100}%` }} />
              </div>
              <div style={{ color: '#ffd59a', fontSize: 12, marginTop: 4 }}>揭晓 {modeProgress.revealed.length}</div>
            </div>
          </div>
          <div className="control-row" style={{ marginTop: 10 }}>
            <div className="search-wrap">
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={scope === 'world' ? '搜索国家，例如 中国、英国' : '搜索省级行政区，例如 广东、内蒙古'}
                aria-label="搜索并定位"
              />
              {results.length > 0 ? (
                <div className="panel search-results">
                  {results.map((item) => (
                    <button key={item.id} type="button" onClick={() => flyTo(item.id)}>
                      <b>{item.short}</b>
                      <span style={{ color: '#8eb4c9' }}>　{item.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <Button variant="secondary" onClick={() => setHelpOpen(true)}>帮助</Button>
            <Button variant="outline" onClick={() => setResetOpen(true)}>重置</Button>
          </div>
        </div>
      </header>

      <div className="side-tools">
        <Button variant="secondary" size="icon" aria-label="放大" onClick={() => globeRef.current?.zoomBy(0.7)}>+</Button>
        <Button variant="secondary" size="icon" aria-label="缩小" onClick={() => globeRef.current?.zoomBy(-0.7)}>−</Button>
        <button type="button" className="compass panel" aria-label="恢复正北" onClick={() => globeRef.current?.resetBearing()}>
          <i style={{ transform: `translateX(-50%) rotate(${-bearing}deg)` }} />
        </button>
        <Button variant="secondary" onClick={() => globeRef.current?.frame(scope)}>复位</Button>
      </div>

      {!panel ? (
        <div className="legend panel">
          <span><i className="open" />未作答</span>
          <span><i className="solved" />已答对</span>
          <span><i className="revealed" />已揭晓</span>
        </div>
      ) : null}
      <div className="status-chip panel">影像：{imageryNote}</div>

      {quizPlace && panel && panel.type !== 'fact' ? (
        <section className={`sheet panel ${shake ? 'shake' : ''}`} aria-live="polite">
          <div className="kicker">{quizPlace.kind === 'country' ? quizPlace.data.continent : `${quizPlace.data.region} · ${quizPlace.data.kind}`}</div>
          <h2>{panel.type === 'quiz' ? '请作答' : panel.title}</h2>
          {panel.type !== 'result' || panel.tone === 'bad' ? (
            <p style={{ color: '#9ec8d8', margin: '4px 0 0' }}>
              {scope === 'world'
                ? '输入该国的中文通称或官方全称。'
                : chinaMode === 'name'
                  ? '输入省级行政区官方名称，通称也可以。'
                  : '简称和省会（或首府、行政中心）都要正确。'}
            </p>
          ) : null}
          {panel.type === 'quiz' || (panel.type === 'result' && panel.tone === 'bad') ? (
            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (composingRef.current) return
                submit()
              }}
              onCompositionStart={() => {
                composingRef.current = true
              }}
              onCompositionEnd={() => {
                composingRef.current = false
              }}
              style={{ display: 'grid', gap: 8, marginTop: 12 }}
            >
              {scope === 'china' && chinaMode === 'both' ? (
                <>
                  <Input value={abbrInput} onChange={(event) => setAbbrInput(event.target.value)} placeholder="简称，如 粤、内蒙古" aria-label="简称" autoComplete="off" />
                  <Input value={capitalInput} onChange={(event) => setCapitalInput(event.target.value)} placeholder="省会或行政中心，如 广州" aria-label="省会或行政中心" autoComplete="off" />
                </>
              ) : (
                <Input
                  value={nameInput}
                  onChange={(event) => setNameInput(event.target.value)}
                  placeholder={scope === 'world' ? '例如：中国、美利坚合众国' : '例如：广东省、内蒙古'}
                  aria-label="名称"
                  autoFocus
                  autoComplete="off"
                />
              )}
              <div style={{ display: 'flex', gap: 8 }}>
                <Button type="submit">提交</Button>
                <Button type="button" variant="secondary" onClick={() => openFact(quizPlace.kind === 'country' ? quizPlace.data.id : quizPlace.data.id)}>查看资料</Button>
                <Button type="button" variant="ghost" onClick={onEmptyClick}>关闭</Button>
              </div>
            </form>
          ) : (
            <div style={{ marginTop: 12 }}>
              <Button variant="secondary" onClick={() => openFact(quizPlace.kind === 'country' ? quizPlace.data.id : quizPlace.data.id)}>查看资料</Button>
              <Button variant="ghost" onClick={onEmptyClick}>关闭</Button>
            </div>
          )}
          {panel.type === 'result' ? <div className={`feedback ${panel.tone === 'ok' ? 'ok' : panel.tone === 'reveal' ? 'reveal' : 'bad'}`}>{panel.detail}</div> : null}
          {revealed.has(quizPlace.kind === 'country' ? quizPlace.data.id : quizPlace.data.id) && !solved.has(quizPlace.kind === 'country' ? quizPlace.data.id : quizPlace.data.id) ? (
            <p style={{ color: '#ffd59a', fontSize: 13 }}>该地区已揭晓，答对后仍会计入进度。</p>
          ) : null}
        </section>
      ) : null}

      {factPlace ? (
        <section className="sheet panel" aria-label="资料卡片">
          <div className="kicker">资料</div>
          <h2>{factPlace.data.short}</h2>
          <p style={{ margin: '4px 0 0', color: '#b7dff0' }}>{factPlace.data.name}</p>
          <div className="field-grid">
            {factPlace.kind === 'country' ? (
              <>
                <div className="field"><b>国体</b>{factPlace.data.facts.stateForm}</div>
                <div className="field"><b>政体</b>{factPlace.data.facts.government}</div>
                <div className="field"><b>面积</b>{factPlace.data.facts.area}</div>
                <div className="field"><b>人口</b>{factPlace.data.facts.population}</div>
                <div className="field"><b>简称</b>{factPlace.data.facts.abbr}</div>
                <div className="field"><b>标识性建筑</b>{factPlace.data.facts.landmark}</div>
                <div className="field"><b>文学作品</b>{factPlace.data.facts.literature}</div>
              </>
            ) : (
              <>
                <div className="field"><b>简称</b>{factPlace.data.facts.abbr}</div>
                <div className="field"><b>民族</b>{factPlace.data.facts.peoples}</div>
                <div className="field"><b>著名建筑景点</b>{factPlace.data.facts.landmarks}</div>
              </>
            )}
          </div>
          <p style={{ color: '#7f9eae', fontSize: 12 }}>面积与人口为近年公开统计的约数，供识图学习使用。</p>
          <Button variant="secondary" onClick={onEmptyClick}>关闭</Button>
        </section>
      ) : null}

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>怎样使用寰宇识图</DialogTitle>
            <DialogDescription>单击、双击和三击互不抢答，地图可旋转缩放。</DialogDescription>
          </DialogHeader>
          <div className="field-grid">
            <div className="field"><b>单击</b>选中地区并输入中文名称。中国地图还可切换到简称加省会。</div>
            <div className="field"><b>双击</b>打开简况卡片，内容包括国体、政体或省级简称、民族与景点。</div>
            <div className="field"><b>连点三次</b>揭晓答案，地区标成琥珀色“已揭晓”，不计入答对。</div>
            <div className="field"><b>操作地球</b>拖动旋转，滚轮或双指缩放，右键或双指可调整倾角。手机请用右侧按钮。</div>
          </div>
          <DialogFooter>
            <Button
              onClick={() => {
                localStorage.setItem(HELP_KEY, '1')
                setHelpOpen(false)
              }}
            >
              开始识图
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>重置进度</DialogTitle>
            <DialogDescription>进度只保存在这台设备的浏览器里。</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="secondary"
              onClick={() => {
                setProgress((current) => ({ ...current, [key]: { solved: [], revealed: [] } }))
                setPanel(null)
                setResetOpen(false)
              }}
            >
              清除当前测验
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setProgress(emptyProgress())
                setPanel(null)
                setResetOpen(false)
              }}
            >
              清除全部进度
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!regions && !loadError ? <div className="loading-screen"><div className="panel" style={{ padding: 24 }}>正在校准轨道与边界…</div></div> : null}
      {loadError ? <div className="error-screen"><div className="panel" style={{ padding: 24 }}>{loadError}</div></div> : null}
    </div>
  )
}

'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { TooltipContentProps } from 'recharts'
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent'
import { Icon } from '@/components/Icon'
import { FirebaseSetupNotice } from '@/components/FirebaseSetupNotice'
import { isFirebaseConfigured } from '@/lib/firebase'
import { averageScore, fetchDailyStats, healthScore, localDateKey, type DailyStats } from '@/lib/stats'
import { useAnonymousUser } from '@/hooks/useAnonymousUser'

// 차트 색: 테마 초록 (dataviz 검증 통과: #fffefa 표면 대비 3:1 이상)
const SERIES_COLOR = '#4f7c3f'
const GRID_COLOR = '#e9eedd'
const AXIS_TEXT = '#748077'
const DAYS = 7
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']

function formatDuration(sec: number) {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (h > 0) return `${h}시간 ${m}분`
  return `${m}분`
}

function dayLabel(dateKey: string) {
  const d = new Date(`${dateKey}T00:00:00`)
  return `${d.getMonth() + 1}/${d.getDate()} (${WEEKDAYS[d.getDay()]})`
}

interface Point { label: string; axis: string; value: number | null; detail: string }

function ChartTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const point = payload?.[0]?.payload as Point | undefined
  if (!active || !point || point.value === null) return null
  return <div className="chart-tooltip"><strong>{point.label}</strong><span><i style={{ background: SERIES_COLOR }} />{point.value}점</span><small>{point.detail}</small></div>
}

export default function DashboardPage() {
  const { user, error: authError } = useAnonymousUser()
  const uid = user?.uid ?? null
  const [days, setDays] = useState<DailyStats[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!uid) return
    const from = new Date()
    from.setDate(from.getDate() - (DAYS - 1))
    fetchDailyStats(uid, localDateKey(from))
      .then(setDays)
      .catch((err) => {
        console.error('자세 기록 불러오기 실패:', err)
        setError('자세 기록을 불러오지 못했어요.')
      })
  }, [uid])

  const view = useMemo(() => {
    if (!days) return null
    const byDate = new Map(days.map((d) => [d.date, d]))
    const todayKey = localDateKey()
    const today = byDate.get(todayKey)

    // 최근 7일 (기록 없는 날은 빈 칸)
    const weekly: Point[] = Array.from({ length: DAYS }, (_, i) => {
      const date = new Date()
      date.setDate(date.getDate() - (DAYS - 1 - i))
      const key = localDateKey(date)
      const d = byDate.get(key)
      const score = d ? healthScore(d) : null
      return { label: dayLabel(key), axis: `${date.getMonth() + 1}/${date.getDate()}`, value: score, detail: d ? `거북목 ${d.slouchCount}회 · 자세 확인 ${formatDuration(d.scoreCount)}` : '기록 없음' }
    })

    // 오늘 시간대별 평균 자세 점수 (기록이 있는 첫 시간 ~ 마지막 시간)
    const hourKeys = Object.keys(today?.hours ?? {}).map(Number).filter((h) => (today!.hours[h].scoreCount ?? 0) > 0)
    const hourly: Point[] = []
    if (today && hourKeys.length > 0) {
      for (let h = Math.min(...hourKeys); h <= Math.max(...hourKeys); h++) {
        const bucket = today.hours[String(h)]
        const avg = bucket ? averageScore(bucket) : null
        hourly.push({ label: `${h}시`, axis: `${h}시`, value: avg === null ? null : Math.round(avg), detail: bucket ? `거북목 ${bucket.slouchCount}회 · ${formatDuration(bucket.scoreCount)} 측정` : '기록 없음' })
      }
    }

    // 오늘을 뺀 지난 기록의 평균 건강 점수 (비교용)
    const pastScores = days.filter((d) => d.date !== todayKey).map(healthScore).filter((s): s is number => s !== null)
    const pastAverage = pastScores.length ? Math.round(pastScores.reduce((a, b) => a + b, 0) / pastScores.length) : null

    return { today, todayScore: today ? healthScore(today) : null, pastAverage, weekly, hourly }
  }, [days])

  const statusMessage = authError ?? error

  return <main id="main-content" className="room-main">
    <div className="room-breadcrumb">나의 공간 <span>/</span> 자세 기록</div>
    <div className="room-title-row">
      <div className="room-title"><span className="room-symbol"><Icon name="leaf" size={24} /></span><h1>나의 자세 기록</h1></div>
      <Link href="/" className="leave-button"><Icon name="door" size={17} />대기실로</Link>
    </div>

    {!isFirebaseConfigured ? <FirebaseSetupNotice />
      : statusMessage ? <p className="field-error">{statusMessage}</p>
      : !view ? <p className="dash-empty">기록을 불러오고 있어요…</p>
      : <>
        <section className="dash-tiles" aria-label="오늘의 요약">
          <div className="dash-hero">
            <span className="dash-label">오늘의 자세 건강 점수</span>
            <span className="dash-hero-value">{view.todayScore ?? '–'}<small>{view.todayScore !== null && '점'}</small></span>
            <span className="dash-delta">
              {view.todayScore !== null && view.pastAverage !== null
                ? `지난 ${DAYS - 1}일 평균 ${view.pastAverage}점 대비 ${view.todayScore - view.pastAverage >= 0 ? '▲' : '▼'} ${Math.abs(view.todayScore - view.pastAverage)}점`
                : view.todayScore === null ? '오늘은 아직 자세 기록이 없어요' : '비교할 지난 기록이 아직 없어요'}
            </span>
          </div>
          <div className="dash-tile"><span className="dash-label">거북목 감지</span><span className="dash-value">{view.today?.slouchCount ?? 0}회</span></div>
          <div className="dash-tile"><span className="dash-label">집중 시간</span><span className="dash-value">{formatDuration(view.today?.focusSec ?? 0)}</span></div>
          <div className="dash-tile"><span className="dash-label">자세 확인 시간</span><span className="dash-value">{formatDuration(view.today?.scoreCount ?? 0)}</span></div>
        </section>

        <section className="dash-card" aria-labelledby="hourly-title">
          <div className="dash-card-heading"><h2 id="hourly-title">오늘 시간대별 자세 점수</h2><span>시간대별 평균 · 100점 만점</span></div>
          {view.hourly.length === 0
            ? <p className="dash-empty">스터디룸에서 카메라를 켜면 오늘의 자세 흐름이 그려져요.</p>
            : <div className="dash-chart">
              <ResponsiveContainer width="100%" height={240}>
                <AreaChart data={view.hourly} margin={{ top: 12, right: 16, bottom: 0, left: -12 }}>
                  <CartesianGrid vertical={false} stroke={GRID_COLOR} />
                  <XAxis dataKey="axis" tick={{ fill: AXIS_TEXT, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID_COLOR }} />
                  <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: AXIS_TEXT, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip content={ChartTooltip} cursor={{ stroke: AXIS_TEXT, strokeWidth: 1 }} />
                  <Area type="monotone" dataKey="value" stroke={SERIES_COLOR} strokeWidth={2} fill={SERIES_COLOR} fillOpacity={0.1}
                    dot={view.hourly.length <= 2 ? { r: 4, fill: SERIES_COLOR, stroke: '#fffefa', strokeWidth: 2 } : false}
                    activeDot={{ r: 5, fill: SERIES_COLOR, stroke: '#fffefa', strokeWidth: 2 }} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>}
        </section>

        <section className="dash-card" aria-labelledby="weekly-title">
          <div className="dash-card-heading"><h2 id="weekly-title">최근 {DAYS}일 자세 건강 점수</h2><span>하루 평균 자세 점수 − 시간당 거북목 횟수 × 2 (최대 20점 감점)</span></div>
          {view.weekly.every((p) => p.value === null)
            ? <p className="dash-empty">아직 기록이 없어요. 스터디룸에서 카메라를 켜고 공부하면 기록이 쌓여요.</p>
            : <div className="dash-chart">
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={view.weekly} margin={{ top: 12, right: 16, bottom: 0, left: -12 }}>
                  <CartesianGrid vertical={false} stroke={GRID_COLOR} />
                  <XAxis dataKey="axis" tick={{ fill: AXIS_TEXT, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID_COLOR }} interval={0} />
                  <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: AXIS_TEXT, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip content={ChartTooltip} cursor={{ fill: '#eef2e6' }} />
                  <Bar dataKey="value" fill={SERIES_COLOR} barSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>}
          <details className="dash-table">
            <summary>표로 보기</summary>
            <div className="dash-table-scroll">
              <table>
                <thead><tr><th scope="col">날짜</th><th scope="col">건강 점수</th><th scope="col">거북목</th><th scope="col">집중 시간</th><th scope="col">자세 확인 시간</th></tr></thead>
                <tbody>{view.weekly.map((p, i) => {
                  const date = new Date(); date.setDate(date.getDate() - (DAYS - 1 - i))
                  const d = days?.find((x) => x.date === localDateKey(date))
                  return <tr key={p.label}><th scope="row">{p.label}</th><td>{p.value ?? '–'}</td><td>{d ? `${d.slouchCount}회` : '–'}</td><td>{d ? formatDuration(d.focusSec) : '–'}</td><td>{d ? formatDuration(d.scoreCount) : '–'}</td></tr>
                })}</tbody>
              </table>
            </div>
          </details>
        </section>
        <p className="dash-footnote"><Icon name="shield" size={15} />기록은 로그인 없이 이 브라우저에 연결된 익명 계정에 저장돼요. 다른 기기에서는 따로 쌓여요.</p>
      </>}
  </main>
}

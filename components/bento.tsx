// components/bento.tsx — blocos reutilizáveis do visual "Bento" (direção A aprovada em 20/12/2026)
import React, { useState } from 'react'
import { View, Text, StyleSheet, ViewStyle, StyleProp, LayoutChangeEvent, Platform, Dimensions, PixelRatio, useWindowDimensions } from 'react-native'
import Svg, { Circle, Path, Defs, LinearGradient, Stop, Line, Rect, Text as SvgText } from 'react-native-svg'
import { useTheme } from '@/hooks/useTheme'
import { P, mix } from '@/constants/palette'

/** Largura (já dividida pela escala de fonte) a partir da qual as telas usam a grade em blocos. */
export const BENTO_WIDE = 1100

/** Layout largo (PC): grade de 12 colunas em CSS grid. Só existe na web; no celular e em janelas estreitas vale o layout compacto. */
export function isBentoWide() {
  return Platform.OS === 'web' && Dimensions.get('window').width / PixelRatio.getFontScale() >= BENTO_WIDE
}
/** Mesma regra, mas reativa ao tamanho da janela (para componentes que escolhem tamanhos). */
export function useBentoWide() {
  const { width, fontScale } = useWindowDimensions()
  return Platform.OS === 'web' && width / fontScale >= BENTO_WIDE
}

/** Escala de fonte efetiva no celular: o app limita o texto a FONT_CAP (ver app/_layout.tsx), então é isso que ocupa espaço. */
export const FONT_CAP = 1.5
/** Largura mínima (dp, já dividida pela escala efetiva) para dois blocos lado a lado; abaixo disso cada bloco ocupa a linha toda. */
const HALF_MIN_WIDTH = 320
function canSplitRow() {
  const eff = Math.min(PixelRatio.getFontScale(), FONT_CAP)
  return Dimensions.get('window').width / eff >= HALF_MIN_WIDTH
}

/**
 * Grade de blocos. No PC: 12 colunas (CSS grid). No celular: coluna única com quebra de linha
 * (cada `span` abaixo decide se o bloco ocupa a linha toda ou metade dela).
 */
export const grid = (extra?: object) => (isBentoWide()
  ? { display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 16, ...extra }
  : { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'stretch', ...extra }) as any
/**
 * Largura de um bloco: `n` colunas de 12 no PC (e `rows` linhas); no celular `narrow` colunas de 12
 * (12 = linha toda, 6 = metade). Por padrão só blocos de 3 colunas viram metade da linha.
 */
export const span = (n: number, rows?: number, narrow: number = n <= 3 ? 6 : 12) => (isBentoWide()
  ? { gridColumn: `span ${n}`, ...(rows ? { gridRow: `span ${rows}` } : {}) }
  : narrow >= 12 || !canSplitRow() ? { width: '100%', minWidth: 0 } : { flexBasis: '46%', flexGrow: 1, flexShrink: 1, minWidth: 0 }) as any

/** Cores de função: cada tipo de dado tem a sua, o laranja fica só para destaque/ação. */
export const tone = {
  income: '#4ADE80',
  expense: '#F87171',
  warn: '#FDBA74',
  violet: '#A78BFA',
  teal: '#2DD4BF',
  pink: '#F472B6',
  blue: '#60A5FA',
}

/** Paleta do Bento (escuro); o destaque segue a cor principal do Menu → Tema (ver constants/palette.ts). */
export { P, mix } from '@/constants/palette'

let gradientSeq = 0
/** Fundo em degradê diagonal (equivale a linear-gradient(150deg, from, to 70%)). */
export function GradientBg({ from, to, stop = 0.7, radius = 24 }: { from: string; to: string; stop?: number; radius?: number }) {
  const [id] = useState(() => `gb${++gradientSeq}`)
  // A View de fora cobre o card inteiro. No Android/iOS, um "100%" direto num filho absoluto
  // desconta o padding do card e o degradê fica menor que o bloco.
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Svg width="100%" height="100%" preserveAspectRatio="none">
      <Defs><LinearGradient id={id} x1="0" y1="0" x2="0.5" y2="1"><Stop offset="0" stopColor={from} /><Stop offset={stop} stopColor={to} /></LinearGradient></Defs>
      <Rect x="0" y="0" width="100%" height="100%" rx={radius} fill={`url(#${id})`} />
    </Svg>
  </View>
}

const spanFn = span
/** Bloco da grade. `tint` pinta o fundo com um degradê suave da cor; `span` define colunas (grade de 12). */
export function Tile({ children, tint, style, span, testID }: { children: React.ReactNode; tint?: string; style?: StyleProp<ViewStyle>; span?: number; testID?: string }) {
  const { colors } = useTheme()
  const bg = tint ? tint + '1F' : colors.card
  const wide = useBentoWide()
  const { width } = useWindowDimensions()
  // Celular: padding menor (20 deixa só ~100 dp úteis num bloco de meia linha) e `span` pelas mesmas regras de span(); PC mantém a largura em %.
  const spanStyle = !span ? null : wide ? ({ width: `${(span / 12) * 100}%` } as ViewStyle) : (spanFn(span) as ViewStyle)
  const pad = !wide && width < 500 ? { padding: 16 } : null
  return <View testID={testID} style={[s.tile, { backgroundColor: bg, borderColor: tint ? tint + '40' : colors.border }, pad, spanStyle, style]}>{children}</View>
}

/** Linha de blocos que quebra em colunas; use filhos com Tile span ou flex. */
export function Grid({ children, gap = 14, style }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: 'stretch' }, style]}>{children}</View>
}

export function TileTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  const { colors } = useTheme()
  return <View style={s.titleRow}><Text style={[s.title, { color: colors.foreground }]}>{children}</Text>{right}</View>
}

/** Anel de progresso (0..1) com texto no centro. */
export function Ring({ value, size = 120, stroke = 12, color, label, sub, labelScale = 0.22 }: { value: number; size?: number; stroke?: number; color: string; label: string; sub?: string; labelScale?: number }) {
  const { colors } = useTheme()
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value || 0))
  return <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible accessibilityLabel={`${label}${sub ? ', ' + sub : ''}`}>
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.border} strokeWidth={stroke} fill="none" />
      <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </Svg>
    {/* Tamanho preso à geometria do anel: não cresce com a escala de fonte do sistema. */}
    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.foreground, fontSize: size * labelScale, fontWeight: '800', maxWidth: size - stroke * 2 }}>{label}</Text>
    {sub ? <Text allowFontScaling={false} numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 10, maxWidth: size - stroke * 2 }}>{sub}</Text> : null}
  </View>
}

/** Barra horizontal de progresso (0..1). */
export function Bar({ value, color, height = 8 }: { value: number; color: string; height?: number }) {
  const { colors } = useTheme()
  return <View style={{ height, borderRadius: height / 2, backgroundColor: colors.border, overflow: 'hidden' }}><View style={{ height, borderRadius: height / 2, width: `${Math.max(0, Math.min(1, value || 0)) * 100}%`, backgroundColor: color }} /></View>
}

/**
 * Gráfico de linha/área na largura real do bloco. `solidUntil` é o índice onde a linha passa de sólida
 * (realizado) para tracejada (projeção); `marks` são pontos de evento (cor por índice).
 */
export function AreaLine({ points, solidUntil, color, projColor, height = 120, fill = true, marks, todayLabel, bg }: { points: number[]; solidUntil?: number; color: string; projColor?: string; height?: number; fill?: boolean; marks?: { i: number; color: string }[]; todayLabel?: string; bg?: string }) {
  const [width, setWidth] = useState(0)
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))
  // Celular: margem lateral para o círculo de "hoje" e os pontos não serem cortados na borda do Svg (PC fica como era).
  const pad = Platform.OS === 'web' ? 0 : 8
  const top = todayLabel ? 16 : 6
  const bottom = 6
  if (points.length < 2) return <View style={{ height, alignSelf: 'stretch' }} onLayout={onLayout} />
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1
  const x = (i: number) => pad + (i / (points.length - 1)) * Math.max(0, width - pad * 2)
  const y = (v: number) => top + (1 - (v - min) / span) * (height - top - bottom)
  const cut = solidUntil === undefined ? points.length - 1 : Math.max(0, Math.min(points.length - 1, solidUntil))
  const path = (from: number, to: number) => points.slice(from, to + 1).map((v, i) => `${i ? 'L' : 'M'}${x(from + i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  const gid = `al${color.replace('#', '')}`
  return <View style={{ height, alignSelf: 'stretch' }} onLayout={onLayout}>
    {width > 0 && <Svg width={width} height={height}>
      <Defs><LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity="0.45" /><Stop offset="1" stopColor={color} stopOpacity="0" /></LinearGradient></Defs>
      {fill && <Path d={`${path(0, cut)} L${x(cut).toFixed(1)},${height} L${x(0).toFixed(1)},${height} Z`} fill={`url(#${gid})`} />}
      <Path d={path(0, cut)} stroke={color} strokeWidth={3} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      {cut < points.length - 1 && <Path d={path(cut, points.length - 1)} stroke={projColor || color} strokeWidth={2.5} strokeDasharray="3 7" strokeLinecap="round" fill="none" />}
      {todayLabel && <>
        <Line x1={x(cut)} x2={x(cut)} y1={14} y2={height} stroke="#52525B" strokeWidth={1} strokeDasharray="2 4" />
        <Circle cx={x(cut)} cy={y(points[cut])} r={7} fill={bg || P.bg} stroke={color} strokeWidth={3} />
        <SvgText x={Math.min(Math.max(x(cut), 28), Math.max(28, width - 28))} y={10} textAnchor="middle" fontSize={11} {...(Platform.OS === 'web' ? { fontFamily: 'Plus Jakarta Sans, Segoe UI, sans-serif' } : {})} fill={P.text2}>{todayLabel}</SvgText>
      </>}
      {(marks || []).map(m => <Circle key={m.i} cx={x(m.i)} cy={y(points[m.i])} r={4} fill={m.color} />)}
    </Svg>}
  </View>
}

/** Mini-gráfico sem destaque, para dentro de blocos pequenos. */
export function Spark({ points, color, height = 36 }: { points: number[]; color: string; height?: number }) {
  return <AreaLine points={points} color={color} height={height} fill={false} />
}

/** Etiqueta arredondada (ex.: "+ R$ 4.555,60 no mês"). */
export function Pill({ children, color }: { children: React.ReactNode; color: string }) {
  return <View style={{ alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: color + '26', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ color, fontWeight: '700', fontSize: 13 }}>{children}</Text></View>
}

const s = StyleSheet.create({
  tile: { borderRadius: 24, borderWidth: 1, padding: 20, gap: 8, minWidth: 0, overflow: 'hidden' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
})

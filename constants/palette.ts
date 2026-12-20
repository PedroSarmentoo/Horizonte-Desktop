// constants/palette.ts — paleta do visual "Bento" (escuro). As cores de destaque (accent, hero, navActive...)
// seguem a cor principal escolhida em Menu → Tema: o ThemeProvider chama applyPrimary() a cada mudança.
// P é um objeto mutável de propósito: assim todas as telas Bento continuam usando `P.accent` etc.
// e passam a refletir a cor principal sem precisar trocar cada uso (use sempre dentro de render/estilo inline,
// nunca dentro de StyleSheet.create, que é calculado uma vez só).

/** Mistura duas cores hex (t = 0..1 em direção a `b`). */
export function mix(a: string, b: string, t: number) {
  const pa = a.replace('#', '').match(/.{2}/g)!.map(v => parseInt(v, 16))
  const pb = b.replace('#', '').match(/.{2}/g)!.map(v => parseInt(v, 16))
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')
}

/** Cor principal de fábrica (laranja); com ela a paleta fica exatamente a do protótipo aprovado. */
export const DEFAULT_PRIMARY = '#FF6D00'

/** Paleta exata do protótipo A (Bento escuro). */
export const P = {
  bg: '#0E0E10', rail: '#0A0A0B', card: '#17171A', line: '#26262B', railLine: '#1F1F23',
  text: '#F4F4F5', text2: '#D4D4D8', muted: '#A1A1AA',
  accent: '#FF8A3D', accentSoft: '#FDBA74', brand: '#FF6D00',
  heroA: '#2A1606', heroLine: '#3A2410', navActive: '#2A1A0C', navActiveLine: '#5A3410',
  up: '#4ADE80', upSoft: '#86EFAC', upBg: '#12301D',
  down: '#F87171', downSoft: '#FCA5A5', downBg: '#3D1A1A',
  cat: ['#A1A1AA', '#F87171', '#FB923C', '#4ADE80', '#60A5FA'],
}

const luma = (hex: string) => {
  const [r, g, b] = hex.replace('#', '').match(/.{2}/g)!.map(v => parseInt(v, 16))
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

/** Clareia a cor até ela ficar legível sobre o fundo escuro (azul, roxo e preto escuros demais não apareceriam). */
function readableOnDark(hex: string, min: number) {
  let c = hex
  for (let i = 0; i < 20 && luma(c) < min; i++) c = mix(c, '#FFFFFF', 0.08)
  return c
}

/** Recalcula as cores de destaque da paleta a partir da cor principal. Idempotente e barata. */
export function applyPrimary(primary: string) {
  if (!/^#[0-9a-fA-F]{6}$/.test(primary) || primary.toUpperCase() === DEFAULT_PRIMARY) {
    Object.assign(P, { accent: '#FF8A3D', accentSoft: '#FDBA74', brand: DEFAULT_PRIMARY, heroA: '#2A1606', heroLine: '#3A2410', navActive: '#2A1A0C', navActiveLine: '#5A3410' })
    return
  }
  const accent = readableOnDark(mix(primary, '#FFFFFF', 0.18), 0.5)
  Object.assign(P, {
    accent,
    accentSoft: mix(accent, '#FFFFFF', 0.4),
    brand: primary,
    heroA: mix(P.bg, accent, 0.1),
    heroLine: mix(P.bg, accent, 0.17),
    navActive: mix(P.bg, accent, 0.12),
    navActiveLine: mix(P.bg, accent, 0.3),
  })
}

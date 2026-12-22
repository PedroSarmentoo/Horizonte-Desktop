// lib/webFont.ts — carrega a fonte Plus Jakarta Sans (do protótipo aprovado) no app web/PC, sem depender de internet.
import { Platform } from 'react-native'
import { Asset } from 'expo-asset'

const FILES: [number, any][] = [
  [400, require('../assets/fonts/PlusJakartaSans-400Regular.ttf')],
  [500, require('../assets/fonts/PlusJakartaSans-500Medium.ttf')],
  [600, require('../assets/fonts/PlusJakartaSans-600SemiBold.ttf')],
  [700, require('../assets/fonts/PlusJakartaSans-700Bold.ttf')],
  [800, require('../assets/fonts/PlusJakartaSans-800ExtraBold.ttf')],
]

export const FONT_STACK = "'Plus Jakarta Sans', 'Segoe UI', system-ui, sans-serif"

export function installWebFont() {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('horizonte-font')) return
  const faces = FILES.map(([weight, mod]) => `@font-face{font-family:'Plus Jakarta Sans';font-weight:${weight};font-style:normal;font-display:swap;src:url('${Asset.fromModule(mod).uri}') format('truetype')}`).join('\n')
  // Só textos comuns (dir="auto"); os ícones usam a própria fonte, definida em linha, e não são afetados.
  // Campos: o [dir] é necessário para vencer a classe do react-native-web, que define a fonte do sistema.
  const style = document.createElement('style')
  style.id = 'horizonte-font'
  style.textContent = `${faces}\nhtml body div[dir="auto"], html body span[dir="auto"], html body input[dir], html body textarea[dir]{font-family:${FONT_STACK}}`
  document.head.appendChild(style)
}

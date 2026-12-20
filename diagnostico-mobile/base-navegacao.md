# Diagnóstico mobile — base compartilhada e navegação (360 dp, fontScale 1.5–2)

Arquivo:linha = estado ANTES das correções. Status: [OK] corrigido, [DEV] só dá para conferir no aparelho, [—] não alterado.

## bento.tsx
1. `span()` (l.34) — `flexBasis: '46%'` + gap 12: com fontScale ≥1.3 o bloco de meia linha tem ~100 dp úteis (padding 20) e o texto estoura/quebra por letra. [OK] meia linha só se largura/escala efetiva ≥ 320 dp; senão linha toda.
2. `Tile` prop `span` (l.64) — `width: 50%` + `gap` do pai ⇒ 2 blocos nunca cabem na mesma linha (50%+50%+gap). [OK] no celular usa as regras de `span()`; PC igual.
3. `Tile` padding 20 fixo (l.142) — come ~25% de um bloco de meia linha. [OK] 16 dp no celular (<500 dp).
4. `Ring` (l.88-89) — texto = size×0.22 escalado pela fonte do sistema ⇒ no fontScale 2 o número passa do anel. [OK] `allowFontScaling={false}` + `adjustsFontSizeToFit` + maxWidth.
5. `AreaLine` — círculo "hoje" e pontos em x=0/x=width cortados pelo Svg (l.118-126); rótulo "hoje" centralizado cortado perto da borda; `fontFamily` com lista CSS não existe no nativo; wrapper sem `alignSelf:'stretch'` ficava com largura 0 (nunca desenhava) se o pai fosse row. [OK] margem lateral de 8 dp (só nativo), rótulo preso a 28 dp das bordas, fontFamily só na web, `alignSelf:'stretch'`.
6. `Pill` — sem maxWidth ⇒ texto longo vaza. [OK] maxWidth 100%. `TileTitle` — título sem flexShrink espremia o conteúdo à direita. [OK]
7. `GradientBg` (l.54) — Svg 100% com `preserveAspectRatio="none"` sem viewBox é inócuo; funciona no Android. [—] conferir no aparelho se o degradê aparece.

## DesktopShell (barra de abas do celular)
8. Rótulos das abas (l.~125) sem `numberOfLines`/limite de escala: "Horizonte" a 11sp×2 passa dos ~72 dp da aba. [OK] 1 linha, `maxFontSizeMultiplier` 1.15, `minWidth:0`.
9. FAB com `bottom: 86` fixo — a barra cresce com a fonte e o botão sobrepunha as abas. [OK] bottom = altura medida da barra + 16.
10. O FAB cobre o fim das listas — depende de `paddingBottom` em cada tela (agentes das telas). [—]

## Global
11. Sem limite de escala de fonte: fontScale 2 estoura cabeçalhos/botões em todas as telas. [OK] `maxFontSizeMultiplier = 1.5` padrão em Text/TextInput (`app/_layout.tsx`); `FONT_CAP` em bento.tsx deve acompanhar. Compromisso: texto acima de 1.5× não cresce mais.
12. Barra de status/navegação — `styles.xml` tinha statusBar `#1E1E1E`, janela `#121212`, splash `#1E1E1E` (app é `#0E0E10`) ⇒ faixas de cor diferentes e flash ao abrir; `userInterfaceStyle: automatic` com tema forçado escuro ⇒ teclado/diálogos/Switch claros no celular em modo claro. [OK] app.json (dark, fundos #0E0E10), `Appearance.setColorScheme('dark')` quando FORCE_DARK, `StatusBar backgroundColor`, e `android/` (styles/colors: status #0E0E10, navegação #0A0A0B = cor da barra de abas). **`/android` é gitignored/gerado**: ao refazer `expo prebuild` essas duas edições nativas se perdem (só `app.json` persiste; a cor da barra de navegação não tem equivalente sem `expo-navigation-bar`, que não está instalado).
13. `StorageGate` usava `#121212`. [OK] `P.bg`.
14. Edge-to-edge: Expo 52 não ativa por padrão; `SafeAreaView` (index.tsx) com edges top/bottom está correto. [DEV] se o aparelho for Android 15 (edge-to-edge forçado) conferir inset da barra de gestos.
15. onboarding.tsx — usa useWindowDimensions e SafeAreaView; cores fixas (rosa/amarelo) fora da paleta, não quebra layout. [—] [DEV] conferir texto com fonte grande.
16. SyncButton/CloudSyncPanel/webFont — só web/PC; sem efeito no celular. [—]

## Fonte Plus Jakarta Sans no celular
Hoje só carregada na web. No nativo seria `useFonts` do `expo-font` (já instalado) com os 5 TTF de `assets/fonts` (~0,5–0,6 MB no APK). Custo real: (a) RN nativo não faz peso por `fontWeight` com fonte custom — é preciso um `fontFamily` por peso (`PlusJakartaSans_700Bold` etc.), ou seja, tocar em todo `fontWeight` do app ou patch em Text; (b) segurar a splash até carregar; (c) larguras de texto mudam ⇒ rever quebras. Benefício só estético. Recomendação: não vale agora; se quiser, fazer depois com um componente `Text` global e só 3 pesos (500/700/800).

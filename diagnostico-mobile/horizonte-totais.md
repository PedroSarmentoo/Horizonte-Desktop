# Diagnóstico mobile — Horizonte e Totais (360 dp, fontScale 1.5–2)

Análise por leitura de código (sem aparelho). Linhas referem-se ao estado ANTES da correção. Todas as correções preservam o PC (>=1100 / web largo).

## Causa comum
`app/index.tsx` já envolve tudo em `SafeAreaView edges=[top,left,right,bottom]`; telas que somam `insets` de novo ganham faixa dupla. Textos com valores em R$ sem `numberOfLines`/`adjustsFontSizeToFit` quebram ou estouram em tiles estreitos; `flexBasis` fixo (420/520/380) e `minWidth: 260` pensados para o PC.

## HorizonteScreen.tsx
- L99 (2x): `paddingBottom: Math.max(24, insets.bottom+12)` — duplica a área segura inferior. → 24.
- L97: título do mês 17 px sem `numberOfLines`; com fontScale 2 quebra em 2 linhas e desalinha a barra. → 1 linha + `adjustsFontSizeToFit`.
- L143–147: métricas do herói em `flexWrap` com `gap 24`, sem `maxWidth`; valor longo (R$ -12.345,67 · dia 20) estoura. → `maxWidth:100%`, gaps menores.
- L156–158: três tiles `flex:1, minWidth:140` → 2 por linha com ~100 dp úteis; "R$ 12.345,67" em 22 px quebra/vaza. → no celular linha inteira + `adjustsFontSizeToFit`.
- L167: coluna do dia com `width:44` fixa; com fonte grande corta. → `minWidth`. L168: `flex:1` sem `minWidth:0` fazia chips vazarem.
- Grade de meses (L99): linhas de 44 dp fixas e colunas de 32 dp; rótulos sem limite de escala cortam com fontScale 2. → `maxFontSizeMultiplier`, coluna do dia 36. `scrollTo` ignorava o cabeçalho de 42 dp (rolava ~1 linha a menos). → `42 + idx*44`.
- Modais: `ModalTitle` sem `flex:1` (título longo empurra o X); valor da lista do dia sem limite (sobrepõe descrição). → corrigidos.
- `renderDay`, `Summary` e vários estilos (`overview`, `summary`…) são código morto (lista antiga) — não mexidos.

## TotaisScreen.tsx
- L162 (`TileTitle right={seletor}`): título + 3 botões (Débito/Crédito/Total) na mesma linha → vaza em 360 dp. → no celular seletor abaixo do título, largura total, botões 44 dp de altura.
- L120/129/135: `heroValue` 44 px e `bigValue` 28 px sem `numberOfLines` → "R$ 123.456,78" quebra em duas linhas. → 1 linha + ajuste (hero 40).
- L171: coluna da legenda com `flex:1, minWidth:260` (em 320 dp vaza; com `flex:1` sem minWidth ficaria espremida ao lado da rosca). → no celular `width:100%`, rosca centralizada.
- L169: total no centro da rosca (17 px) sem limite; com fontScale 2 invade o anel. → largura limitada ao miolo + ajuste.
- L174: nome da maior categoria e valor lado a lado sem `flex/numberOfLines` → sobrepõem. L179: chips `flexBasis:150` → `45%` no celular.
- L84 `cardFlex`: sem `minWidth:0/maxWidth:100%`. → adicionado.
- WidePeriod: legenda sem `flexWrap`; rótulo do eixo (altura fixa 22) corta com fontScale 2 (12 barras em ~290 dp); data `width:42` e valor sem limite nas transações da barra; texto "Clique" no toque. → corrigidos (`maxFontSizeMultiplier 1.1`, gap menor, `minWidth`, "Toque").
- Topo: título do período (L68), `pendingText` (L71) sem `flexShrink`/ajuste → estouram em fontScale alto. → corrigido.
- Picker de mês: título sem limite de linhas; células fixas 31%. → `numberOfLines`, `flexGrow`.
- `PeriodBarChart.tsx` e `CategoryDonutChart.tsx` estão importados mas NÃO renderizados (a tela usa WidePeriod/WideCategory) — código morto, sem alteração.

## CategoryTransactionsModal.tsx
- Título da categoria sem `flexShrink`/linhas (nome longo vaza); total 24 px sem ajuste; `margin:20` do card. → corrigidos. Cabeçalho usa `insets.top` dentro de `Modal` não translúcido (Android): pode haver espaço extra — só conferível no aparelho.

## TotaisLayoutScreen.tsx / HomeLayoutScreen.tsx
- `paddingTop: Math.max(insets.top,20)` e `paddingBottom: insets.bottom+80` → área segura DUPLICADA (já há SafeAreaView). → 16 / 48.
- Setas ↑↓ com `padding:4` (~28 dp, abaixo de 44 dp) → botões 44×44. Título sem `flexShrink`.

## HomeLayoutModal.tsx
- Não é importado por ninguém (código morto); sem alteração (sem `Switch` tema, setas 24 dp sem área de toque).

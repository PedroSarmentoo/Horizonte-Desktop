# Diagnóstico mobile — Contas e Cartões (360 dp, fontScale 1,5–2)

Análise por leitura do código. Nada foi conferido no aparelho. Linhas são do código ANTES da correção.

## CartaoScreen.tsx
1. **L176 `Tile flex: 8` (Itens da fatura)**: no celular a linha é uma coluna de altura automática. `flex: 8` vira `flexBasis: 0`, e o bloco colapsa e corta a lista (o Tile tem `overflow: hidden`). Era o maior quebra-tudo da tela. **Corrigido**: `fx(8)`, que só vale no PC.
2. **L173 `alignSelf: 'flex-start'` (Gasto por categoria)**: na coluna o bloco encolhia ao tamanho do conteúdo, sem ocupar a largura toda. **Corrigido**: só no PC.
3. **L138/L143 `bigAmount` 44 dp sem `numberOfLines`**: com fontScale 2 o valor chega a 88 dp, quebra no meio do número ou estoura. **Corrigido**: `numberOfLines={1} adjustsFontSizeToFit`.
4. **L148–150 resumo (Ring 110 + textos)**: o texto só recebia `flex: 1` no PC. No celular o Text não encolhia e estourava a largura. **Corrigido**: linha com `flexWrap` e coluna de texto com `flexBasis: 160`, `minWidth: 0`.
5. **L165 cartão com `minWidth: 220`** dentro de coluna. Inofensivo, mas desnecessário. **Corrigido**: só no PC.
6. **L129 título do mês no seletor** (`‹ dezembro de 2026 ›`): o toque não tinha `flexShrink`, e com fontScale 2 empurrava as setas para fora. **Corrigido**: `flexShrink: 1`.
7. **L160 ScrollView sem padding inferior de área segura**: o último bloco ficava sob a barra de gestos. **Corrigido**: `paddingBottom = max(insets.bottom + 32, 48)`.
8. L227 `true ? bentoView : <FlatList…>` e `header` são código morto. Não foram mexidos.

## ContasBento.tsx
1. **L167/L209 `Card flex: 1` dentro de wrapper de altura automática** (cartão de conta e cartão de crédito): o mesmo colapso de `flexBasis: 0`, e o conteúdo era cortado pelo `overflow: hidden`. **Corrigido**: `flexGrow: 1`. No PC o wrapper é item da grade e continua esticando.
2. **L116–117 mini-cartões de Entradas e Saídas** lado a lado, cada um `flex: 1`. Com fontScale 2 ficam com cerca de 130 dp e o texto aperta. **Corrigido**: `flexWrap` no celular, com `flexBasis: 130`.
3. **L129–130 linha de fatura por cartão**: o nome não tinha `flex`/`numberOfLines`, então um nome longo empurrava o valor. **Corrigido**.
4. **L221–224 fatura aberta e "com parcelas"** (30 dp mais valor): com valores grandes ou fontScale 1,5 o lado direito estourava. **Corrigido**: `flexWrap` com `gap` no celular e `numberOfLines`.
5. **L227 "R$ x de R$ y" e "limite livre"**: dois Text sem `flexShrink`. **Corrigido**.
6. **L210–219 cabeçalho do cartão**: `marginLeft: 14` nos ícones e a pílula soltos quando a linha quebra. **Corrigido**: no celular a margem some e a pílula fica à esquerda.
7. **hitSlop 8 em ícones de 17 dp**: a área de toque ficava em cerca de 33 dp. **Corrigido**: hitSlop 12 (cerca de 41 dp). O ideal é 48 dp, mas os ícones estão juntos.
8. L112 legenda da distribuição: o nome da conta podia estourar a largura. **Corrigido**: `numberOfLines` e `maxWidth: 100%`.
9. OK: o grid()/span() de bento.tsx vira flex-wrap e os blocos de conta com `span(3, undefined, 12)` ocupam a linha toda; AreaLine/Spark usam onLayout (largura real); o Ring é fixo em 130 e cabe.

## ContasScreen.tsx
1. L271 usa o Bento sempre que há `financialIndex`. O caminho antigo (AccountItem) só aparece sem índice e já é flex simples.
2. Modal de conta (L348+): `paddingTop: insets.top + 16` pode duplicar o espaço no Android, porque o Modal não é translúcido. O conteúdo rolável tem pouco padding inferior (área de gestos). **Só dá para confirmar no aparelho**. Não foi alterado.

## AccountItem.tsx
Layout flex simples. O nome (`accountName`) não tem `numberOfLines`, então um nome longo quebra em várias linhas. É aceitável e só aparece no caminho sem índice. Não foi alterado.

## Depende de bento.tsx (não editado)
- `Tile` com `span` usa `width: %`. Nenhuma tela de Contas usa isso, mas é frágil.
- `GradientBg` usa `width/height "100%"` em Svg absoluto. Funciona no nativo.
- `span()` com `narrow` 6 usa `flexBasis: 46%`, e com `gap` 12 e fontScale 2 as metades ficam apertadas. Contas não usa esse caso.

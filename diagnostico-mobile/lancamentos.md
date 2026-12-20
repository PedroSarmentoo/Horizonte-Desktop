# Diagnóstico mobile — Novo/Editar lançamento e Detalhe do lançamento

Referência: 360 dp, fontScale 1,5–2, Android com teclado. Número de linha = arquivo ANTES das correções.
Caminho do celular = `useBentoWide()` falso → `AddTransactionBento` em coluna única, tela cheia.

## components/addTransactionBento.tsx
1. **Calendário (L604, `calPop`)**: `position: fixed` só existe na web; no Android virava `absolute` com `top/left: 50%` + `transform: 'translate(-50%,-50%)'` relativos ao pequeno bloco das chips de data (não à tela) → calendário deslocado/cortado e sem toque fora dos limites do pai. **Correção:** no celular abre dentro de um `Modal` centralizado (largura `min(340, tela-32)`), alvos de toque de 44 dp, rodapé com quebra de linha.
2. **Listas suspensas (`PopBox`, L486 / `pop` L598)**: `position:absolute; top:100%` dentro do `ScrollView`. Na última linha do formulário (ex.: lista de cartões/projetos) a lista passa do conteúdo → cortada e sem toque no Android; sem `maxHeight` (exceto parcelas). **Correção:** no celular a lista entra no fluxo (empurra o conteúdo).
3. **Pares lado a lado (`two`, L593)**: Cartão+Parcelas e Meta+Projeto em 2 colunas de ~158 dp; ícone 34 + seta + padding deixam ~50 dp ao texto → nomes truncados. **Correção:** coluna única no celular.
4. **Segmento Despesa/Receita/Transferência (L560–561)**: 3 botões com ícone + texto 14 sp; com fontScale 2 "Transferência" estoura/quebra. **Correção:** texto 13, `numberOfLines=1`, `maxFontSizeMultiplier=1.25`, ícone some com fonte >1,3, altura mín. 44.
5. **Valor (`amtInput` L568 + L210)**: 44 sp × fontScale 2 = 88 sp, "1.234.567,89" não cabe. **Correção:** 40 sp e `maxFontSizeMultiplier=1.2`. `autoFocus` abria o teclado ao entrar e cobria o formulário → só no PC.
6. **Barra Cancelar/Salvar (L445–453)**: soma `insets.bottom` mesmo com teclado aberto (vão); texto do botão sem limite de fonte. **Correção:** ouve o teclado; limite de fonte, 2 linhas.
7. **Chips/rótulos/categorias**: sem `numberOfLines`/`maxFontSizeMultiplier` → chips de data/término ("Termina em (opcional)") estouravam a linha. **Correção:** `maxWidth:100%`, texto encolhe com `flexShrink`, limites de escala, altura mín. 40.
8. Botão fechar (X) 36 dp → 44 dp; "Remover data final" sem área de toque → padding.
9. `ScrollView` sem `keyboardDismissMode` → arrastar para dispensar teclado; iOS `automaticallyAdjustKeyboardInsets`.

## app/add-transaction.tsx
- `KeyboardAvoidingView` sem fundo próprio (flash branco/claro nas bordas); agora `#08080A`.
- Calendário do "Termina em" (`renderCalendar`, Modal do tema) funciona no celular; sem mudança.
- **Não alterado:** `behavior='height'` no Android (teste existente o exige). Ver "conferir no aparelho".

## app/transaction/[id].tsx
- Botão Voltar 24 dp sem `accessibilityRole` → 44 dp. Título sem `numberOfLines`.
- Valor 36 sp (72 sp com fontScale 2) sem limite → estourava o cartão: `adjustsFontSizeToFit` + 1 linha.
- `DetailRow` rótulo e valor `flex:1` lado a lado: cada metade ~120 dp, textos longos (Metas, Notas) viravam coluna fina → empilha com fonte >1,3.
- Botões Editar/Excluir em linha: viram coluna com fonte grande; altura mín. 52.

## components/RecurrenceActionModal.tsx
- `paddingBottom: 40` fixo ignorava a barra de navegação; sem rolagem com fonte grande (opções cortadas). Agora `insets.bottom`, `ScrollView`, `maxHeight 92%`, X de 44 dp, `statusBarTranslucent`.

## TagManagementModal / AdjustmentManagementModal
- Cabeçalho: `paddingTop: insets.top+16` dentro de Modal sem `statusBarTranslucent` (duplicava a margem no Android) → `statusBarTranslucent`. Alvos de toque 40/36→44. Título/nomes com `numberOfLines`. Botões do formulário podem quebrar linha; folha de edição com `maxHeight 95%`.

## components/TransactionItem.tsx
- Valor sem limite de linhas (quebrava com fonte grande) → 1 linha com `adjustsFontSizeToFit`; botão "Confirmar" 40 dp de altura mín.

## Dependências de bento.tsx
Usa só `useBentoWide`, `GradientBg`, `P` (sem alteração). Sugestão (não feita): nenhuma obrigatória.

## Só dá para conferir no aparelho
- Teclado no Android com `KeyboardAvoidingView behavior='height'` + `adjustResize` (risco de vão/ajuste duplo; se aparecer, trocar para `undefined` no Android e atualizar o teste `addTransaction.test.tsx` L70).
- Modal do calendário por cima do teclado; sobreposição da barra de navegação nas folhas inferiores (`navigationBarTranslucent`).
- Aparência com fontScale 2 (segmentos/chips).

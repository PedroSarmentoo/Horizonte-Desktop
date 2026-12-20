# Diagnóstico Mobile (Android 360–412 dp, fontScale até 2) — Tela A receber

Arquivos analisados:
- `components/screens/ReceberBento.tsx`
- `components/screens/ReceberScreen.tsx`
- Referência (somente leitura): `components/bento.tsx`, `components/DesktopShell.tsx`, `app/_layout.tsx`

---

## Problemas encontrados

### 1. `components/screens/ReceberBento.tsx`

1. **Colapso de altura dos `TextInput` em coluna (`Nova cobrança`) — linhas 30–33 e 172–176**
   - **Causa:** O helper `field(..., flex = 1)` aplica `flex` diretamente no `TextInput`. No celular (`wide === false`), o container de `Nova cobrança` (linha 172) usa `flexDirection: 'column'` dentro de um `ScrollView` sem altura fixa. No motor Yoga (React Native nativo), `flex: 2 / 3 / 1.3` define `flexBasis: 0` no eixo principal (vertical), fazendo os 4 campos de texto colapsarem ou ficarem achatados/inutilizáveis no Android.
   - **Também:** `TextInput` não define `minHeight: 44` para área de toque confortável no Android.

2. **Estouro horizontal e corte de botões na linha de ações de cada cobrança — linhas 123–128**
   - **Causa:** A linha com valor pendente + botão `Receber` + botão `Remover` usa `flexDirection: 'row'` sem `flexWrap: 'wrap'`. Em 360 dp (largura útil ~266 dp descontando padding do ScrollView, padding do card e marcador lateral), com `fontScale` 1.5–2, a soma do valor (`flex: 1`) e dos dois botões ultrapassa a largura do card; como o card tem `overflow: 'hidden'`, o botão `Remover` é cortado fora da tela.
   - **Também:** O valor pendente (linha 124) não tem `numberOfLines={1}` nem `minWidth: 0`, e o botão `Remover` (linhas 126–127) não garante `minHeight: 44`.

3. **KPIs do Hero espremidos em 3 colunas fixas — linhas 67–73**
   - **Causa:** A linha de resumo (`Cobrado`, `Recebido`, `Em aberto`) usa `flexDirection: 'row'` sem `flexWrap: 'wrap'`, com 3 blocos `flex: 1` e `gap: 12` + `padding: 12`. Em 360 dp (largura útil do card ~290 dp), cada bloco fica com ~88 dp externos e apenas ~64 dp úteis de texto. Com `fontScale` 1.5–2, os rótulos (sem `numberOfLines`) quebram ou estouram e os valores encolhem até ficarem ilegíveis.

4. **Abas de filtro (`Pendentes`, `Recebidos`, `Todos`) sem quebra e abaixo da área de toque — linhas 40–45 e 104–106**
   - **Causa:** `tabBtn` usa `paddingVertical: 6` (altura ~30 dp, abaixo do mínimo recomendado de 44 dp no Android) e o container das 3 abas (linha 106) usa `flexDirection: 'row'` sem `flexWrap: 'wrap'`, podendo estourar a largura do card em 360 dp com fonte ampliada.

5. **Botões (`btn`) abaixo da área de toque e sem proteção contra quebra/estouro de texto — linhas 35–38 e 157–158**
   - **Causa:** `btn` usa `paddingVertical: 10` sem `minHeight: 44` nem `justifyContent: 'center'`, e o `<Text>` interno não tem `textAlign: 'center'` nem `flexShrink: 1`. Em botões longos como `Confirmar recebimento · R$ 1.250,00`, o texto pode alinhar mal ou estourar com `fontScale` alto. Em `Nova cobrança` (linha 177), o botão `Adicionar cobrança` não se estende (`full`) no celular.

6. **Falta de `minWidth: 0` / `flexShrink` / `numberOfLines` em linhas de texto e valores — linhas 65, 84–86, 118–121, 146, 151–153**
   - **Causa:**
     - Linha 65 (`de R$ ...`): sem `flexShrink: 1`.
     - Linha 85–86 (`Por pessoa`): texto da esquerda sem `minWidth: 0` e valor da direita sem `numberOfLines={1}` / `flexShrink: 0` (pode quebrar em 2 linhas com fonte grande).
     - Linha 118–121 (título da cobrança + `Pill`): linha sem `flexWrap: 'wrap'` no celular e `<Text>` sem `minWidth: 0`; com `fontScale` alto, o `Pill` espreme o título.
     - Linha 146 (nome da conta): `<Text>` com `flex: 1` sem `minWidth: 0`.
     - Linha 151–153 (`Só abater`): botão sem `minHeight: 44` e `justifyContent: 'center'`.

7. **Anel `Ring` (`Svg`) com tamanho fixo — linha 97**
   - **Causa:** `Ring` recebe `size={130}` fixo (que gera `<Svg width={130} height={130}>`). Embora o card use `span(3, undefined, 12)` (largura total no celular), reduzir ligeiramente no mobile (`wide ? 130 : 116`) melhora o respiro vertical em telas menores sem alterar o PC.

---

### 2. `components/screens/ReceberScreen.tsx`

1. **Botão `Adicionar cobrança` coberto pelo FAB flutuante no celular — linhas 90 e 169**
   - **Causa:** `DesktopShell` posiciona um FAB de 56×56 dp em `bottom: tabBarHeight + 16` sobre a área da tela no modo compacto (`width / fontScale < 700`). O `ScrollView` da tela usa `paddingBottom: 32` (`styles.content`), insuficiente para rolar o último card (`Nova cobrança`) acima do FAB.

2. **`ScrollView` sem `keyboardShouldPersistTaps="handled"` — linha 90**
   - **Causa:** No Android, ao digitar em `Nova cobrança` ou `Marcar como recebido`, o primeiro toque em botões (`Adicionar cobrança`, `Confirmar recebimento`, contas) apenas fecha o teclado em vez de acionar o botão.

---

## Plano de correção (sem regredir PC >= 1100)

- Manter integralmente `grid()`, `span()` e o layout largo (`wide === true`).
- Em `ReceberBento.tsx`: corrigir `field()` para só aplicar `flex` em linha (`inRow`), usando `alignSelf: 'stretch'` em coluna e `minHeight: 44`; adicionar `flexWrap: 'wrap'` nos KPIs do Hero (no celular), nas abas de filtro e na linha de ações das cobranças; garantir `minHeight: 44` nos botões/abas no celular; adicionar `minWidth: 0`, `flexShrink` e `numberOfLines` onde faltam; ajustar `Ring` para `wide ? 130 : 116`.
- Em `ReceberScreen.tsx`: adicionar `keyboardShouldPersistTaps="handled"` e `paddingBottom: 96` no modo compacto (`winWidth / fontScale < 700`).

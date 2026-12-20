# Diagnóstico Mobile (Android 360–412 dp, fontScale até 2) — Tela Metas

Arquivos analisados:
- `components/screens/MetasBento.tsx`
- `components/screens/MetasScreen.tsx`
- Referência (somente leitura): `components/bento.tsx`

---

## 1. `components/screens/MetasBento.tsx`

1. **Linha 10 (`card`) — Padding horizontal excessivo em telas estreitas**
   - **Causa:** `card` define `padding: 22` para todos os cards. Somado ao `padding: 20` do `ScrollView` em `MetasScreen.tsx`, sobram apenas `276 dp` de largura útil em telas de `360 dp` (apenas o card principal reduz para `padding: 18` na linha 53).

2. **Linhas 21–26 (`Actions`) — Área de toque abaixo de 44 dp e sobreposição de `hitSlop`**
   - **Causa:** Os botões Editar e Excluir têm ícones de `18x18` com `hitSlop={10}` (`38x38 dp`, abaixo do mínimo de `44–48 dp` no Android) e `gap: 14`. Como `10 + 10 = 20 > 14`, as áreas de toque se sobrepõem, favorecendo toque acidental em Excluir.

3. **Linhas 55–64 (Cabeçalho da Meta principal) — Colisão entre título e pílula de previsão**
   - **Causa:** O cabeçalho usa `flexDirection: 'row'` colocando `main.name` (`fontSize: 24`, que vai a `48 dp` em `fontScale=2`) lado a lado com `Pill` (`previsão: ...`) + `Actions` sem `flexShrink: 1` nem `maxWidth` na coluna direita. Em `360 dp` com `fontScale` alto, a pílula esmaga o título (com `numberOfLines={1}`) até poucas letras ou estoura o card.

4. **Linha 66 (`Ring` da Meta principal) — Texto interno do SVG estoura o anel em `fontScale` alto**
   - **Causa:** `Ring` usa `size={150}`, `stroke={13}` (diâmetro interno `124 dp`) e `labelScale={0.2}` (`fontSize: 30`). No Android com `fontScale=2`, o texto `"100%"` cresce para `60 dp` e vaza sobre/fora do círculo SVG.

5. **Linhas 67–80 (Bloco de valores e chips da Meta principal) — Estouro de valores e falta de `minWidth: 0`**
   - **Causa:** O container de valores (linha 67) não tem `minWidth: 0`. O valor principal (`fontSize: 36`, linha 69) pode atingir `72 dp` em `fontScale=2` sem limite de escala (`maxFontSizeMultiplier`), sofrendo corte no Android onde `adjustsFontSizeToFit` tem comportamento limitado. Os dois chips (`Aporte mensal` e `Meses restantes`, linhas 72–79) não têm `flexGrow: 1, flexShrink: 1, minWidth: 0` nem `numberOfLines` nos valores, podendo estourar a largura do card.

6. **Linhas 85–98 (`metas-simular` — Simular aporte) — Colisão horizontal e corte de texto**
   - **Causa:** Cada linha de cenário (linha 91) usa `flexDirection: 'row'` e `justifyContent: 'space-between'` sem `gap`, sem `flexWrap: 'wrap'`, sem `flexShrink: 1` / `minWidth: 0` e sem `numberOfLines`. Em `360 dp` com `fontScale=2`, `"R$ X / mês · atual"` e o prazo colidem e o prazo é cortado pelo `overflow: 'hidden'` do card.

7. **Linhas 100–113 (`others` — Outras metas) — Esmagamento do conteúdo ao lado do `Ring` fixo**
   - **Causa:** O card coloca `Ring` de largura fixa `84 dp` + `gap: 16` + `padding: 22` lado a lado com título + `Actions` + valor + resumo, deixando ~`176 dp` úteis em `360 dp`. Com `fontScale=2`:
     - O texto do `Ring` (`84 * 0.19 * 2 ≈ 32 dp`) estoura o interior do círculo (`66 dp`).
     - A linha do título divide espaço com `Actions`, truncando o nome da meta.
     - `money(i.saved)` (`fontSize: 18`, linha 109) não tem `adjustsFontSizeToFit`/`maxFontSizeMultiplier` e corta valores grandes.
     - O resumo (linha 110) com `numberOfLines={2}` perde aporte e previsão em `fontScale` alto.

8. **Linhas 115–118 (Card "Criar nova meta") — Alinhamento em `fontScale` alto**
   - **Causa:** O texto `"Criar nova meta"` não possui `textAlign: 'center'`, podendo ficar desalinhado quando quebra em 2 linhas com `fontScale=2`.

---

## 2. `components/screens/MetasScreen.tsx`

1. **Linhas 123–137 e 315–328 (Cabeçalho da tela) — Estouro horizontal, área segura justa e botão pequeno**
   - **Causa:** O `<View>` do título/subtítulo (linha 124) não tem `flex: 1, minWidth: 0, flexShrink: 1` e `styles.header` não tem `gap` nem `flexWrap`. Em `360 dp` com `fontScale=2`, o subtítulo empurra o botão `"Nova meta"` para fora da tela. Além disso, `addBtn` (`paddingVertical: 8`) fica com altura ~`34 dp` (< `44 dp` recomendados) e `paddingTop: Math.max(insets.top, 20)` deixa o topo colado na status bar quando `insets.top >= 20`.

2. **Linha 153 e 377 (`emptyBtn`) — Área de toque menor que 44 dp**
   - **Causa:** `paddingVertical: 8` gera botão com ~`36 dp` de altura.

3. **Linhas 174–219 (Layout fallback não-bento) — Falta de `flex: 1, minWidth: 0` e `hitSlop` sobreposto**
   - **Causa:** O bloco título+ícone (linha 175) não tem `flex: 1, minWidth: 0`, podendo empurrar Editar/Excluir; os ícones (`20 dp` + `hitSlop={10}`, `gap: 16`) ficam com `40 dp` e áreas sobrepostas; `valueItem` não tem `minWidth: 0`, `valueText` não tem `numberOfLines`/`adjustsFontSizeToFit`, e `progressText` não tem `flexShrink: 1`.

4. **Linhas 230–237 e 407 (`modalHeader` e `closeBtn`) — `insets.top` em bottom-sheet e botão fechar pequeno**
   - **Causa:** `modalHeader` aplica `paddingTop: Math.max(insets.top, 16)` dentro de um sheet com `justifyContent: 'flex-end'`, desperdiçando espaço vertical no topo do modal; `modalTitle` não tem `flex: 1, minWidth: 0`; `closeBtn` (`24 dp` + `padding: 4` = `32x32 dp`) fica abaixo dos `44 dp` mínimos de toque.

5. **Linhas 280–292 e 427–434 (`colorOption`) — Alvo de toque pequeno no seletor de cores**
   - **Causa:** Cada cor tem `32x32 dp`, abaixo do mínimo de `44 dp` para toque no Android.

6. **Linhas 296–305 e 439–443 (`modalFooter`) — Botão "Salvar Meta" invadido pela barra de navegação Android**
   - **Causa:** `modalFooter` usa `paddingBottom: Platform.OS === 'ios' ? 40 : 20` e ignora `insets.bottom`. Em Android com navegação gestual/edge-to-edge (Expo 52), o botão fica parcialmente sob a barra do sistema.

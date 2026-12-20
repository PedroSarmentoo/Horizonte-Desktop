# Diagnóstico Mobile (Android 360–412 dp, fontScale até 2) — Tela Projetos

Análise estática dos arquivos da tela **Projetos** (`ProjetosBento.tsx`, `ProjetosScreen.tsx` e `ProjectTransactionsModal.tsx`) no contexto Android nativo (largura 360–412 dp, `fontScale` até 2 / cap efetivo 1.5).

---

## 1. `components/screens/ProjetosBento.tsx`

| Linha(s) | Componente / Trecho | Problema encontrado | Causa / Efeito no Android (360–412 dp, fontScale até 2) |
|---|---|---|---|
| L19–27 | `Actions` | Botões de editar/excluir com alvo pequeno (19×19 + `hitSlop` 10 = 39 dp) e sobreposição de toque (`hitSlop` 10+10 = 20 > `gap: 14`). | Abaixo do mínimo recomendado (44–48 dp) e risco de tocar em "Excluir" ao tentar "Editar"; falta `flexShrink: 0`. |
| L46–52 | `Hero` (cabeçalho) | Linha horizontal sem `flexWrap`, coluna do título `<View style={{ flex: 1 }}>` sem `minWidth: 0`, lado a lado com `<Pill>` + `<Actions>`. | Com `fontScale` 1.5–2, a `Pill` ("dentro do orçamento" / "limite estourado") consome ~190–240 dp e esmaga o nome do projeto (`numberOfLines={1}`) ou empurra a coluna direita para fora do card. |
| L53 | `Hero` (corpo) | `flexDirection: wide ? 'row' : 'column'` combinado com `flexWrap: 'wrap'`. | No Yoga/Android, `flexWrap: 'wrap'` em `column` sem altura fixa pode gerar comportamento inesperado; só faz sentido em `row` (`wide`). |
| L55–57 | `Hero` (valor principal) | Container `{ alignSelf: 'stretch' }` sem `minWidth: 0`; valor principal com `fontSize: 34` e `adjustsFontSizeToFit` sem `minimumFontScale`. | No Android, `adjustsFontSizeToFit` frequentemente não reduz o texto como no iOS; valores altos em `fontScale` 1.5–2 truncam com reticências. |
| L59–70 | `Hero` (mini-cards) | Mini-cards ("Restante", "Lançamentos", "Juntei") com `minWidth: 120/100` fixos, sem `flexGrow: 1`, `flexShrink: 1` ou `maxWidth: '100%'`; valores (`fontSize: 17`) sem `numberOfLines={1}`. | Em 360 dp (largura interna ~282 dp) com `fontScale` alto, os valores quebram em múltiplas linhas ou estouram o card, e os blocos ficam desalinhados. |
| L79–85 | `Hero` (legenda de categorias) | Itens da legenda em `flexDirection: 'row'` sem `maxWidth: '100%'`, `<Text>` sem `flexShrink: 1` nem `numberOfLines={1}`, `gap: 16` fixo. | Nomes longos de categoria com `fontScale` alto ultrapassam a largura do card. |
| L97 | `SmallCard` | `padding: 22` fixo em celular. | Desperdiça 44 dp de largura útil em telas de 360 dp (somado aos 40 dp do `ScrollView`). |
| L99–102 | `SmallCard` (cabeçalho) | `flexDirection: 'row'` sem `flexWrap: 'wrap'`; nome do projeto com `flex: 1` sem `minWidth: 0` / `flexShrink: 1` dividindo linha com `<Pill>`. | A `Pill` em `fontScale` 1.5–2 esmaga o nome do projeto para poucos caracteres ou estoura o card. |
| L103 | `SmallCard` (valor) | `fontSize: 28` no celular sem `minimumFontScale`. | Valores grandes truncam no Android com `fontScale` alto. |
| L106–109 | `SmallCard` (rodapé) | `flexDirection: 'row'` sem `gap`; `<Text>` ("Acima do limite: ..." / "Disponível: ...") sem `flex: 1`, `minWidth: 0`, `flexShrink: 1` nem `numberOfLines`. | Texto longo com `fontScale` 1.5–2 empurra `<Actions>` (editar/excluir) para fora do card, ficando cortado por `overflow: 'hidden'`. |
| L145, L152–162 | `ProjetosBento` (últimos lançamentos) | Card com `padding: 22`; ícone circular `38×38` com glifo `fontSize: 16` sem `allowFontScaling={false}` e sem `flexShrink: 0`; coluna central `<View style={{ flex: 1 }}>` sem `minWidth: 0`; subtítulo sem `numberOfLines={1}`; valor à direita sem `flexShrink: 0` nem `numberOfLines={1}`. | Em 360 dp com `fontScale` alto, o ícone estoura o círculo, o subtítulo empurra o layout e o valor monetário quebra em várias linhas ou é esmagado. |

---

## 2. `components/screens/ProjetosScreen.tsx`

| Linha(s) | Componente / Trecho | Problema encontrado | Causa / Efeito no Android (360–412 dp, fontScale até 2) |
|---|---|---|---|
| L30 | `wide` | `windowWidth / fontScale >= 1100` não restringe a `Platform.OS === 'web'` (ao contrário de `useBentoWide()` em `bento.tsx`). | Inconsistência potencial em tablets/telas largas Android; deve seguir `useBentoWide()`. |
| L149–162, L358–362 | `header` e `newProjectBtn` | `styles.header` sem `gap` nem `flexWrap: 'wrap'`; container do título sem `flex: 1, minWidth: 0`; `newProjectBtn` com `paddingVertical: 8` sem `minHeight: 44`. | Em 360 dp com `fontScale` 1.5–2, o título "Projetos" empurra o botão "Novo Projeto" para fora da borda direita; em `fontScale` 1 o botão fica abaixo da área mínima de toque (44 dp). |
| L164, L236, L363 | `ScrollView` | `styles.content` com `padding: 20` fixo no celular; espaçamento inferior fixo (`height: 100`) ignorando `insets.bottom`. | Reduz largura útil em 360 dp e pode deixar o último card parcialmente coberto pela barra de navegação/gestos do Android. |
| L250–262, L386–393 | `modalHeader` | Botão fechar (`Ionicons` 24×24) e botão "Salvar" sem `minHeight/minWidth: 44` nem `hitSlop`; `modalTitle` sem `flex: 1`, `numberOfLines={1}` e `modalHeader` sem `gap`. | Área de toque muito pequena (24×24 dp) e colisão/estouro entre título e "Salvando..." em `fontScale` alto. |
| L264, L394 | `modalContent` (`ScrollView`) | `padding: 20` e `gap: 24` aplicados em `style` do `ScrollView` em vez de `contentContainerStyle`. | `gap` em `ScrollView.style` não espaça os filhos no React Native e `padding` em `style` pode cortar conteúdo durante rolagem no Android. |
| L268–276 | Seletor de Tipo (`Projeto` / `Orçamento limite`) | Linha sem `flexWrap: 'wrap'`, botões sem `minHeight: 44`, `minWidth` nem `textAlign: 'center'`. | Com `fontScale` 2 em 360 dp, "Orçamento limite" fica apertado em meia largura e desalinhado. |
| L314–327, L400 | Seletor de cores (`colorCircle`) | Círculos `32×32` sem `hitSlop` e sem `accessibilityRole`/`accessibilityLabel`. | Área de toque abaixo de 44 dp no Android. |
| L330–342 | Linha do `Switch` ("Projeto Ativo") | `<View>` interno com título e descrição longa sem `flex: 1`, `flexShrink: 1` nem `minWidth: 0`, e container sem `gap`. | **Estouro crítico:** a frase longa ocupa 100% da largura e empurra o `<Switch>` para fora da borda direita da tela no Android. |

---

## 3. `components/ProjectTransactionsModal.tsx`

| Linha(s) | Componente / Trecho | Problema encontrado | Causa / Efeito no Android (360–412 dp, fontScale até 2) |
|---|---|---|---|
| L65–67, L122–137 | `modalOverlayBottom` e `modalContent` | Não usa `useSafeAreaInsets()`; `paddingBottom: 40` fixo e sem respiro superior (`insets.top`). | Pode invadir a barra de status ou ficar coberto pela barra de navegação/gestos do Android. |
| L68–73, L138–155 | `header`, `modalTitle`, `closeBtn` | `header` sem `gap`; `modalTitle` sem `flex: 1`, `minWidth: 0`, `flexShrink: 1` nem `numberOfLines`; `closeBtn` `36×36` sem `hitSlop` e sem `flexShrink: 0`. | **Estouro crítico:** nomes longos ou `fontScale` 1.5–2 empurram o botão fechar para fora da tela; área de toque de 36×36 dp fica abaixo de 44 dp. |
| L88–95, L174–180 | `summaryTextRow` | Textos `summarySpent` e `summaryBudget` sem `flexShrink: 1` nem `minWidth: 0`. | Valores grandes com `fontScale` alto podem estourar a linha em 360 dp. |
| L100–110 | `FlatList` | `removeClippedSubviews={true}` dentro de `Modal` Android; falta `flexShrink: 1` e `insets.bottom` no `contentContainerStyle`. | `removeClippedSubviews={true}` causa itens invisíveis/cortados ao rolar em `Modal` no Android; último item pode ficar atrás da barra do sistema. |

# Diagnóstico Mobile (Android) — Tela Menu

Alvo: Android compacto (`width` 360–412 dp, `fontScale` até 2 — efetivo até 1.5 pelo `FONT_CAP` global).
Arquivos analisados: `components/screens/MenuBento.tsx` e `components/screens/MenuScreen.tsx` (com leitura de apoio em `components/bento.tsx`, `components/DesktopShell.tsx`, `components/CloudSyncPanel.tsx` e `app/index.tsx`).

## Problemas encontrados

1. **`components/screens/MenuBento.tsx:20-23` (`Mini`) e `:58-61` (linha de contadores)** — `flex: 1` sem `minWidth: 0` / `flexShrink: 1` e textos sem `numberOfLines`
   - **Causa:** Dois blocos `Mini` ("Contas" e "Lançamentos") ficam lado a lado em `flexDirection: 'row'` dentro do `Tile` da nuvem. Em 360 dp, restam ~110 dp úteis de texto em cada `Mini` (`360 - 32 - 32 - 12 = 284 / 2 = 142 - 32 = 110 dp`). Sem `minWidth: 0`, `flexShrink: 1`, `numberOfLines={1}` e ajuste de fonte, o rótulo `"Lançamentos"` ou números grandes com `fontScale` alto estouram o bloco ou quebram no meio da palavra.

2. **`components/screens/MenuBento.tsx:49-56` (cabeçalho "Conta na nuvem")** — Falta `minWidth: 0` no container de texto e `flexShrink: 0` no ícone
   - **Causa:** O `<View style={{ flex: 1 }}>` ao lado do círculo de 52×52 dp não tem `minWidth: 0`, podendo impedir o encolhimento horizontal e estourar o `Tile` com `fontScale` elevado em 360 dp.

3. **`components/screens/MenuBento.tsx:42` e `components/screens/MenuScreen.tsx:320-324` (área segura inferior / FAB)** — Conteúdo final coberto pelo botão flutuante (FAB)
   - **Causa:** No modo compacto do `DesktopShell`, o FAB fica posicionado sobre o canto inferior direito (`bottom: tabBarHeight + 16`). O `ScrollView` de `MenuScreen` passa `contentContainerStyle={undefined}` quando `isBento` é `true`, e `MenuBento` usa apenas `padding: 16`, deixando o card "Sobre" (e parte inferior da rolagem) parcialmente oculto sob o FAB.

4. **`components/screens/MenuScreen.tsx:320-324` (`ScrollView`)** — Falta `keyboardShouldPersistTaps="handled"`
   - **Causa:** O `CloudSyncPanel` embutido na tela contém campos `TextInput` (e-mail e senha) e botão "Entrar". Sem `keyboardShouldPersistTaps="handled"`, o primeiro toque em "Entrar" com o teclado Android aberto apenas fecha o teclado.

5. **`components/screens/MenuScreen.tsx:37-63` e `:522-525` (`MenuItem`)** — Estouro horizontal de `label` e `value` e falta de `flexShrink` / `minWidth: 0` / `numberOfLines`
   - **Causa:** `menuLabel` tem `flex: 1` sem `flexShrink: 1`, `minWidth: 0` e `numberOfLines`; `menuValue` (ex.: `"Automático"`, `"Customizada"`, `"Sincronizando..."`) não tem `flexShrink: 1`, `maxWidth` nem `numberOfLines={1}`; `menuIcon` e a seta chevron não têm `flexShrink: 0`. Em 360 dp com `fontScale` alto, sobram ~182 dp para `label` + `value`, fazendo o valor espremer o rótulo ou empurrar a seta para fora do card. Além disso, `menuItem` não declara `minHeight: 48` (área mínima de toque Android) e `{value && ...}` sem coerção booleana pode gerar erro se `value` for string vazia.

6. **`components/screens/MenuScreen.tsx:387-442` e `:527-531` (Modais de Tema e Cor)** — Estouro vertical/horizontal em `fontScale` alto e área de toque/contraste do botão Fechar
   - **Causa:** `modalContent` não tem `maxHeight` nem `ScrollView` interno (com `fontScale` 1.5–2 em telas pequenas o botão "Fechar" pode sair da área visível) nem `maxWidth` para telas largas. Em `modalOption`, o `<Text>` da opção (`"Automático (Sistema)"`) não tem `flex: 1`, `flexShrink: 1`, `minWidth: 0` nem `gap` até o ícone de check. `modalCloseBtn` não tem `minHeight: 48` nem `paddingBottom`, e usa `borderTopColor: 'rgba(0,0,0,0.1)'` (invisível no tema escuro).

7. **`components/screens/MenuScreen.tsx:511` (`styles.menuCol`)** — Largura percentual fixa (`width: '49%'`) no ramo legado `!isBento`
   - **Nota:** O ramo `!isBento` está inativo (`isBento = true`), mas fica registrado como ponto de atenção caso seja reativado. O layout Bento usa `grid()` e `span()` de `components/bento.tsx`, que já alternam entre CSS grid no PC (`>= 1100`) e flex-wrap no nativo.

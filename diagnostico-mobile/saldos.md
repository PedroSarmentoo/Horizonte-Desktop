# Diagnóstico mobile — Saldos (360 dp, fontScale 1.5–2)

Arquivos: components/screens/SaldosBento.tsx (SB), SaldosScreen.tsx (SS). AccountItem.tsx só é usado por ContasScreen (não tocado).

## Problemas encontrados (linhas do arquivo ANTES da correção)
1. SB:155-159 Hero – saldo total em Text aninhado (42 sp ×fontScale 2 = ~84 px) sem numberOfLines/adjustsFontSizeToFit: valor grande quebra em 2 linhas ou estoura o bloco.
2. SB:161-162 Hero – pílula "▲ R$ … no mês" e texto "projetado…" sem flexShrink: em linha flexWrap, texto longo ultrapassa a largura.
3. SB:173-174 Hero – minis Receitas/Despesas com padding 16 horizontal; rótulos sem numberOfLines; apertados em 360 dp.
4. SB:168/170 – rótulos "1 mês"/"30 mês" do eixo sem numberOfLines.
5. SB:228 Insights "Para onde foi" – rótulo da categoria e valor lado a lado sem flex/shrink: categoria longa empurra o valor para fora.
6. SB:234-235 "Próximos 14 dias" – título e "ver tudo" sem shrink; SB:242 valor sem ajuste de fonte.
7. SB:268 Contas – span(3) vira 2 colunas (46%, ~150 dp). Com fontScale>1.15 o nome, valor, subtítulo e rodapé do cartão não cabem (nome sem numberOfLines, subtítulo/rodapé ilimitados) → tiles altíssimos/desiguais.
8. SB:254 título "Contas e cartões" sem shrink ao lado de "gerenciar".
9. SB:313-316 Metas – coluna de texto sem minWidth:0 e valores sem numberOfLines (Ring 84 fixo + gap 16 + padding 20 sobram ~150 dp para texto); SB:327 projeto idem.
10. SB:345 Últimos lançamentos – valor sem shrink/limite; padding 22 grande em 360 dp.
11. SS:116 título "Lançamentos" sem numberOfLines; SS:167 chip de filtro sem maxWidth (nome de conta longo pode passar da largura do modal).

## Depende de bento.tsx (não editado)
- Ring (bento.tsx:88): texto central usa fontSize = size*labelScale mas escala com fontScale do sistema; em fontScale 2 "100%" estoura o anel de 84/150 px. Sugestão: allowFontScaling={false} (ou maxFontSizeMultiplier=1.2) nos Text do Ring.
- Pill/AreaLine SvgText ("hoje") também escala só no SVG? (SvgText não escala; ok). Sem problema.
- Bar/GradientBg/AreaLine funcionam no nativo (largura via onLayout).

## Só dá para conferir no aparelho
- adjustsFontSizeToFit em Text aninhado (valor do Hero) no Android: depende da versão do RN; se não encolher, trocar por Text único.
- Altura final dos tiles de conta/meta com fontScale 2, e o gradiente (Svg absoluteFill) em cantos arredondados.
- Bottom inset/barra de navegação sob o fim da lista (padding bottom 32 fixo em SS:161).

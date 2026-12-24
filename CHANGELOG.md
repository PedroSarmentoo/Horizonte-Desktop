# Histórico de versões — Horizonte Desktop

Regra: toda atualização entregue aumenta a versão em `package.json` (e `app.json`) e ganha uma entrada aqui.
- **Correção** (bug, ajuste pequeno): 1.0.0 → 1.0.1
- **Novidade** (tela, recurso, mudança visível): 1.0.0 → 1.1.0
- **Mudança grande/incompatível**: 1.x → 2.0.0

## 1.5.0 — 24/12/2026
Atualize o PC e o celular antes de criar um projeto do tipo novo: a 1.4.4 mostra esse projeto como "estourou" e, ao editar, troca o tipo dele.
- **Projetos, novo tipo "Só controle de gastos":** sem orçamento, só para saber quanto foi gasto. Mostra o total, os lançamentos, o gasto por categoria e quanto falta pagar. Aparece também na tela inicial e na janela de lançamentos do projeto.
- Correção: ao editar um projeto com orçamento em centavos (ex.: R$ 19,99), o campo podia abrir com um valor muito maior.

## 1.4.4 — 24/12/2026
Substitui a 1.4.3, que no celular não lia, não gravava nem sincronizava ("Cannot read property 'getAllKeys' of undefined").
- **Correção importante (celular):** lançamento aparecia e sumia. Na montagem do APK, parte do app gravava direto no aparelho, sem passar pela sincronização: o lançamento nunca subia e o download seguinte o apagava.
- Celular: lançamento antigo que ficou só no aparelho é enviado para a nuvem, se ela não mudou desde a última sincronização.
- Cartões: a barra do mês ocupa toda a largura. Tocar no nome do mês volta ao mês atual (o botão "Mês atual" saiu) e segurar abre a escolha de outro mês.
- Horizonte: a agenda voltou a mostrar todos os dias, com entradas, saídas, meta, saldo e se sobrou ou se gastou a mais. Ela fica abaixo do gráfico, e os três cards ficam ao lado dele.

## 1.4.3 — 24/12/2026
Sincronização entre celular e PC. Atualize o celular e todos os PCs: um aparelho na versão antiga ainda pode atrapalhar os outros.
- **Correção importante:** lançamento feito no celular aparecia e sumia. O registro interno que desfaz uma gravação interrompida ia para a nuvem e desfazia lançamentos em outro aparelho. Agora fica só no aparelho que o criou.
- Lançamentos e contas de aparelhos diferentes são juntados um a um. Antes, a lista inteira entrava em conflito e o celular parava de enviar. Só há conflito se o mesmo lançamento for alterado de forma diferente nos dois lados.
- PC e celular: salvar logo depois que a nuvem trouxe novidades não apaga mais o que chegou de outro aparelho.

## 1.4.2 — 22/12/2026
Tela de Novo/Editar lançamento:
- PC: as listas (parcelas, contas, cartões, metas e projetos) e o calendário abrem por cima da janela, sem cortar. A janela aproveita melhor monitores grandes, sem a faixa escura atrás, e a barra de rolagem é escura.
- PC: Enter salva e Esc fecha também com o cursor em Valor ou Descrição. Esc no calendário "Termina em" não descarta mais o lançamento.
- Edição: estorno em cartão continua receita ao salvar; "Repetir" não aparece mais em lançamento único (editar não cria repetições); corrigidas as prévias de saldo da transferência, do valor da parcela e de lançamentos com data futura.
- Receita aberta já com um cartão escolhido volta a respeitar a regra de que cartão só aceita despesa.
- Sugestão de lançamento anterior aceita clique rápido e volta a preencher o valor depois que ele é apagado.
- O término da repetição usa o mesmo calendário da data, agora com escolha de mês e ano.
- Telas pequenas: "Transferência" aparece inteira e os botões ficaram mais altos. Receita diz "Ainda não recebido" e transferência, "Ainda não feita".
- PC: campos de texto usam a fonte do app.

Boas-vindas:
- "Começar" abre o app na hora. Antes, com a nuvem sincronizando ou com falha de gravação, o botão podia não fazer nada.

Nuvem no celular:
- Salvar não espera mais o download ou o envio da nuvem: grava na hora e sincroniza em seguida.
- Dados que chegam de outro aparelho aparecem antes de o celular enviar os dele, para um lançamento salvo nesse momento não apagar o que chegou.

## 1.4.1 — 22/12/2026
- **Correção importante (nuvem):** entrar na nuvem num aparelho novo podia apagar as contas de todos os aparelhos. Abrir o app não grava mais a lista de contas, um aparelho que nunca sincronizou não substitui os dados da nuvem por uma lista vazia, e valores iguais nos dois lados não geram mais conflito.
- Telas ajustadas para fonte ampliada do sistema (layout, tema e cores).
- Celular: o degradê dos blocos agora cobre o card inteiro.

## 1.4.0 — 20/12/2026
- PC: o menu lateral expande ao passar o mouse, com animação, e mostra o nome de cada botão.
- Cartões: o visual novo agora vale também em janelas estreitas (blocos empilhados). "Mês atual" leva à fatura que a tela abre por padrão. Removidas as linhas "Crédito de meses anteriores aplicado" e "Crédito disponível para próximas faturas".
- A receber: o botão Remover agora funciona também em cobranças que já têm recebimentos (pede confirmação; as receitas já lançadas ficam preservadas).
- Contas: removido o botão "Nova conta" do canto superior direito (fica o bloco "Adicionar conta").
- Projetos: novo tipo "Orçamento limite", focado nos gastos (gasto, limite, restante, aviso de "perto do limite" a partir de 80% e de "limite estourado").
- Nuvem: sincronização periódica (a cada 60 s) e a tela atualiza sozinha quando chegam dados de outro aparelho.
- Segurança do servidor local: validação de Host/Origin, cabeçalhos de segurança (CSP), login recusa outra conta sem sair da atual.
- Proteção de dados: gravações validadas antes de mudar dados, cópias de segurança de dados ilegíveis em vez de perda silenciosa, diário de gravação mais robusto.
- Cálculos: orçamento 0 vale no mês, recorrência mensal respeita o dia original (31/01 → 28/02, 31/03…), parcelas exigem número inteiro, transferência pendente entre contas de caixa não reduz o caixa disponível, totais somam em centavos.

## 1.3.1 — 20/12/2026
- PC: janela de Novo lançamento agora cabe na tela (rodapé sempre visível), cresce em telas grandes, e as listas (contas, metas, projetos, parcelas) e o calendário voltaram a aceitar cliques.
- PC: ao usar um lançamento anterior do histórico, a descrição e os demais campos (valor, conta, categoria, projeto e metas) são preenchidos.
- PC: em Saldos, metas e projetos ficam numa linha própria, separados das contas.
- PC: em Totais, clicar numa barra do gráfico "Evolução" mostra os lançamentos do período.

## 1.3.0 — 20/12/2026
- Celular: o mesmo visual "Bento escuro" do PC agora também no app do celular (Saldos, Contas, Cartões, Totais, Horizonte, A receber, Projetos, Metas, Menu e Novo lançamento), com os blocos reorganizados em uma coluna e a barra de baixo escura. A fonte Plus Jakarta Sans e o tema claro ainda não foram levados ao celular.
- PC: novo visual "Bento escuro" — menu lateral em ícones, fonte Plus Jakarta Sans e telas em cards de vários tamanhos (anéis, gráficos e barras). Redesenhadas: Saldos, Cartões, Totais, Horizonte, Contas, A receber, Projetos, Metas e Menu, além da janela de Novo lançamento (calendário e lista de parcelas). O layout do celular não mudou.
- PC: nova seção "Nuvem" no Menu para entrar com e-mail e senha, ver a conta e o estado da sincronização, sincronizar agora, resolver conflitos e sair da nuvem. Não precisa mais do script `scripts/nuvem.mjs` nem do Node para usar o app em outro PC.

## 1.2.1 — 20/12/2026
- Celular: corrigido lançamento que aparecia e sumia depois de alguns segundos quando a sincronização com a nuvem trazia mudanças. Agora recarregar os dados espera a gravação terminar, e o registro de "pendente de envio" acontece junto com a gravação.

## 1.2.0 — 17/12/2026
- Celular: a barra de baixo agora tem só Saldos, Cartões, Totais, Horizonte e Menu (sem rolagem). A receber, Contas, Projetos e Metas ficam dentro do Menu.

## 1.1.0 — 17/12/2026
- App de celular (APK): mesmos dados do PC, guardados no aparelho (funciona sem internet) e sincronizados com a nuvem. Entre em Menu → Sincronizar com o PC, com a mesma conta do PC. Alterações feitas nos dois lados em um mesmo item viram conflito e você escolhe qual manter.
- Celular: navegação por barra de abas na parte de baixo e botão flutuante de novo lançamento.
- PC: botão "Atualizar dados" no menu lateral baixa o que veio do celular e recarrega a tela.
- Saldos: o botão Confirmar (e o Excluir) agora abre a confirmação no PC; antes não fazia nada na versão web.
- O app de celular não usa nem pede permissão de notificações.

## 1.0.5 — 16/12/2026
- Horizonte: corrigido o saldo projetado, que somava duas vezes um "Ajuste de Saldo" feito à tarde no dia de hoje.

## 1.0.4 — 16/12/2026
- Saldos: "Todas as despesas" fica alinhado à direita do card de saldo.
- Cartões: botão "Marcar fatura como paga (sem descontar da conta)" (antes "Registrar pagamento feito fora do app"), com explicação mais clara.

## 1.0.3 — 16/12/2026
- Saldos: botões "Filtros" e "Confirmar" agora têm corpo de botão (borda e fundo), em vez de só texto.

## 1.0.2 — 16/12/2026
- Saldos: "Todas as despesas" no card de saldo ficava no meio do card; agora fica logo ao lado de "Receitas realizadas".

## 1.0.1 — 16/12/2026
- Saldos: legenda dos cartões "Fatura aberta registrada" virou "Fatura a pagar".

## 1.0.0 — 16/12/2026
Primeira versão estável.
- Telas: Saldos, A receber, Cartões, Totais, Horizonte, Contas, Projetos, Metas e Menu.
- Layout próprio para PC (colunas em janelas largas), inclusive formulário e detalhe do lançamento.
- Gráfico de evolução dos gastos em Totais, com lançamentos ao clicar na barra.
- Memória de descrições no novo lançamento (só local, não vai para a nuvem).
- Sincronização com a nuvem (Supabase).
- Fatura aberta de Saldos igual à de Cartões.

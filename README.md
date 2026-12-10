# Horizonte Desktop

Versão para PC do Horizonte (finanças pessoais), derivada do app de celular. Roda localmente no navegador, com um servidor Node em `127.0.0.1:4780` que guarda os dados e lê prints de extrato pelo Antigravity CLI (`agy`).

## Usar
1. Requisitos: Node 20+ e o `agy` instalado e logado (`agy` em `%LOCALAPPDATA%\agy\bin`; outro caminho: variável `AGY_BIN`).
2. Dê dois cliques em `iniciar.bat` (na primeira vez instala e gera a versão web) e use no navegador em http://127.0.0.1:4780.
3. Atalho: `N` abre um novo lançamento.

## Importar extrato
Menu **Importar extrato** → escolha a conta/cartão e o ano → cole o print (Ctrl+V) ou escolha o arquivo → confira a tabela → **Importar**.
- Tudo entra marcado; desmarque o que não quiser. **Transferências entre contas suas: registre à mão** (o importador só cria despesas e receitas).
- Reenviar o mesmo print não duplica; lançamentos parecidos com os já existentes pedem "Importar mesmo assim".
- **Catálogo de estabelecimentos** (painel na mesma tela): cadastre o texto do extrato (ex.: `DL UberRides`) → descrição padrão, categoria, valor habitual (avisa se vier diferente) e ação Lançar/Ignorar (ex.: rendimentos automáticos). O botão **Catalogar** na linha cria a regra a partir do que você corrigiu. Vale para os próximos prints; reimportar não duplica.
- A leitura leva de 20 a 90 segundos. Variáveis: `AGY_BIN`, `AGY_TIMEOUT_MS` (padrão 180000).
- **Privacidade:** o print é enviado ao serviço Antigravity. O texto da imagem é tratado como dado e o resultado só é gravado após a sua revisão.

## Dados e backup
- `data\horizonte.json` (gravação atômica) e uma cópia diária em `data\backups\`. A pasta `data` não vai para o git.
- Se o arquivo estiver corrompido, o servidor se recusa a sobrescrevê-lo: restaure de `data\backups\`.
- O backup do app (Menu) continua funcionando para levar dados do celular.

## Desenvolver
```
npm install
npm run build:web      # gera dist-web/
npm run start:desktop  # servidor em http://127.0.0.1:4780
npm test               # Jest
npx tsc --noEmit
```
Estrutura nova: `server/` (armazenamento, extração via agy), `lib/serverStorage.ts` (adaptador do AsyncStorage), `lib/statementImport.ts` (lógica pura da importação), `components/DesktopShell.tsx` (menu lateral), `components/screens/ImportarExtratoScreen.tsx`.
O servidor só escuta em `127.0.0.1`. Nunca use `--dangerously-skip-permissions` com o agy.

## A receber
Menu **A receber**: cobranças de pessoas que devem a você (rateios, compras divididas). **Receber** abate total ou parcialmente e, se você escolher uma conta, lança a receita ali; **Só abater** não cria lançamento. Cobranças com recebimento não podem ser removidas (a receita fica preservada).

## Importar a planilha antiga
`scripts/importar-planilha.mjs` converte a planilha "Controle Financeiro" (arquivos `data/planilha-lancamentos.txt` e `data/planilha-config.json`, fora do git) em contas, cartões, lançamentos, parcelas futuras, fixos, categorias e catálogo. Com o servidor parado: `node scripts/importar-planilha.mjs` simula e confere; `--aplicar` grava em `data/horizonte.json` (recusa se já houver contas ou lançamentos).

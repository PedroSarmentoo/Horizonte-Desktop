# Horizonte Desktop

Versão para PC do Horizonte (finanças pessoais), derivada do app de celular. Roda localmente no navegador, com um servidor Node em `127.0.0.1:4780` que guarda os dados.

## Usar
1. Requisito: Node 20+.
2. Dê dois cliques em `iniciar.bat` (na primeira vez instala e gera a versão web) e use no navegador em http://127.0.0.1:4780.
3. Atalho: `N` abre um novo lançamento.

## App para Windows (Electron)
O Horizonte também roda como programa de janela própria, sem navegador nem terminal.
- **Gerar o instalador:** `npm run dist:win` → `dist-electron\Horizonte Desktop Setup 1.0.0.exe` (instala com atalho na área de trabalho e no menu Iniciar). Sem assinatura digital: o Windows pode mostrar o aviso do SmartScreen (Mais informações → Executar assim mesmo).
- **Testar sem instalar:** `npm run build:web` e depois `npm run desktop`.
- **Onde ficam os dados do app instalado:** `%APPDATA%\Horizonte Desktop\data\horizonte.json` (cópia diária em `backups\`). É separado do `data\` do modo navegador (`iniciar.bat`).
- **Levar os dados do modo navegador para o app:** feche os dois e copie `data\horizonte.json` para a pasta acima (crie `data` se não existir).
- O app usa a porta 4781 (o modo navegador usa 4780) e só abre uma janela por vez.
- Variável opcional `HORIZONTE_DATA_DIR` troca a pasta de dados.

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
Estrutura nova: `server/` (armazenamento), `lib/serverStorage.ts` (adaptador do AsyncStorage), `components/DesktopShell.tsx` (menu lateral).
O servidor só escuta em `127.0.0.1`.

## A receber
Menu **A receber**: cobranças de pessoas que devem a você (rateios, compras divididas). **Receber** abate total ou parcialmente e, se você escolher uma conta, lança a receita ali; **Só abater** não cria lançamento. Cobranças com recebimento não podem ser removidas (a receita fica preservada).

## Importar a planilha antiga
`scripts/importar-planilha.mjs` converte a planilha "Controle Financeiro" (arquivos `data/planilha-lancamentos.txt` e `data/planilha-config.json`, fora do git) em contas, cartões, lançamentos, parcelas futuras, fixos, categorias. Com o servidor parado: `node scripts/importar-planilha.mjs` simula e confere; `--aplicar` grava em `data/horizonte.json` (recusa se já houver contas ou lançamentos).

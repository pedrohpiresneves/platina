# Platina — Loja + Sistema de Gestão

Arquivos:
- `index.html` — loja (catálogo, carrinho, CEP com frete automático, "Já sou cliente", lista de espera, checkout com Pix / Mercado Pago / cartão / dinheiro, envio do pedido no WhatsApp)
- `gestao.html` — painel (PIN inicial **1234**): visão geral, pedidos em tempo real com aviso sonoro, produtos/estoque, clientes, lista de espera, zonas de frete, configurações
- `store.js` — camada de dados compartilhada (edite o bloco DEFAULT_CONFIG no topo)
- `assets/` — logomarca (azul e branca, fundo transparente)
- `apps-script/Code.gs` — ponte com o Google Sheets + Mercado Pago

## Colocar no ar
1. Em `store.js`, preencha `whatsapp`, `instagram`, `endereco`, `horario` e as zonas de frete (`DEFAULT_ZONAS`).
2. Suba a pasta no GitHub Pages.
3. Planilha: crie um Google Sheets > Extensões > Apps Script > cole `Code.gs` > rode `setup` > Implantar como App da Web (Executar como: Eu · Acesso: Qualquer pessoa).
4. Cole a URL `/exec` em `store.js` (`apiUrl`) e publique de novo.
5. No painel > Configurações, clique **"Enviar tudo para a planilha"** uma vez (sobe produtos, frete e config). A partir daí, a planilha é a fonte da verdade e o painel sincroniza a cada 30 s.
6. Troque o PIN em Configurações > Segurança.

## Mercado Pago
No Apps Script: Configurações do projeto > Propriedades do script > `MP_ACCESS_TOKEN` = Access Token de produção.
A confirmação do pagamento chega pelo webhook e marca o pedido como PAGO.

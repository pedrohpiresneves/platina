/* =========================================================
   PLATINA — camada de dados compartilhada (loja + gestão)
   Guarda tudo no navegador (localStorage) e, se a URL do
   Google Apps Script estiver configurada, sincroniza com a
   planilha (Pedidos, Clientes, Produtos, Espera, Config).
   ========================================================= */
(function (global) {
  'use strict';

  /* ---------- CONFIGURAÇÃO INICIAL (edite aqui) ---------- */
  const DEFAULT_CONFIG = {
    nome: 'Platina',
    slogan: 'Natural como sua sede',
    whatsapp: '5583993126666',          // só números, com 55 + DDD
    instagram: 'aguamineralplatina',
    endereco: 'Endereço da distribuidora',
    horario: 'Seg a Sáb · 7h às 19h',
    apiUrl: '',                          // URL do Web App do Apps Script (termina em /exec)
    pin: '1234',                         // PIN do painel de gestão
    pedidoMinimo: 0,
    freteGratisAcima: 80,
    fretePadrao: 8,
    entregaForaDaArea: false,            // false = bloqueia CEPs fora das zonas
    retiradaAtiva: true,
    mercadoPagoAtivo: true,
    pixChave: '',
  };

  const DEFAULT_ZONAS = [
    { id: 'z1', cidade: 'João Pessoa', bairro: '*', valor: 5 },
    { id: 'z2', cidade: 'Cabedelo', bairro: '*', valor: 10 },
    { id: 'z3', cidade: 'Bayeux', bairro: '*', valor: 10 },
    { id: 'z4', cidade: 'Santa Rita', bairro: '*', valor: 12 },
  ];

  // ao mudar o catálogo padrão, aumente CATALOGO_VERSAO para os navegadores pegarem a lista nova
  const CATALOGO_VERSAO = 2;
  const F = 'assets/fotos/';
  const DEFAULT_PRODUTOS = [
    { id: 'p1', nome: 'Galão 20L — Recarga', desc: 'Troca do seu vasilhame vazio por um cheio, higienizado e lacrado.', preco: 12, estoque: 120, categoria: 'Galões', tipo: 'galao', foto: F + 'p-galao.jpg', selo: 'Mais pedido', ativo: true, ordem: 1 },
    { id: 'p2', nome: 'Galão 20L — Completo', desc: 'Água + vasilhame novo. Pra quem ainda não tem o galão.', preco: 38, estoque: 25, categoria: 'Galões', tipo: 'galao', foto: F + 'p-galao.jpg', selo: '', ativo: true, ordem: 2 },
    { id: 'p3', nome: 'Garrafão 5L', desc: 'Com alça, prático pra cozinha, geladeira e viagens.', preco: 8, estoque: 40, categoria: 'Galões', tipo: 'garrafao', foto: F + 'p-5l.jpg', selo: '', ativo: true, ordem: 3 },
    { id: 'p4', nome: 'Fardo 12 × 330ml sem gás', desc: 'A garrafinha de vidro-look da Platina. Elegante pra mesa e eventos.', preco: 20, estoque: 60, categoria: 'Garrafas', tipo: 'garrafa', foto: F + 'p-330.jpg', selo: '', ativo: true, ordem: 4 },
    { id: 'p5', nome: 'Fardo 12 × 500ml sem gás', desc: 'Pra bolsa, academia e trabalho.', preco: 18, estoque: 60, categoria: 'Garrafas', tipo: 'garrafa', foto: F + 'p-500.jpg', selo: '', ativo: true, ordem: 5 },
    { id: 'p6', nome: 'Fardo 6 × 1,5L sem gás', desc: 'Tamanho família pra mesa do dia a dia.', preco: 16, estoque: 35, categoria: 'Garrafas', tipo: 'garrafa-grande', foto: F + 'p-15l.jpg', selo: '', ativo: true, ordem: 6 },
    { id: 'p7', nome: 'Água mineral com gás — fardo', desc: 'A leveza ganhou borbulhas: Platina agora também com gás.', preco: 24, estoque: 30, categoria: 'Garrafas', tipo: 'garrafa-gas', foto: '', selo: 'Lançamento', ativo: true, ordem: 7 },
    { id: 'p8', nome: 'Caixa 48 copos 200ml', desc: 'Perfeito pra festas, eventos, escritórios e academias.', preco: 24, estoque: 30, categoria: 'Copos', tipo: 'copo', foto: F + 'p-copo.jpg', selo: 'Eventos', ativo: true, ordem: 8 },
  ];

  const K = {
    config: 'platina_config',
    produtos: 'platina_produtos',
    zonas: 'platina_zonas',
    pedidos: 'platina_pedidos',
    clientes: 'platina_clientes',
    espera: 'platina_espera',
    sync: 'platina_lastsync',
    fila: 'platina_fila',
  };

  /* ---------- utilidades ---------- */
  const read = (k, def) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; }
  };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const uid = (p) => (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const onlyDigits = (s) => String(s || '').replace(/\D/g, '');
  const brl = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const phoneKey = (s) => { let d = onlyDigits(s); if (d.startsWith('55') && d.length > 11) d = d.slice(2); return d; };

  /* ---------- leitura ---------- */
  const Store = {
    brl, uid, onlyDigits, norm, phoneKey,

    config() { return Object.assign({}, DEFAULT_CONFIG, read(K.config, {})); },
    saveConfig(patch) {
      const c = Object.assign(this.config(), patch); write(K.config, c);
      this._push('saveConfig', c); this._emit(); return c;
    },

    produtos() {
      if (read('platina_catalogo_v', 0) < CATALOGO_VERSAO) { localStorage.removeItem(K.produtos); write('platina_catalogo_v', CATALOGO_VERSAO); }
      return read(K.produtos, null) || DEFAULT_PRODUTOS.slice();
    },
    produtosAtivos() { return this.produtos().filter(p => p.ativo).sort((a, b) => (a.ordem || 0) - (b.ordem || 0)); },
    produto(id) { return this.produtos().find(p => p.id === id); },
    saveProduto(p) {
      const list = this.produtos(); p.id = p.id || uid('p');
      const i = list.findIndex(x => x.id === p.id);
      const antes = i >= 0 ? list[i] : null;
      if (i >= 0) list[i] = Object.assign({}, list[i], p); else list.push(p);
      write(K.produtos, list); this._push('saveProduto', i >= 0 ? list[i] : p); this._emit();
      return { produto: p, voltouAoEstoque: antes && antes.estoque <= 0 && p.estoque > 0 };
    },
    removeProduto(id) {
      write(K.produtos, this.produtos().filter(p => p.id !== id));
      this._push('removeProduto', { id }); this._emit();
    },

    zonas() { return read(K.zonas, null) || DEFAULT_ZONAS.slice(); },
    saveZonas(z) { write(K.zonas, z); this._push('saveZonas', { zonas: z }); this._emit(); },

    pedidos() { return read(K.pedidos, []).sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || '')); },
    pedido(id) { return this.pedidos().find(p => p.id === id); },
    clientes() { return read(K.clientes, []); },
    espera() { return read(K.espera, []).sort((a, b) => (b.criadoEm || '').localeCompare(a.criadoEm || '')); },

    /* ---------- frete ---------- */
    calcularFrete(cidade, bairro, subtotal) {
      const c = this.config();
      if (c.freteGratisAcima > 0 && subtotal >= c.freteGratisAcima) {
        const z = this._zona(cidade, bairro);
        if (z || c.entregaForaDaArea) return { ok: true, valor: 0, gratis: true, zona: z };
      }
      const z = this._zona(cidade, bairro);
      if (z) return { ok: true, valor: Number(z.valor) || 0, zona: z };
      if (c.entregaForaDaArea) return { ok: true, valor: Number(c.fretePadrao) || 0 };
      return { ok: false, msg: 'Ainda não entregamos nesse endereço. Fale com a gente no WhatsApp.' };
    },
    _zona(cidade, bairro) {
      const zs = this.zonas(); const nc = norm(cidade), nb = norm(bairro);
      return zs.find(z => norm(z.cidade) === nc && z.bairro && z.bairro !== '*' && norm(z.bairro) === nb)
          || zs.find(z => norm(z.cidade) === nc && (!z.bairro || z.bairro === '*'));
    },
    async buscarCep(cep) {
      const d = onlyDigits(cep); if (d.length !== 8) throw new Error('CEP inválido');
      const r = await fetch('https://viacep.com.br/ws/' + d + '/json/');
      const j = await r.json(); if (j.erro) throw new Error('CEP não encontrado');
      return { cep: d, rua: j.logradouro, bairro: j.bairro, cidade: j.localidade, uf: j.uf };
    },

    /* ---------- clientes ---------- */
    async buscarCliente(whats) {
      const key = phoneKey(whats); if (key.length < 10) return null;
      let c = this.clientes().find(x => phoneKey(x.whatsapp) === key);
      if (!c && this.config().apiUrl) {
        try { const r = await this._get({ action: 'findCustomer', whatsapp: key }); if (r && r.cliente) { c = r.cliente; this._upsertLocal(K.clientes, c); } } catch (e) {}
      }
      return c || null;
    },
    _salvarCliente(ped) {
      const list = this.clientes(); const key = phoneKey(ped.cliente.whatsapp);
      let c = list.find(x => phoneKey(x.whatsapp) === key);
      const agora = new Date().toISOString();
      if (!c) { c = { id: uid('c'), criadoEm: agora, pedidos: 0, totalGasto: 0 }; list.push(c); }
      Object.assign(c, {
        nome: ped.cliente.nome, whatsapp: key, endereco: ped.entrega.tipo === 'entrega' ? ped.entrega.endereco : (c.endereco || null),
        pedidos: (c.pedidos || 0) + 1, totalGasto: +((c.totalGasto || 0) + ped.total).toFixed(2), ultimoPedido: agora,
        temVasilhame: ped.itens.some(i => i.tipo === 'galao') ? true : c.temVasilhame,
      });
      write(K.clientes, list); this._push('saveCustomer', c);
    },

    /* ---------- pedidos ---------- */
    criarPedido(dados) {
      const list = read(K.pedidos, []);
      const n = list.reduce((m, p) => Math.max(m, p.numero || 0), 1000) + 1;
      const ped = Object.assign({ id: uid('o'), numero: n, criadoEm: new Date().toISOString(), status: 'novo', pago: false }, dados);
      list.push(ped); write(K.pedidos, list);
      // baixa de estoque
      const prods = this.produtos();
      ped.itens.forEach(it => { const p = prods.find(x => x.id === it.id); if (p) p.estoque = Math.max(0, (p.estoque || 0) - it.qtd); });
      write(K.produtos, prods);
      this._salvarCliente(ped);
      this._push('saveOrder', ped); this._emit();
      return ped;
    },
    atualizarPedido(id, patch) {
      const list = read(K.pedidos, []); const p = list.find(x => x.id === id); if (!p) return;
      Object.assign(p, patch, { atualizadoEm: new Date().toISOString() });
      if (patch.status) { p.historico = p.historico || []; p.historico.push({ status: patch.status, em: p.atualizadoEm }); }
      write(K.pedidos, list); this._push('updateOrder', p); this._emit(); return p;
    },
    async pagamentoOnline(ped) {
      const c = this.config(); if (!c.apiUrl) throw new Error('Pagamento online ainda não configurado.');
      const back = location.href.split('#')[0].split('?')[0];
      const r = await this._post({ action: 'createPayment', pedido: ped, backUrl: back });
      if (!r || !r.init_point) throw new Error((r && r.error) || 'Não foi possível gerar o pagamento.');
      return r.init_point;
    },

    /* ---------- lista de espera ---------- */
    entrarNaEspera(produtoId, nome, whatsapp) {
      const p = this.produto(produtoId);
      const reg = { id: uid('w'), produtoId, produto: p ? p.nome : '', nome, whatsapp: phoneKey(whatsapp), criadoEm: new Date().toISOString(), avisado: false };
      this._upsertLocal(K.espera, reg); this._push('saveWaitlist', reg); this._emit(); return reg;
    },
    marcarAvisado(id) {
      const list = read(K.espera, []); const r = list.find(x => x.id === id); if (!r) return;
      r.avisado = true; r.avisadoEm = new Date().toISOString(); write(K.espera, list); this._push('saveWaitlist', r); this._emit();
    },
    removerEspera(id) { write(K.espera, read(K.espera, []).filter(x => x.id !== id)); this._push('removeWaitlist', { id }); this._emit(); },

    /* ---------- sincronização ---------- */
    async sincronizar(modo) {
      const c = this.config(); if (!c.apiUrl) return { ok: false, msg: 'Sem URL do Apps Script' };
      await this._flush();
      // a loja usa 'public' (só produtos, frete e config sem PIN); o painel usa 'all' com o PIN
      const r = modo === 'publico' ? await this._get({ action: 'public' }) : await this._get({ action: 'all', pin: c.pin });
      if (!r || !r.ok) throw new Error((r && r.error) || 'Falha ao sincronizar');
      if (r.pedidos) write(K.pedidos, this._merge(read(K.pedidos, []), r.pedidos));
      if (r.clientes) write(K.clientes, this._merge(read(K.clientes, []), r.clientes));
      if (r.espera) write(K.espera, this._merge(read(K.espera, []), r.espera));
      if (r.produtos && r.produtos.length) write(K.produtos, r.produtos);
      if (r.zonas && r.zonas.length) write(K.zonas, r.zonas);
      if (r.config) { const keep = { apiUrl: c.apiUrl }; write(K.config, Object.assign({}, read(K.config, {}), r.config, keep)); }
      write(K.sync, new Date().toISOString()); this._emit();
      return { ok: true };
    },
    ultimaSync() { return read(K.sync, null); },
    _merge(local, remoto) {
      const map = {}; local.forEach(x => map[x.id] = x);
      remoto.forEach(x => { const l = map[x.id]; if (!l || (x.atualizadoEm || x.criadoEm || '') >= (l.atualizadoEm || l.criadoEm || '')) map[x.id] = x; });
      return Object.values(map);
    },
    _upsertLocal(k, rec) { const l = read(k, []); const i = l.findIndex(x => x.id === rec.id); if (i >= 0) l[i] = rec; else l.push(rec); write(k, l); },
    _push(action, data) {
      if (!this.config().apiUrl) return;
      const fila = read(K.fila, []); fila.push({ action, data, em: Date.now() }); write(K.fila, fila); this._flush();
    },
    async _flush() {
      const c = this.config(); if (!c.apiUrl || this._flushing) return; this._flushing = true;
      try {
        let fila = read(K.fila, []);
        while (fila.length) {
          const item = fila[0];
          try { await this._post({ action: item.action, data: item.data }); } catch (e) { break; }
          fila = read(K.fila, []); fila.shift(); write(K.fila, fila);
        }
      } finally { this._flushing = false; }
    },
    async _post(body) {
      const r = await fetch(this.config().apiUrl, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ pin: this.config().pin }, body)) });
      return r.json();
    },
    async _get(params) {
      const u = new URL(this.config().apiUrl); Object.keys(params).forEach(k => u.searchParams.set(k, params[k]));
      const r = await fetch(u.toString()); return r.json();
    },

    /* ---------- eventos ---------- */
    _subs: [],
    onChange(fn) { this._subs.push(fn); },
    _emit() { this._subs.forEach(f => { try { f(); } catch (e) {} }); },

    resetarDemo() { Object.values(K).forEach(k => localStorage.removeItem(k)); this._emit(); },
  };

  window.addEventListener('storage', (e) => { if (e.key && e.key.startsWith('platina_')) Store._emit(); });

  /* ---------- ilustrações dos produtos (SVG) ---------- */
  Store.ilustracao = function (tipo) {
    const g = 'url(#agua)';
    const defs = '<defs><linearGradient id="agua" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d9ecfb"/><stop offset="1" stop-color="#7fb8e6"/></linearGradient><linearGradient id="vidro" x1="0" x2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".9"/><stop offset=".5" stop-color="#ffffff" stop-opacity=".1"/><stop offset="1" stop-color="#ffffff" stop-opacity=".5"/></linearGradient></defs>';
    const label = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#1f68b0"/><text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-family="Great Vibes, cursive" font-size="${Math.min(h * .8, 16)}" fill="#fff">Platina</text>`;
    const s = {
      galao: `<path d="M70 30h40v12c22 4 34 16 34 34v84c0 14-10 22-24 22H60c-14 0-24-8-24-22V76c0-18 12-30 34-34z" fill="${g}" stroke="#1f68b0" stroke-width="2.5"/><rect x="74" y="18" width="32" height="14" rx="4" fill="#1f68b0"/><path d="M46 100h88M46 132h88" stroke="#1f68b0" stroke-opacity=".25" stroke-width="2"/>${label(56, 108, 68, 20)}<path d="M50 80c0 30 0 60 4 80" stroke="url(#vidro)" stroke-width="7" fill="none" stroke-linecap="round"/>`,
      garrafao: `<path d="M76 42h28v10c16 4 24 14 24 28v74c0 12-8 18-20 18H72c-12 0-20-6-20-18V80c0-14 8-24 24-28z" fill="${g}" stroke="#1f68b0" stroke-width="2.5"/><rect x="78" y="30" width="24" height="13" rx="4" fill="#1f68b0"/><path d="M98 30c10-8 26-6 28 8" stroke="#1f68b0" stroke-width="4" fill="none"/>${label(60, 108, 60, 18)}<path d="M60 86c0 24 0 50 3 70" stroke="url(#vidro)" stroke-width="6" fill="none" stroke-linecap="round"/>`,
      garrafa: `${[0, 1, 2].map(i => `<g transform="translate(${44 + i * 32} ${i === 1 ? 0 : 10})"><path d="M10 26h12v10c8 4 12 10 12 18v100c0 6-4 10-10 10H8c-6 0-10-4-10-10V54c0-8 4-14 12-18z" fill="${g}" stroke="#1f68b0" stroke-width="2"/><rect x="9" y="16" width="14" height="11" rx="2" fill="#1f68b0"/>${label(-1, 90, 34, 16)}</g>`).join('')}`,
      'garrafa-gas': `${[0, 1, 2].map(i => `<g transform="translate(${44 + i * 32} ${i === 1 ? 0 : 10})"><path d="M10 26h12v10c8 4 12 10 12 18v100c0 6-4 10-10 10H8c-6 0-10-4-10-10V54c0-8 4-14 12-18z" fill="${g}" stroke="#1f68b0" stroke-width="2"/><rect x="9" y="16" width="14" height="11" rx="2" fill="#0f3f73"/>${label(-1, 90, 34, 16)}<circle cx="8" cy="130" r="2" fill="#fff"/><circle cx="20" cy="120" r="2.5" fill="#fff"/><circle cx="12" cy="70" r="1.8" fill="#fff"/><circle cx="22" cy="146" r="1.6" fill="#fff"/></g>`).join('')}`,
      'garrafa-grande': `${[0, 1].map(i => `<g transform="translate(${56 + i * 40} ${i ? 8 : 0})"><path d="M12 22h14v12c10 5 15 12 15 22v110c0 7-5 12-12 12H9c-7 0-12-5-12-12V56c0-10 5-17 15-22z" fill="${g}" stroke="#1f68b0" stroke-width="2"/><rect x="11" y="12" width="16" height="11" rx="2" fill="#1f68b0"/>${label(-3, 96, 44, 18)}</g>`).join('')}`,
      copo: `${[0, 1, 2].map(i => `<g transform="translate(${38 + i * 36} ${70 + (i === 1 ? -14 : 0)})"><path d="M0 20h40l-5 64H5z" fill="${g}" stroke="#1f68b0" stroke-width="2"/><rect x="-2" y="12" width="44" height="10" rx="2" fill="#1f68b0"/><text x="20" y="58" text-anchor="middle" font-family="Great Vibes, cursive" font-size="13" fill="#1f68b0">Platina</text></g>`).join('')}`,
      bomba: `<rect x="62" y="96" width="56" height="76" rx="14" fill="${g}" stroke="#1f68b0" stroke-width="2.5"/><rect x="72" y="40" width="36" height="60" rx="10" fill="#fff" stroke="#1f68b0" stroke-width="2.5"/><path d="M108 56h18c6 0 8 4 8 8v10" stroke="#1f68b0" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="90" cy="62" r="8" fill="#1f68b0"/><path d="M134 82v8" stroke="#7fb8e6" stroke-width="4" stroke-linecap="round" class="gota"/>`,
    };
    return `<svg viewBox="0 0 180 200" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${defs}${s[tipo] || s.galao}</svg>`;
  };
  Store.imagem = function (p) {
    return p && p.foto ? `<img src="${p.foto}" alt="${String(p.nome || '').replace(/"/g, '')}" loading="lazy">` : Store.ilustracao(p && p.tipo);
  };
  Store.TIPOS = { galao: 'Galão 20L', garrafao: 'Garrafão', garrafa: 'Garrafinhas', 'garrafa-gas': 'Garrafinhas com gás', 'garrafa-grande': 'Garrafa 1,5L', copo: 'Copos', bomba: 'Bomba/acessório' };
  Store.STATUS = {
    novo: { nome: 'Novo', cor: '#1f68b0' },
    confirmado: { nome: 'Confirmado', cor: '#7c4dff' },
    rota: { nome: 'Saiu p/ entrega', cor: '#f59e0b' },
    entregue: { nome: 'Entregue', cor: '#16a34a' },
    cancelado: { nome: 'Cancelado', cor: '#dc2626' },
  };

  global.Store = Store;
})(window);

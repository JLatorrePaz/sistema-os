const OPCOES_SERVICO = ['Afiação de Tesouras', 'Vendas de Tesouras'];
const PRECOS_AFIACAO = [70, 50, 45, 40];
const OPCOES_STATUS = ['Concluída - NF não emitida', 'Concluída', 'Concluída - Erro CPF/CNPJ'];
const HORARIOS_PADRAO = ['08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00'];
const SAVED_EMAIL_KEY = 'plataforma_saved_email_v1';
const DARK_MODE_KEY = 'plataforma_dark_mode_v1';
const MAPA_CACHE_KEY = 'plataforma_mapa_cidades_v1';
const DUP_IGNORED_KEY = 'plataforma_dup_ignorados_v1';
const NOMES_MESES = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const DIAS_SEMANA = ['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
const PAGE_SIZE = 50;
const GEMINI_CADEIA_MODELOS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

const firebaseConfig = {
  apiKey: "AIzaSyBcAO-bxcUZLUdUBdBVB3Q0wO7Wsxi1XfE",
  authDomain: "sistema-de-cadastro-adc47.firebaseapp.com",
  projectId: "sistema-de-cadastro-adc47",
  storageBucket: "sistema-de-cadastro-adc47.firebasestorage.app",
  messagingSenderId: "524891477571",
  appId: "1:524891477571:web:f4906791da116dc1ae26f6"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth(), db = firebase.firestore();
db.enablePersistence({ synchronizeTabs: true }).catch((err) => console.warn('Offline:', err.code));

if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));

let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); deferredInstallPrompt = e;
  const b = document.getElementById('btn-install-pwa');
  if (b) b.style.display = 'inline-flex';
});
async function installPwa() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  const { outcome } = await deferredInstallPrompt.userChoice;
  if (outcome === 'accepted') document.getElementById('btn-install-pwa').style.display = 'none';
  deferredInstallPrompt = null;
}

let currentUser = null, authMode = 'login', relModo = 'mes';
let clientes = [], ordens = [], agenda = [], gastos = [], espera = [], empresa = {}, osItens = [];
let osRenderLimit = PAGE_SIZE, cliRenderLimit = PAGE_SIZE, gastoRenderLimit = PAGE_SIZE;
let pendingClientes = false, pendingOrdens = false, pendingAgenda = false, pendingGastos = false, pendingEspera = false, estavaPendente = false;
let unsubClientes = null, unsubOrdens = null, unsubAgenda = null, unsubGastos = null, unsubEspera = null, unsubEmpresa = null, unsubMapa = null;
let agMesAtual = new Date().getMonth(), agAnoAtual = new Date().getFullYear(), agDiaSel = toIsoDate(new Date());
let osNumeroSugerido = '', osClienteTravadoId = '', osPermitirMesmoTelefone = false, cnpjConsultadoCli = '', cnpjConsultadoOs = '';
let gemHistorico = [], gemRespostasTexto = {}, gemOcupado = false;
let campanhaFila = [], campanhaIndex = 0, campanhaContadorEnvios = 0, bulkIaAlteracoes = [], roteiroIaLista = [];
let dupGruposAtuais = [], dupIgnoradosSet = new Set();
let orgIaAlteracoes = [], orgIaParar = false, orgIaRodando = false, orgJaAnalisadosSet = new Set();
let mapaCidadesCache = {}, leafletMap = null, mapaTileLayer = null, mapaLayerCidades = null, mapaLayerClientes = null, mapaLayerProspects = null;
let mapaRegiaoSelecionada = '', mapaGeocodingAtivo = false, mapaPinandoRuas = false;
let mapaProspects = [], mapaProspectsBuscando = false, mapaPinAtivoId = '';
let mapaRotaSel = [];
let mapaClienteMarkers = {}, mapaProspectMarkers = {};
let fichaClienteAtualId = '', espCidadeFiltro = '';
const chartInstances = { diario: null, semanal: null, mensal: null, anual: null, status: null, fichaEvolucao: null, fichaDivisao: null };

// ================= UTILITÁRIOS & TEMA =================
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function escapeHtml(s) { return (s === null || s === undefined) ? '' : String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
function normText(s) { return String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function onlyDigits(s) { return String(s || '').replace(/\D/g, ''); }
function normalizarCpfCnpjChave(doc) {
  const d = onlyDigits(doc);
  if (d.length < 6 || /^(\d)\1+$/.test(d)) return '';
  return d;
}
function formatarCpf(d) {
  const c = onlyDigits(d);
  return c.length === 11 ? c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : String(d || '').trim();
}
function getClienteCpf(c) {
  if (!c) return '';
  if (c.cpf !== undefined || c.cnpj !== undefined) return String(c.cpf || '').trim();
  const leg = String(c.cpfCnpj || '').trim();
  return onlyDigits(leg).length === 14 ? '' : leg;
}
function getClienteCnpj(c) {
  if (!c) return '';
  if (c.cpf !== undefined || c.cnpj !== undefined) return String(c.cnpj || '').trim();
  const leg = String(c.cpfCnpj || '').trim();
  return onlyDigits(leg).length === 14 ? leg : '';
}
function getClienteDocsTexto(c) {
  return [getClienteCpf(c), getClienteCnpj(c)].filter(Boolean).join(' • ');
}
function extrairTelefoneLimpo(tel) {
  let d = onlyDigits(tel);
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  if (d.length >= 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}
function normalizarTelefoneChave(tel) {
  const d = extrairTelefoneLimpo(tel);
  if (d.length === 10 || d.length === 11) return d.slice(0, 2) + d.slice(-8);
  return '';
}
function normalizarTelefoneSemDdd(tel) {
  const d = extrairTelefoneLimpo(tel);
  if (d.length === 8 || d.length === 9) return d.slice(-8);
  return '';
}
function telefonesIguais(t1, t2, permitirSemDdd = false) {
  const k1 = normalizarTelefoneChave(t1), k2 = normalizarTelefoneChave(t2);
  if (k1 && k2) return k1 === k2;
  if (!permitirSemDdd) return false;
  const s1 = normalizarTelefoneSemDdd(t1), s2 = normalizarTelefoneSemDdd(t2);
  if (k1 && s2) return k1.slice(-8) === s2;
  if (k2 && s1) return k2.slice(-8) === s1;
  if (s1 && s2) return s1 === s2;
  return false;
}
function formatMoney(v) { return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function parseMoney(v) { if (typeof v === 'number') return v; if (!v) return 0; let s = String(v).trim().replace(/[R$\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) || n < 0 ? 0 : n; }
function formatDateBr(iso) { if (!iso) return '—'; const p = iso.split('-'); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso; }
function toIsoDate(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function todayIso() { return toIsoDate(new Date()); }
function diasDesde(iso) {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(y, m - 1, d), hoje = new Date();
  const h0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  return Math.round((h0 - dt) / 86400000);
}
function distanciaMetros(lat1, lng1, lat2, lng2) {
  const R = 6371000, dLat = (lat2 - lat1) * Math.PI / 180, dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
function showToast(msg, type = 'success') {
  const c = document.getElementById('toast-container'), el = document.createElement('div');
  el.className = `toast ${type}`; el.textContent = msg; c.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
function aplicarTema(escuro) {
  document.body.classList.toggle('dark', escuro);
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) btn.textContent = escuro ? '☀️' : '🌙';
}
function toggleDarkMode() {
  const escuro = !document.body.classList.contains('dark');
  localStorage.setItem(DARK_MODE_KEY, escuro ? '1' : '0');
  aplicarTema(escuro);
  if (document.getElementById('tab-relatorios').classList.contains('active')) renderRelatorios();
  if (fichaClienteAtualId && document.getElementById('cliente-ficha-modal').classList.contains('open')) renderFichaCliente(fichaClienteAtualId);
}
async function fetchComTimeout(url, options = {}, ms = 35000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  catch (err) { if (err && err.name === 'AbortError') throw new Error('Tempo esgotado. Verifique sua internet.'); throw err; }
  finally { clearTimeout(timer); }
}
function primeiraRespostaValida(promises) {
  return new Promise((resolve, reject) => {
    let falhas = 0;
    const total = promises.length;
    if (!total) { reject(new Error('Sem servidores')); return; }
    promises.forEach(p => {
      Promise.resolve(p).then(resolve).catch(() => {
        falhas++;
        if (falhas === total) reject(new Error('Todos os servidores falharam'));
      });
    });
  });
}

// ================= INSTAGRAM =================
// ================= INSTAGRAM (TRABALHO & PESSOAL) =================
function parseSingleInstagram(raw, fallbackTipo = 'trabalho') {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s) || s.toLowerCase().includes('instagram.com')) {
    const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    try {
      const u = new URL(withProto), parts = u.pathname.split('/').filter(Boolean);
      if (parts.length && !['p','reel','reels','stories','explore','tv'].includes(parts[0].toLowerCase())) {
        const user = parts[0].replace(/^@+/, '');
        return { handle: `@${user}`, url: `https://instagram.com/${encodeURIComponent(user)}`, tipo: fallbackTipo };
      }
      return { handle: 'Instagram', url: withProto, tipo: fallbackTipo };
    } catch { return { handle: 'Instagram', url: withProto, tipo: fallbackTipo }; }
  }
  const user = s.replace(/^@+/, '').replace(/\s+/g, '');
  return user ? { handle: `@${user}`, url: `https://instagram.com/${encodeURIComponent(user)}`, tipo: fallbackTipo } : null;
}

function extrairListaInstagram(trabalhoRaw, pessoalRaw = '') {
  const lista = [];
  const vistos = new Set();

  const processar = (str, tipoPadrao) => {
    if (!str) return;
    const partes = String(str).split(/[,;|\n]+|\s+(?=@|https?:\/\/)/).map(p => p.trim()).filter(Boolean);
    partes.forEach((p, idx) => {
      const tipo = (idx === 0) ? tipoPadrao : 'pessoal';
      const item = parseSingleInstagram(p, tipo);
      if (item && !vistos.has(item.handle.toLowerCase())) {
        vistos.add(item.handle.toLowerCase());
        lista.push(item);
      }
    });
  };

  processar(trabalhoRaw, 'trabalho');
  processar(pessoalRaw, 'pessoal');
  return lista;
}

function renderInstagramBadge(rawTrabalho, rawPessoal = '') {
  const itens = extrairListaInstagram(rawTrabalho, rawPessoal);
  if (!itens.length) return '';
  const htmls = itens.map(it => {
    const isPessoal = it.tipo === 'pessoal';
    const icone = isPessoal ? '👤' : '📸';
    const cls = isPessoal ? 'ig-link pessoal' : 'ig-link';
    const title = isPessoal ? 'Instagram Pessoal' : 'Instagram Trabalho / Salão';
    return `<a href="${escapeHtml(it.url)}" target="_blank" rel="noopener noreferrer" class="${cls}" title="${title}">${icone} ${escapeHtml(it.handle)}</a>`;
  });
  return `<div class="ig-group">${htmls.join('')}</div>`;
}

// ================= CONSULTA CNPJ =================
function validarCnpj(cnpj) {
  const d = onlyDigits(cnpj);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const calc = (base, pesos) => { let s = 0; for (let i = 0; i < pesos.length; i++) s += Number(base[i]) * pesos[i]; const r = s % 11; return r < 2 ? 0 : 11 - r; };
  return calc(d, [5,4,3,2,9,8,7,6,5,4,3,2]) === Number(d[12]) && calc(d, [6,5,4,3,2,9,8,7,6,5,4,3,2]) === Number(d[13]);
}
function formatarCnpj(d) { const c = onlyDigits(d); return c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d; }
function formatarTelefoneBr(tel) {
  const d = onlyDigits(tel);
  if (d.length === 11) return d.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3');
  if (d.length === 10) return d.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3');
  return tel ? String(tel).trim() : '';
}
function titleCaseBr(str) {
  if (!str) return '';
  const min = new Set(['da','de','do','das','dos','e','em','na','no','nas','nos','com','para','por']);
  const sig = new Set(['me','epp','ltda','sa','s/a','s.a','ei','eireli','ii','iii']);
  return String(str).trim().toLowerCase().split(/\s+/).map((w, idx) => sig.has(w) ? w.toUpperCase() : (idx > 0 && min.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}
function extrairDadosCnpj(d, cnpjDig) {
  const razao = titleCaseBr(d.razao_social || ''), fantasia = titleCaseBr(d.nome_fantasia || '');
  let nome = razao;
  if (fantasia && normText(fantasia) !== normText(razao)) nome = razao ? `${fantasia} (${razao})` : fantasia;
  const tipoLog = d.descricao_tipo_de_logradouro ? String(d.descricao_tipo_de_logradouro).trim() : '';
  let rua = String(d.logradouro || '').trim();
  if (tipoLog && rua && !normText(rua).startsWith(normText(tipoLog))) rua = `${tipoLog} ${rua}`;
  const ruaFmt = titleCaseBr(rua), num = String(d.numero || '').trim(), comp = titleCaseBr(String(d.complemento || '').trim()), bairro = titleCaseBr(String(d.bairro || '').trim());
  const ep = []; if (ruaFmt) ep.push(num ? `${ruaFmt}, ${num}` : ruaFmt); if (comp) ep.push(comp); if (bairro) ep.push(bairro);
  return {
    cpfCnpj: formatarCnpj(cnpjDig), nome,
    telefone: formatarTelefoneBr(d.ddd_telefone_1 || d.ddd_telefone_2 || ''),
    endereco: ep.join(' - '), cidade: titleCaseBr(d.municipio || ''),
    estado: String(d.uf || '').trim().toUpperCase(), situacao: String(d.descricao_situacao_cadastral || '').trim()
  };
}
async function consultarCnpjReceita(cnpjDig) {
  for (const url of [`https://brasilapi.com.br/api/cnpj/v1/${cnpjDig}`, `https://minhareceita.org/${cnpjDig}`]) {
    try { const res = await fetchComTimeout(url, {}, 10000); if (res.ok) { const j = await res.json(); if (j && (j.razao_social || j.cnpj)) return extrairDadosCnpj(j, cnpjDig); } } catch {}
  }
  return null;
}
async function buscarDadosCnpj(origem, manual = false) {
  const isOs = origem === 'os';
  const inpCnpj = document.getElementById(isOs ? 'os-cli-cnpj' : 'cli-cnpj');
  const btn = document.getElementById(isOs ? 'btn-busca-cnpj-os' : 'btn-busca-cnpj-cli');
  const dig = onlyDigits(inpCnpj.value);
  if (dig.length !== 14) { if (manual) showToast('Digite os 14 números de um CNPJ para buscar.', 'warn'); return; }
  if (!validarCnpj(dig)) { if (manual) showToast('CNPJ inválido. Confira os números digitados.', 'error'); return; }
  if (!navigator.onLine) { if (manual) showToast('Sem internet para consultar CNPJ na Receita.', 'error'); return; }
  if (isOs) cnpjConsultadoOs = dig; else cnpjConsultadoCli = dig;
  const origTxt = btn.textContent; btn.disabled = true; btn.textContent = '⏳';
  try {
    const dados = await consultarCnpjReceita(dig);
    if (!dados) { showToast('CNPJ não encontrado ou serviço da Receita indisponível.', 'error'); return; }
    const p = isOs ? 'os-cli-' : 'cli-';
    document.getElementById(`${p}cnpj`).value = dados.cpfCnpj;
    document.getElementById(`${p}nome`).value = dados.nome;
    document.getElementById(`${p}telefone`).value = dados.telefone;
    document.getElementById(`${p}endereco`).value = dados.endereco;
    document.getElementById(`${p}cidade`).value = dados.cidade;
    document.getElementById(`${p}estado`).value = dados.estado;
    if (isOs) verificarClienteExistenteOs();
    const sit = dados.situacao.toUpperCase();
    if (sit && sit !== 'ATIVA') showToast(`⚠️ CNPJ carregado, mas situação: ${dados.situacao}`, 'warn');
    else showToast('✅ Todos os dados do CNPJ foram preenchidos!');
  } finally { btn.disabled = false; btn.textContent = origTxt; }
}
function onOsCnpjInput() {
  verificarClienteExistenteOs();
  const val = document.getElementById('os-cli-cnpj').value, dig = onlyDigits(val);
  if (dig.length === 14 && validarCnpj(dig) && dig !== cnpjConsultadoOs && navigator.onLine) {
    if (!osClienteTravadoId && !encontrarClienteCorrespondente('', '', '', val)) buscarDadosCnpj('os', false);
  } else if (dig.length < 14) cnpjConsultadoOs = '';
}
function onCliCnpjInput() {
  const dig = onlyDigits(document.getElementById('cli-cnpj').value);
  if (dig.length === 14 && validarCnpj(dig) && dig !== cnpjConsultadoCli && navigator.onLine) {
    if (!document.getElementById('cli-edit-id').value) buscarDadosCnpj('cli', false);
  } else if (dig.length < 14) cnpjConsultadoCli = '';
}

// ================= WHATSAPP & AÇÕES RÁPIDAS OS =================
function copiarCpfOs(osId, tipo = '') {
  const o = ordens.find(x => x.id === osId);
  const cliCad = o?.clienteId ? clientes.find(c => c.id === o.clienteId) : null;
  const cpf = getClienteCpf(o?.cliente) || getClienteCpf(cliCad);
  const cnpj = getClienteCnpj(o?.cliente) || getClienteCnpj(cliCad);
  const txt = tipo === 'cpf' ? cpf : (tipo === 'cnpj' ? cnpj : (cnpj || cpf));
  if (!txt) return;
  navigator.clipboard.writeText(txt).then(() => showToast(`Copiado: ${txt}`)).catch(() => showToast(`Documento: ${txt}`));
}
function abrirWhatsApp(telefone, mensagem) {
  const dig = onlyDigits(telefone);
  if (dig.length < 10) { showToast('Cadastre um telefone válido com DDD para enviar no WhatsApp.', 'error'); return; }
  const num = (dig.startsWith('55') && dig.length >= 12) ? dig : `55${dig}`;
  const textoCodificado = encodeURIComponent(mensagem);
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile) {
    const a = document.createElement('a');
    a.href = `whatsapp://send?phone=${num}&text=${textoCodificado}`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => { if (document.hasFocus()) window.open(`https://api.whatsapp.com/send/?phone=${num}&text=${textoCodificado}`, '_blank'); }, 1500);
  } else {
    window.open(`https://api.whatsapp.com/send/?phone=${num}&text=${textoCodificado}`, '_blank');
  }
}
function abrirWhatsAppOs(osId) {
  const o = ordens.find(x => x.id === osId); if (!o) return;
  const cliCad = o.clienteId ? clientes.find(c => c.id === o.clienteId) : null;
  const tel = o.cliente?.telefone || cliCad?.telefone || '';
  const nome = (o.cliente?.nome || 'cliente').split(' ')[0];
  const itensTxt = (o.itens || []).map(i => `• ${i.qtd}x ${i.produto} (${formatMoney((Number(i.qtd)||0)*(Number(i.valorUnit)||0))})`).join('\n');
  const descTxt = o.desconto > 0 ? `\nDesconto: - ${formatMoney(o.desconto)}` : '';
  const ass = empresa.nome ? `\n_${empresa.nome}_` : '';
  abrirWhatsApp(tel, `Olá ${nome}! Segue o resumo do seu atendimento (${o.numero} em ${formatDateBr(o.data)}):\n${itensTxt}${descTxt}\n*Total: ${formatMoney(o.total)}*\n\nObrigado pela preferência!${ass}`);
}
function abrirWhatsAppCliente(cliId) {
  const c = clientes.find(x => x.id === cliId); if (!c) return;
  const nome = (c.nome || '').split(' ')[0] || 'tudo bem';
  const ass = empresa.nome ? `\n_${empresa.nome}_` : '';
  abrirWhatsApp(c.telefone, `Olá ${nome}, tudo bem? Passando para saber se precisa de afiação de tesouras ou algum material.${ass}`);
}
function abrirWhatsAppAgenda(agId) {
  const a = agenda.find(x => x.id === agId); if (!a) return;
  const nome = (a.clienteNome || '').split(' ')[0] || 'tudo bem';
  const ass = empresa.nome ? `\n_${empresa.nome}_` : '';
  abrirWhatsApp(a.telefone, `Olá ${nome}! Confirmando seu horário no dia ${formatDateBr(a.data)} às ${a.hora} (${a.servico}).${ass}`);
}
function pedirCpfWhatsApp(osId) {
  const o = ordens.find(x => x.id === osId); if (!o) return;
  const cliCad = o.clienteId ? clientes.find(c => c.id === o.clienteId) : null;
  const tel = o.cliente?.telefone || cliCad?.telefone || '';
  const nome = (o.cliente?.nome || 'cliente').split(' ')[0];
  const doc = o.cliente?.cpfCnpj || cliCad?.cpfCnpj || '';
  const ass = empresa.nome ? `\n_${empresa.nome}_` : '';
  abrirWhatsApp(tel, `Olá ${nome}, tudo bem? Tentei emitir a Nota Fiscal do atendimento ${o.numero} (${formatDateBr(o.data)}), mas o CPF/CNPJ informado${doc ? ` (${doc})` : ''} deu erro/inválido. Poderia me confirmar o número certinho para eu emitir?${ass}`);
}
function toggleStatusConcluida(id) {
  const o = ordens.find(i => i.id === id); if (!o) return;
  const novoStatus = o.status === 'Concluída' ? 'Concluída - NF não emitida' : 'Concluída';
  userRef().collection('ordens').doc(id).set({ ...o, status: novoStatus }).catch(() => showToast('Erro ao atualizar.', 'error'));
  showToast(novoStatus === 'Concluída' ? `Ordem ${o.numero} marcada como Concluída (NF emitida)!` : `Ordem ${o.numero} voltou para NF pendente.`, novoStatus === 'Concluída' ? 'success' : 'warn');
}
function toggleStatusErroDoc(id) {
  const o = ordens.find(i => i.id === id); if (!o) return;
  const novoStatus = o.status === 'Concluída - Erro CPF/CNPJ' ? 'Concluída - NF não emitida' : 'Concluída - Erro CPF/CNPJ';
  userRef().collection('ordens').doc(id).set({ ...o, status: novoStatus }).catch(() => showToast('Erro ao atualizar.', 'error'));
  showToast(novoStatus === 'Concluída - Erro CPF/CNPJ' ? `Ordem ${o.numero} marcada: Erro de CPF/CNPJ na NF!` : `Ordem ${o.numero} voltou para NF não emitida.`, novoStatus === 'Concluída - Erro CPF/CNPJ' ? 'warn' : 'success');
}

// ================= AUTH & SINCRONIZAÇÃO =================
function atualizarPillStatus() {
  const pill = document.getElementById('cloud-status-pill'); if (!pill) return;
  const temPend = pendingClientes || pendingOrdens || pendingAgenda || pendingGastos || pendingEspera;
  if (!navigator.onLine) { pill.className = 'cloud-pill offline'; pill.textContent = temPend ? '📴 Offline (Na fila)' : '📴 Modo Offline'; if (temPend) estavaPendente = true; }
  else if (temPend) { pill.className = 'cloud-pill syncing'; pill.textContent = '🔄 Sincronizando...'; estavaPendente = true; }
  else { pill.className = 'cloud-pill online'; pill.textContent = '☁️ Nuvem Conectada'; if (estavaPendente) { estavaPendente = false; showToast('☁️ Tudo sincronizado com a nuvem!'); } }
}
window.addEventListener('online', () => { atualizarPillStatus(); showToast((pendingClientes || pendingOrdens || pendingAgenda || pendingGastos || pendingEspera) ? '🌐 Internet voltou! Enviando dados...' : '🌐 Internet conectada!'); });
window.addEventListener('offline', () => { atualizarPillStatus(); showToast('📴 Sem internet — tudo salvo no aparelho!', 'warn'); });

auth.onAuthStateChanged((user) => {
  if (user) {
    currentUser = user;
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('app').style.display = 'block';
    document.getElementById('user-email-display').textContent = user.email;
    atualizarPillStatus(); iniciarEscutaNuvem(user.uid);
  } else {
    currentUser = null; pararEscutaNuvem();
    document.getElementById('app').style.display = 'none';
    document.getElementById('auth-screen').style.display = 'flex';
  }
});
function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('btn-mode-login').classList.toggle('active', mode === 'login');
  document.getElementById('btn-mode-register').classList.toggle('active', mode === 'register');
  document.getElementById('auth-password').setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
  document.getElementById('auth-submit-btn').textContent = mode === 'login' ? 'Entrar na Minha Conta' : 'Criar Conta Grátis';
}
function toggleAuthPassword() {
  const inp = document.getElementById('auth-password'), btn = document.getElementById('toggle-pass-btn');
  if (inp.type === 'password') { inp.type = 'text'; btn.textContent = '🙈'; } else { inp.type = 'password'; btn.textContent = '👁️'; }
}
function traduzirErroAuth(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') return 'E-mail ou senha incorretos.';
  if (code === 'auth/email-already-in-use') return 'Este e-mail já tem conta! Clique em "Entrar".';
  if (code === 'auth/weak-password') return 'A senha precisa ter pelo menos 6 caracteres.';
  if (code === 'auth/invalid-email') return 'Digite um e-mail válido.';
  if (code === 'auth/network-request-failed') return 'Sem internet para fazer o primeiro login.';
  return err?.message || 'Erro ao fazer login.';
}
async function handleAuthSubmit(e) {
  e.preventDefault();
  if (!navigator.onLine) { showToast('Conecte-se à internet para entrar pela primeira vez.', 'error'); return; }
  const email = document.getElementById('auth-email').value.trim(), senha = document.getElementById('auth-password').value;
  const remember = document.getElementById('auth-remember-me').checked, btn = document.getElementById('auth-submit-btn');
  btn.disabled = true;
  try {
    if (remember) localStorage.setItem(SAVED_EMAIL_KEY, email); else localStorage.removeItem(SAVED_EMAIL_KEY);
    await auth.setPersistence(remember ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION);
    if (authMode === 'login') { await auth.signInWithEmailAndPassword(email, senha); showToast('Bem-vindo(a) de volta!'); }
    else { await auth.createUserWithEmailAndPassword(email, senha); showToast('Conta criada com sucesso!'); }
  } catch (err) { showToast(traduzirErroAuth(err), 'error'); }
  finally { btn.disabled = false; }
}
async function handleResetPassword() {
  const email = document.getElementById('auth-email').value.trim();
  if (!email) { showToast('Digite seu e-mail acima primeiro.', 'error'); return; }
  try { await auth.sendPasswordResetEmail(email); showToast('E-mail de redefinição enviado!'); }
  catch (err) { showToast(traduzirErroAuth(err), 'error'); }
}
function logout() {
  if (!navigator.onLine && !confirm('Você está sem internet! Se sair agora, só conseguirá entrar quando tiver internet. Sair?')) return;
  auth.signOut();
}
function userRef() { return db.collection('usuarios').doc(currentUser.uid); }
function pararEscutaNuvem() {
  [unsubClientes, unsubOrdens, unsubAgenda, unsubGastos, unsubEspera, unsubEmpresa, unsubMapa].forEach(u => { if (u) u(); });
  clientes = []; ordens = []; agenda = []; gastos = []; espera = []; empresa = {};
  osClienteTravadoId = ''; osPermitirMesmoTelefone = false; fichaClienteAtualId = ''; mapaRegiaoSelecionada = ''; mapaProspects = []; mapaPinAtivoId = ''; espCidadeFiltro = '';
  pendingClientes = false; pendingOrdens = false; pendingAgenda = false; pendingGastos = false; pendingEspera = false;
}
function iniciarEscutaNuvem(uid) {
  pararEscutaNuvem();
  const ref = db.collection('usuarios').doc(uid);
  unsubClientes = ref.collection('clientes').onSnapshot({ includeMetadataChanges: true }, (snap) => {
    pendingClientes = snap.metadata.hasPendingWrites; atualizarPillStatus();
    clientes = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
    renderClientes(); renderOsList(); verificarClienteExistenteOs();
    if (document.getElementById('duplicados-modal').classList.contains('open')) renderModalDuplicados();
    if (document.getElementById('tab-agenda').classList.contains('active')) renderAgenda();
    if (document.getElementById('tab-espera').classList.contains('active')) renderEspera();
    if (document.getElementById('tab-mapa').classList.contains('active')) renderMapaTab(false);
    if (fichaClienteAtualId && document.getElementById('cliente-ficha-modal').classList.contains('open')) renderFichaCliente(fichaClienteAtualId);
  }, () => showToast('Erro de permissão no banco.', 'error'));

  unsubOrdens = ref.collection('ordens').onSnapshot({ includeMetadataChanges: true }, (snap) => {
    pendingOrdens = snap.metadata.hasPendingWrites; atualizarPillStatus();
    ordens = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0));
    renderOsList(); renderClientes();
    if (!document.getElementById('os-edit-id').value) { osNumeroSugerido = proximoNumeroOs(); document.getElementById('os-numero').value = osNumeroSugerido; }
    if (document.getElementById('tab-relatorios').classList.contains('active')) { popularAnosRelatorio(); renderRelatorios(); }
    if (document.getElementById('tab-mapa').classList.contains('active')) renderMapaTab(false);
    if (fichaClienteAtualId && document.getElementById('cliente-ficha-modal').classList.contains('open')) renderFichaCliente(fichaClienteAtualId);
  });

  unsubAgenda = ref.collection('agenda').onSnapshot({ includeMetadataChanges: true }, (snap) => {
    pendingAgenda = snap.metadata.hasPendingWrites; atualizarPillStatus();
    agenda = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => (a.hora || '').localeCompare(b.hora || '') || (a.criadoEm || 0) - (b.criadoEm || 0));
    if (document.getElementById('tab-agenda').classList.contains('active')) renderAgenda();
    if (document.getElementById('tab-mapa').classList.contains('active')) renderMapaTab(false);
    if (fichaClienteAtualId && document.getElementById('cliente-ficha-modal').classList.contains('open')) renderFichaCliente(fichaClienteAtualId);
  });

  unsubGastos = ref.collection('gastos').onSnapshot({ includeMetadataChanges: true }, (snap) => {
    pendingGastos = snap.metadata.hasPendingWrites; atualizarPillStatus();
    gastos = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));
    renderGastos();
    if (document.getElementById('tab-relatorios').classList.contains('active')) renderRelatorios();
  });

  unsubEspera = ref.collection('espera').onSnapshot({ includeMetadataChanges: true }, (snap) => {
    pendingEspera = snap.metadata.hasPendingWrites; atualizarPillStatus();
    espera = snap.docs.map(d => ({ ...d.data(), id: d.id })).sort((a, b) => (a.data || '').localeCompare(b.data || '') || (a.criadoEm || 0) - (b.criadoEm || 0));
    atualizarBadgeEspera();
    if (document.getElementById('tab-espera').classList.contains('active')) renderEspera();
  });

  unsubEmpresa = ref.collection('config').doc('empresa').onSnapshot((doc) => {
    empresa = doc.exists ? doc.data() : {}; loadEmpresaForm();
  });

  unsubMapa = ref.collection('config').doc('mapa_cidades').onSnapshot((doc) => {
    if (doc.exists) {
      mapaCidadesCache = { ...mapaCidadesCache, ...(doc.data() || {}) };
      localStorage.setItem(MAPA_CACHE_KEY, JSON.stringify(mapaCidadesCache));
      if (document.getElementById('tab-mapa').classList.contains('active')) atualizarCamadasEListaMapa();
    }
  });
}
function switchTab(tabName) {
  document.querySelectorAll('.tab-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`tab-${tabName}`).classList.add('active');
  const btn = document.querySelector(`.nav-btn[data-tab="${tabName}"]`);
  if (btn) btn.classList.add('active');
  if (tabName === 'relatorios') { popularAnosRelatorio(); renderRelatorios(); }
  if (tabName === 'agenda') renderAgenda();
  if (tabName === 'espera') renderEspera();
  if (tabName === 'gastos') renderGastos();
  if (tabName === 'mapa') setTimeout(() => renderMapaTab(true), 60);
}

// ================= CLIENTES =================
function handleSaveCliente(e) {
  e.preventDefault(); if (!currentUser) return;
  const editId = document.getElementById('cli-edit-id').value, id = editId || uid();
  const existente = editId ? clientes.find(c => c.id === editId) : null;
  const cpf = document.getElementById('cli-cpf').value.trim();
  const cnpj = document.getElementById('cli-cnpj').value.trim();
  const dados = {
    ...(existente || {}),
    id,
    nome: document.getElementById('cli-nome').value.trim(),
    cpf,
    cnpj,
    cpfCnpj: cnpj || cpf,
    telefone: document.getElementById('cli-telefone').value.trim(),
    instagram: document.getElementById('cli-instagram').value.trim(),
    instagramPessoal: document.getElementById('cli-instagram-pessoal').value.trim(),
    endereco: document.getElementById('cli-endereco').value.trim(),
    cidade: titleCaseBr(document.getElementById('cli-cidade').value.trim()),
    estado: document.getElementById('cli-estado').value.trim().toUpperCase(),
    criadoEm: existente?.criadoEm || Date.now()
  };
  if (!editId) {
    const match = encontrarClienteCorrespondenteDetalhado('', dados.cpf, dados.telefone, false, dados.cnpj);
    if (match) {
      const cEx = match.cliente;
      const detalhes = [
        `• Nome: ${cEx.nome || '(Sem nome)'}`,
        getClienteCpf(cEx) ? `• CPF: ${getClienteCpf(cEx)}` : '',
        getClienteCnpj(cEx) ? `• CNPJ: ${getClienteCnpj(cEx)}` : '',
        cEx.telefone ? `• Telefone: ${cEx.telefone}` : '',
        cEx.cidade ? `• Cidade: ${[cEx.cidade, cEx.estado].filter(Boolean).join(' - ')}` : ''
      ].filter(Boolean).join('\n');
      const confirmar = confirm(
        `⚠️ Já existe um cliente cadastrado com o mesmo ${match.motivo}:\n\n${detalhes}\n\n` +
        `Clique em OK para CADASTRAR NOVO mesmo assim (ex: outro profissional do mesmo salão),\n` +
        `ou em CANCELAR para ver o cadastro já existente na lista.`
      );
      if (!confirmar) {
        const termo = cEx.telefone || getClienteCnpj(cEx) || getClienteCpf(cEx) || cEx.nome || '';
        if (termo) { document.getElementById('cli-search').value = termo; onCliSearchInput(); }
        showToast(`Cadastro não duplicado. Veja "${cEx.nome || 'o cliente'}" na lista abaixo.`, 'warn');
        return;
      }
    }
  }
  if (existente && (existente.endereco !== dados.endereco || normText(existente.cidade) !== normText(dados.cidade))) { delete dados.lat; delete dados.lng; }
  userRef().collection('clientes').doc(id).set(dados).catch(() => showToast('Erro ao sincronizar cliente.', 'error'));
  showToast(navigator.onLine ? (editId ? 'Cliente atualizado!' : 'Cliente salvo na nuvem!') : 'Salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
  resetClienteForm();
}
function editCliente(id) {
  const c = clientes.find(i => i.id === id); if (!c) return;
  document.getElementById('cli-edit-id').value = c.id;
  document.getElementById('cli-nome').value = c.nome || '';
  document.getElementById('cli-cpf').value = getClienteCpf(c);
  document.getElementById('cli-cnpj').value = getClienteCnpj(c);
  document.getElementById('cli-telefone').value = c.telefone || '';
  document.getElementById('cli-instagram').value = c.instagram || '';
  document.getElementById('cli-instagram-pessoal').value = c.instagramPessoal || '';
  document.getElementById('cli-endereco').value = c.endereco || '';
  document.getElementById('cli-cidade').value = c.cidade || '';
  document.getElementById('cli-estado').value = c.estado || '';
  cnpjConsultadoCli = onlyDigits(getClienteCnpj(c));
  document.getElementById('cli-form-title').textContent = 'Editar Cliente';
  document.getElementById('cli-submit-btn').textContent = '💾 Atualizar Cliente';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function deleteCliente(id) {
  if (!confirm('Deseja realmente excluir este cliente?')) return;
  if (fichaClienteAtualId === id) fecharFichaCliente();
  userRef().collection('clientes').doc(id).delete().catch(() => showToast('Erro ao excluir.', 'error'));
  showToast(navigator.onLine ? 'Cliente excluído.' : 'Excluído no aparelho.', navigator.onLine ? 'success' : 'warn');
}
function resetClienteForm() {
  document.getElementById('cliente-form').reset();
  document.getElementById('cli-edit-id').value = '';
  document.getElementById('cli-instagram-pessoal').value = '';
  cnpjConsultadoCli = '';
  document.getElementById('cli-form-title').textContent = 'Cadastrar Cliente';
  document.getElementById('cli-submit-btn').textContent = '💾 Salvar Cliente';
}
function onCliSearchInput() { cliRenderLimit = PAGE_SIZE; renderClientes(); }
function mostrarMaisClientes() { cliRenderLimit += PAGE_SIZE; renderClientes(); }
function calcularResumoClientes() {
  const mapId = {}, mapCpf = {}, mapTel = {}, mapNome = {};
  const add = (map, key, val, dt) => {
    if (!key) return;
    if (!map[key]) map[key] = { qtd: 0, total: 0, ultima: '' };
    if (val !== null) { map[key].qtd++; map[key].total += val; }
    if (dt && dt > map[key].ultima) map[key].ultima = dt;
  };
  ordens.forEach(o => {
    const val = Number(o.total) || 0, dt = o.data || '';
    if (o.clienteId) add(mapId, o.clienteId, val, dt);
    const cpfD = normalizarCpfCnpjChave(getClienteCpf(o.cliente)); if (cpfD) add(mapCpf, cpfD, val, dt);
    const cnpjD = normalizarCpfCnpjChave(getClienteCnpj(o.cliente)); if (cnpjD) add(mapCpf, cnpjD, val, dt);
    const telK = normalizarTelefoneChave(o.cliente?.telefone); if (telK) add(mapTel, telK, val, dt);
    const nomeN = normText(o.cliente?.nome); if (nomeN.length >= 2) add(mapNome, nomeN, val, dt);
  });
  agenda.forEach(a => {
    if (a.status !== 'Atendido' || !a.data) return;
    if (a.clienteId) add(mapId, a.clienteId, null, a.data);
    const telK = normalizarTelefoneChave(a.telefone); if (telK) add(mapTel, telK, null, a.data);
    const nomeN = normText(a.clienteNome); if (nomeN.length >= 2) add(mapNome, nomeN, null, a.data);
  });
  return { mapId, mapCpf, mapTel, mapNome };
}
function onCliUfFilterChange() {
  const selCid = document.getElementById('cli-filter-cidade');
  if (selCid) selCid.value = '';
  cliRenderLimit = PAGE_SIZE;
  renderClientes();
}

function atualizarFiltrosUfCidadeClientes() {
  const selUf = document.getElementById('cli-filter-uf');
  const selCid = document.getElementById('cli-filter-cidade');
  if (!selUf || !selCid) return;

  const ufAtual = selUf.value;
  const cidAtual = selCid.value;

  const ufsSet = new Set();
  clientes.forEach(c => {
    const uf = String(c.estado || '').trim().toUpperCase();
    if (uf) ufsSet.add(uf);
  });
  const ufsOrdenadas = Array.from(ufsSet).sort((a, b) => a.localeCompare(b));
  selUf.innerHTML = `<option value="">Todas UFs</option>` +
    ufsOrdenadas.map(uf => `<option value="${escapeHtml(uf)}">${escapeHtml(uf)}</option>`).join('');
  selUf.value = ufsSet.has(ufAtual) ? ufAtual : '';

  const ufFiltro = selUf.value;
  const cidsMap = new Map();
  clientes.forEach(c => {
    if (ufFiltro && String(c.estado || '').trim().toUpperCase() !== ufFiltro) return;
    const cidRaw = String(c.cidade || '').trim();
    if (!cidRaw) return;
    const key = normText(cidRaw);
    if (!cidsMap.has(key)) cidsMap.set(key, titleCaseBr(cidRaw));
  });
  const cidsOrdenadas = Array.from(cidsMap.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  selCid.innerHTML = `<option value="">Todas Cidades</option>` +
    cidsOrdenadas.map(([k, lbl]) => `<option value="${escapeHtml(k)}">${escapeHtml(lbl)}</option>`).join('');
  selCid.value = cidsMap.has(cidAtual) ? cidAtual : '';
}

function renderClientes() {
  atualizarFiltrosUfCidadeClientes();
  const tbody = document.getElementById('clientes-tbody'), moreBox = document.getElementById('cli-load-more');
  const q = document.getElementById('cli-search').value;
  const ufFiltro = document.getElementById('cli-filter-uf')?.value || '';
  const cidFiltro = document.getElementById('cli-filter-cidade')?.value || '';
  const only90d = document.getElementById('cli-filter-60d')?.checked || false;

  const chipWrap = document.getElementById('cli-chip-60d-wrap');
  if (chipWrap) chipWrap.classList.toggle('active', only90d);

  const search = normText(q), searchDigits = onlyDigits(q), searchTelKey = normalizarTelefoneChave(q);
  const { mapId, mapCpf, mapTel, mapNome } = calcularResumoClientes();

  const getResumo = (c) =>
    mapId[c.id] ||
    mapCpf[normalizarCpfCnpjChave(getClienteCnpj(c))] ||
    mapCpf[normalizarCpfCnpjChave(getClienteCpf(c))] ||
    mapTel[normalizarTelefoneChave(c.telefone)] ||
    mapNome[normText(c.nome)] ||
    null;

  let total90d = 0;
  clientes.forEach(c => {
    const st = getResumo(c);
    if (st) {
      const dias = diasDesde(st.ultima);
      if (dias !== null && dias >= 90) total90d++;
    }
  });
  const lbl90 = document.getElementById('cli-filter-60d-lbl');
  if (lbl90) lbl90.textContent = `⏰ +90d sem retorno (${total90d})`;

  const filtrados = clientes.filter(c => {
    if (ufFiltro && String(c.estado || '').trim().toUpperCase() !== ufFiltro) return false;
    if (cidFiltro && normText(c.cidade || '') !== cidFiltro) return false;
    if (only90d) {
      const st = getResumo(c);
      const dias = st ? diasDesde(st.ultima) : null;
      if (dias === null || dias < 90) return false;
    }
    if (!search && !searchDigits) return true;
    const cpfVal = getClienteCpf(c), cnpjVal = getClienteCnpj(c);
    const t = normText([c.nome, cpfVal, cnpjVal, c.cpfCnpj, c.telefone, c.instagram, c.instagramPessoal, c.endereco, c.cidade, c.estado].join(' '));
    return (search && t.includes(search)) ||
      (searchDigits.length >= 3 && (onlyDigits(cpfVal).includes(searchDigits) || onlyDigits(cnpjVal).includes(searchDigits) || onlyDigits(c.telefone).includes(searchDigits))) ||
      (searchTelKey && normalizarTelefoneChave(c.telefone) === searchTelKey);
  });

  if (only90d) {
    filtrados.sort((a, b) => {
      const dA = diasDesde(getResumo(a)?.ultima) ?? 0;
      const dB = diasDesde(getResumo(b)?.ultima) ?? 0;
      return dB - dA || (getResumo(b)?.total || 0) - (getResumo(a)?.total || 0);
    });
  }

  document.getElementById('cli-count-label').textContent = `${clientes.length} cliente(s) cadastrado(s)${filtrados.length !== clientes.length ? ` • ${filtrados.length} encontrado(s)` : ''}${only90d ? ' (mais tempo sem retorno primeiro)' : ''} — toque no nome ou em 👤 para ver a ficha`;
  if (!filtrados.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty-state">Nenhum cliente encontrado com esse filtro.</td></tr>`;
    moreBox.style.display = 'none';
    return;
  }

  tbody.innerHTML = filtrados.slice(0, cliRenderLimit).map(c => {
    const st = getResumo(c);
    const ocAbertas = (Array.isArray(c.ocorrencias) ? c.ocorrencias : []).filter(oc => oc.status === 'Em aberto').length;
    const ocBadge = ocAbertas ? ` <span class="badge badge-cancelado" title="Reclamação/Ocorrência em aberto">⚠️ ${ocAbertas} ocorr.</span>` : '';
    let histHtml = '';
    if (st) {
      const dias = diasDesde(st.ultima), alerta = (dias !== null && dias >= 90) ? ` <span class="badge badge-sem-nf">⏰ ${dias}d sem retorno</span>` : '';
      histHtml = `<div style="font-size:0.78rem; color:var(--muted); margin-top:2px;">${st.qtd} OS • Total: <strong>${formatMoney(st.total)}</strong> • Última: ${formatDateBr(st.ultima)}${alerta}</div>`;
    }
    const igHtml = renderInstagramBadge(c.instagram, c.instagramPessoal) || '<span style="color:#94a3b8">—</span>';
    const cpfVal = getClienteCpf(c);
    const cnpjVal = getClienteCnpj(c);
    const hasTel = onlyDigits(c.telefone).length >= 10;
    const nomeTxt = c.nome ? escapeHtml(c.nome) : '<span style="color:#94a3b8">(Sem nome)</span>';
    const cidadeTxt = c.cidade ? escapeHtml(c.cidade) : '—';
    const ufTxt = c.estado ? escapeHtml(String(c.estado).trim().toUpperCase()) : '—';
    return `<tr>
      <td><strong class="cli-name-link" onclick="abrirFichaCliente('${c.id}')" title="Abrir Ficha, Gráficos e Reclamações">${nomeTxt}</strong>${ocBadge}${histHtml}</td>
      <td class="cli-col-insta">${igHtml}</td>
      <td class="cli-col-nowrap">${escapeHtml(cpfVal) || '—'}</td>
      <td class="cli-col-nowrap">${escapeHtml(cnpjVal) || '—'}</td>
      <td class="cli-col-nowrap">${escapeHtml(c.telefone) || '—'}</td>
      <td>${escapeHtml(c.endereco) || '—'}</td>
      <td class="cli-col-nowrap">${cidadeTxt}</td>
      <td class="cli-col-uf">${ufTxt}</td>
      <td style="text-align:right; white-space:nowrap;">
        <button class="btn btn-primary btn-sm" onclick="abrirFichaCliente('${c.id}')" title="Ficha do Cliente, Gráficos e Reclamações">👤</button>
        ${hasTel ? `<button class="btn btn-success btn-sm" onclick="abrirWhatsAppCliente('${c.id}')" title="Chamar no WhatsApp">💬</button>` : ''}
        <button class="btn btn-outline btn-sm" onclick="editCliente('${c.id}')" title="Editar">✏️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteCliente('${c.id}')" title="Excluir">🗑️</button>
      </td>
    </tr>`;
  }).join('');

  if (filtrados.length > cliRenderLimit) {
    moreBox.style.display = 'block';
    moreBox.innerHTML = `<button type="button" class="btn btn-outline btn-sm" onclick="mostrarMaisClientes()">Mostrar mais (${filtrados.length - cliRenderLimit} restantes)</button>`;
  } else moreBox.style.display = 'none';
}

// ================= FICHA COMPLETA DO CLIENTE =================
function obterHistoricoCliente(c) {
  const cpfDig = normalizarCpfCnpjChave(getClienteCpf(c));
  const cnpjDig = normalizarCpfCnpjChave(getClienteCnpj(c));
  const telKey = normalizarTelefoneChave(c.telefone), nomeN = normText(c.nome);
  const osList = ordens.filter(o => {
    const oCpf = normalizarCpfCnpjChave(getClienteCpf(o.cliente));
    const oCnpj = normalizarCpfCnpjChave(getClienteCnpj(o.cliente));
    return o.clienteId === c.id ||
      (cpfDig && (oCpf === cpfDig || oCnpj === cpfDig)) ||
      (cnpjDig && (oCnpj === cnpjDig || oCpf === cnpjDig)) ||
      (telKey && normalizarTelefoneChave(o.cliente?.telefone) === telKey) ||
      (nomeN.length >= 2 && normText(o.cliente?.nome) === nomeN);
  }).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));

  const osChrono = [...osList].reverse();
  const agList = agenda.filter(a =>
    a.clienteId === c.id ||
    (telKey && normalizarTelefoneChave(a.telefone) === telKey) ||
    (nomeN.length >= 2 && normText(a.clienteNome) === nomeN)
  ).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.hora || '').localeCompare(a.hora || ''));

  let totalGasto = 0, vezesAfiacao = 0, qtdAfiacao = 0, valorAfiacao = 0;
  let vezesVendas = 0, qtdVendas = 0, valorVendas = 0, valorOutros = 0;
  let ultimaData = '';

  osList.forEach(o => {
    totalGasto += Number(o.total) || 0;
    if (o.data && o.data > ultimaData) ultimaData = o.data;
    let temAfi = false, temVen = false;
    (o.itens || []).forEach(it => {
      const prod = (it.produto || '').trim();
      const q = Number(it.qtd) || 0;
      const val = q * (Number(it.valorUnit) || 0);
      if (prod === 'Afiação de Tesouras') { temAfi = true; qtdAfiacao += q; valorAfiacao += val; }
      else if (prod === 'Vendas de Tesouras') { temVen = true; qtdVendas += q; valorVendas += val; }
      else { valorOutros += val; }
    });
    if (temAfi) vezesAfiacao++;
    if (temVen) vezesVendas++;
  });

  let agAtendidos = 0;
  agList.forEach(a => {
    if (a.status === 'Atendido') {
      agAtendidos++;
      if (a.data && a.data > ultimaData) ultimaData = a.data;
    }
  });

  const qtdOs = osList.length;
  const ticketMedio = qtdOs > 0 ? totalGasto / qtdOs : 0;
  const diasUltima = diasDesde(ultimaData);

  return {
    osList, osChrono, agList, agAtendidos,
    totalGasto, qtdOs, ticketMedio,
    vezesAfiacao, qtdAfiacao, valorAfiacao,
    vezesVendas, qtdVendas, valorVendas, valorOutros,
    ultimaData, diasUltima
  };
}

function abrirFichaCliente(cliId) {
  const c = clientes.find(x => x.id === cliId);
  if (!c) { showToast('Cliente não encontrado no cadastro.', 'error'); return; }
  fichaClienteAtualId = cliId;
  fecharFormOcorrenciaFicha();
  fecharFormNotaFiscalFicha();
  document.getElementById('cliente-ficha-modal').classList.add('open');
  renderFichaCliente(cliId);
  carregarNotasFiscaisFicha(cliId);
}

function fecharFichaCliente() {
  document.getElementById('cliente-ficha-modal').classList.remove('open');
  fichaClienteAtualId = '';
  fecharFormOcorrenciaFicha();
  fecharFormNotaFiscalFicha();
  fichaNotasFiscais = [];
  if (chartInstances.fichaEvolucao) { chartInstances.fichaEvolucao.destroy(); chartInstances.fichaEvolucao = null; }
  if (chartInstances.fichaDivisao) { chartInstances.fichaDivisao.destroy(); chartInstances.fichaDivisao = null; }
}

function renderFichaCliente(cliId) {
  const c = clientes.find(x => x.id === cliId);
  if (!c) { fecharFichaCliente(); return; }

  const st = obterHistoricoCliente(c);
  const ocorrencias = (Array.isArray(c.ocorrencias) ? [...c.ocorrencias] : []).sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));
  const ocAbertas = ocorrencias.filter(oc => oc.status === 'Em aberto').length;
  const ocResolvidas = ocorrencias.length - ocAbertas;

  document.getElementById('ficha-cli-nome').textContent = `👤 ${c.nome || '(Cliente sem nome)'}`;
  const cidUf = [c.cidade, c.estado].filter(Boolean).join(' - ');
  document.getElementById('ficha-cli-sub').textContent = cidUf ? `Região: ${cidUf}` : 'Ficha completa, gráficos e ocorrências';

  const infoPartes = [];
  if (getClienteCpf(c)) infoPartes.push(`<span class="ficha-info-item"><strong>CPF:</strong> ${escapeHtml(getClienteCpf(c))}</span>`);
  if (getClienteCnpj(c)) infoPartes.push(`<span class="ficha-info-item"><strong>CNPJ:</strong> ${escapeHtml(getClienteCnpj(c))}</span>`);
  if (c.telefone) infoPartes.push(`<span class="ficha-info-item"><strong>Telefone:</strong> ${escapeHtml(c.telefone)}</span>`);
  if (c.instagram || c.instagramPessoal) infoPartes.push(`<span class="ficha-info-item">${renderInstagramBadge(c.instagram, c.instagramPessoal)}</span>`);
  if (c.endereco) infoPartes.push(`<span class="ficha-info-item"><strong>Endereço:</strong> ${escapeHtml(c.endereco)}</span>`);
  if (cidUf) infoPartes.push(`<span class="ficha-info-item"><strong>Cidade/UF:</strong> ${escapeHtml(cidUf)}</span>`);
  if (ocAbertas > 0) infoPartes.push(`<span class="badge badge-cancelado">⚠️ ${ocAbertas} reclamação/ocorrência em aberto</span>`);
  document.getElementById('ficha-cli-info').innerHTML = infoPartes.length ? infoPartes.join('') : '<span style="color:var(--muted);">Sem dados de contato preenchidos.</span>';

  const hasTel = onlyDigits(c.telefone).length >= 10;
  document.getElementById('ficha-cli-acoes').innerHTML = `
    ${hasTel ? `<button type="button" class="btn btn-success btn-sm" onclick="abrirWhatsAppCliente('${c.id}')">💬 WhatsApp</button>` : ''}
    <button type="button" class="btn btn-primary btn-sm" onclick="novaOsDaFicha('${c.id}')">🛠️ Nova OS</button>
    <button type="button" class="btn btn-outline btn-sm" onclick="agendarDaFicha('${c.id}')">📅 Agendar</button>
    <button type="button" class="btn btn-outline btn-sm" onclick="abrirGpsCliente('${c.id}')">📍 GPS</button>
    <button type="button" class="btn btn-outline btn-sm" onclick="editarCliDaFicha('${c.id}')">✏️ Editar Cadastro</button>
  `;

  document.getElementById('ficha-kpi-total').textContent = formatMoney(st.totalGasto);
  document.getElementById('ficha-kpi-total-sub').textContent = `${st.qtdOs} OS • Ticket: ${formatMoney(st.ticketMedio)}`;
  document.getElementById('ficha-kpi-afiacao').textContent = formatMoney(st.valorAfiacao);
  document.getElementById('ficha-kpi-afiacao-sub').textContent = `${st.vezesAfiacao} vez(es) • ${st.qtdAfiacao} tesoura(s)`;
  document.getElementById('ficha-kpi-vendas').textContent = formatMoney(st.valorVendas);
  document.getElementById('ficha-kpi-vendas-sub').textContent = `${st.vezesVendas} vez(es) • ${st.qtdVendas} tesoura(s)`;
  document.getElementById('ficha-kpi-ultima').textContent = st.ultimaData ? formatDateBr(st.ultimaData) : 'Sem visita';
  const diasTxt = st.diasUltima === null ? 'Nenhuma OS' : (st.diasUltima === 0 ? 'Hoje' : `Há ${st.diasUltima} dia(s)`);
  document.getElementById('ficha-kpi-ultima-sub').textContent = `${diasTxt} • ${st.agAtendidos} atend. agenda`;
  document.getElementById('ficha-kpi-reclamacoes').textContent = ocorrencias.length;
  document.getElementById('ficha-kpi-reclamacoes-sub').textContent = `${ocAbertas} em aberto • ${ocResolvidas} resolvida(s)`;

  const selOs = document.getElementById('ficha-oc-os');
  const valOsAtual = selOs.value;
  selOs.innerHTML = `<option value="">Geral / Sem OS vinculada</option>` + st.osList.map(o => `<option value="${escapeHtml(o.numero)}">${escapeHtml(o.numero)} (${formatDateBr(o.data)} - ${formatMoney(o.total)})</option>`).join('');
  if (valOsAtual && Array.from(selOs.options).some(op => op.value === valOsAtual)) selOs.value = valOsAtual;

  const ocListaEl = document.getElementById('ficha-oc-lista');
  if (!ocorrencias.length) {
    ocListaEl.innerHTML = `<div class="empty-state" style="padding:1rem;">Nenhuma reclamação ou ocorrência registrada para este cliente.</div>`;
  } else {
    ocListaEl.innerHTML = `<div class="ficha-oc-list">` + ocorrencias.map(oc => {
      const isRes = oc.status === 'Resolvida';
      return `<div class="ficha-oc-item ${isRes ? 'resolvida' : ''}">
        <div class="ficha-oc-body">
          <div class="ficha-oc-head">
            <strong>${formatDateBr(oc.data)}</strong>
            <span class="badge ${isRes ? 'badge-concluida' : 'badge-cancelado'}">${escapeHtml(oc.status)}</span>
            <span class="badge badge-agendado">${escapeHtml(oc.tipo || 'Ocorrência')}</span>
            ${oc.osNumero ? `<span class="badge badge-sem-nf">${escapeHtml(oc.osNumero)}</span>` : ''}
          </div>
          <div class="ficha-oc-desc">${escapeHtml(oc.descricao)}</div>
          ${oc.solucao ? `<div class="ficha-oc-sol">✓ Solução: ${escapeHtml(oc.solucao)}</div>` : ''}
        </div>
        <div class="btn-group">
          <button type="button" class="btn ${isRes ? 'btn-outline' : 'btn-success'} btn-sm" onclick="toggleStatusOcorrenciaFicha('${oc.id}')">${isRes ? '↺ Reabrir' : '✓ Resolver'}</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="editarOcorrenciaFicha('${oc.id}')">✏️</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="excluirOcorrenciaFicha('${oc.id}')">🗑️</button>
        </div>
      </div>`;
    }).join('') + `</div>`;
  }

  document.getElementById('ficha-os-count').textContent = `${st.osList.length} ordem(ns) encontrada(s)`;
  document.getElementById('ficha-os-tbody').innerHTML = !st.osList.length
    ? `<tr><td colspan="6" class="empty-state">Nenhuma Ordem de Serviço registrada para este cliente.</td></tr>`
    : st.osList.map(o => {
        const itensHtml = (o.itens && o.itens.length)
          ? o.itens.map(i => `<div>${i.qtd}x ${escapeHtml(i.produto)} <span style="color:var(--muted);">(${formatMoney(i.valorUnit)} un.)</span></div>`).join('')
          : '—';
        const obsHtml = o.observacoes ? `<div style="font-size:11px; color:var(--muted); margin-top:2px;">📝 ${escapeHtml(o.observacoes)}</div>` : '';
        const descHtml = o.desconto > 0 ? `<div style="font-size:10px; color:var(--danger);">- ${formatMoney(o.desconto)} desc.</div>` : '';
        return `<tr>
          <td><strong>${escapeHtml(o.numero)}</strong></td>
          <td>${formatDateBr(o.data)}</td>
          <td>${itensHtml}${obsHtml}</td>
          <td>${badgeStatus(o.status)}</td>
          <td style="text-align:right; white-space:nowrap;"><strong>${formatMoney(o.total)}</strong>${descHtml}</td>
          <td style="text-align:right; white-space:nowrap;">
            <button type="button" class="btn btn-success btn-sm" onclick="abrirWhatsAppOs('${o.id}')" title="Enviar no WhatsApp">💬</button>
            <button type="button" class="btn btn-outline btn-sm" onclick="editarOsDaFicha('${o.id}')" title="Editar OS">✏️</button>
          </td>
        </tr>`;
      }).join('');

  document.getElementById('ficha-ag-count').textContent = `${st.agList.length} agendamento(s) encontrado(s)`;
  document.getElementById('ficha-ag-tbody').innerHTML = !st.agList.length
    ? `<tr><td colspan="4" class="empty-state">Nenhum agendamento encontrado para este cliente.</td></tr>`
    : st.agList.map(a => `<tr>
        <td><strong>${formatDateBr(a.data)}</strong> ${escapeHtml(a.hora || '')}</td>
        <td>${escapeHtml(a.servico || '—')}</td>
        <td>${badgeStatus(a.status)}</td>
        <td>${escapeHtml(a.observacao || '—')}</td>
      </tr>`).join('');

  requestAnimationFrame(() => {
    if (fichaClienteAtualId === cliId && document.getElementById('cliente-ficha-modal').classList.contains('open')) {
      renderGraficosFicha(st);
    }
  });
}

function renderGraficosFicha(st) {
  if (typeof Chart === 'undefined') return;
  const dark = document.body.classList.contains('dark');
  const txtCol = dark ? '#82ad8a' : '#404040';
  const gridCol = dark ? '#2a3a2f' : '#c0c0c0';
  const borderBar = dark ? '#0c120e' : '#000';

  const labels = [], dataAfi = [], dataVen = [], dataOut = [];
  if (st.osChrono.length <= 15) {
    document.getElementById('ficha-chart-evolucao-sub').textContent = st.osChrono.length
      ? `${st.osChrono.length} atendimento(s) em ordem cronológica`
      : 'Sem atendimentos registrados';
    st.osChrono.forEach(o => {
      labels.push(`${formatDateBr(o.data).slice(0, 5)} (${o.numero})`);
      let vAfi = 0, vVen = 0, vOut = 0;
      (o.itens || []).forEach(it => {
        const val = (Number(it.qtd) || 0) * (Number(it.valorUnit) || 0);
        if (it.produto === 'Afiação de Tesouras') vAfi += val;
        else if (it.produto === 'Vendas de Tesouras') vVen += val;
        else vOut += val;
      });
      dataAfi.push(vAfi); dataVen.push(vVen); dataOut.push(vOut);
    });
  } else {
    document.getElementById('ficha-chart-evolucao-sub').textContent = 'Agrupado por mês (Afiação vs Vendas)';
    const mesesMap = new Map();
    st.osChrono.forEach(o => {
      const ym = (o.data || '').slice(0, 7) || 'Sem data';
      if (!mesesMap.has(ym)) mesesMap.set(ym, { afi: 0, ven: 0, out: 0 });
      const slot = mesesMap.get(ym);
      (o.itens || []).forEach(it => {
        const val = (Number(it.qtd) || 0) * (Number(it.valorUnit) || 0);
        if (it.produto === 'Afiação de Tesouras') slot.afi += val;
        else if (it.produto === 'Vendas de Tesouras') slot.ven += val;
        else slot.out += val;
      });
    });
    mesesMap.forEach((v, ym) => {
      const p = ym.split('-');
      labels.push(p.length === 2 ? `${p[1]}/${p[0].slice(2)}` : ym);
      dataAfi.push(v.afi); dataVen.push(v.ven); dataOut.push(v.out);
    });
  }

  const datasetsEvolucao = [
    { label: 'Afiação', data: dataAfi, backgroundColor: dark ? '#39ff78' : '#006600', borderColor: borderBar, borderWidth: 1 },
    { label: 'Vendas', data: dataVen, backgroundColor: dark ? '#c084fc' : '#4b0082', borderColor: borderBar, borderWidth: 1 }
  ];
  if (dataOut.some(v => v > 0)) {
    datasetsEvolucao.push({ label: 'Outros', data: dataOut, backgroundColor: dark ? '#ffbb33' : '#804000', borderColor: borderBar, borderWidth: 1 });
  }

  createOrUpdateChart('fichaEvolucao', 'ficha-chart-evolucao', {
    type: 'bar',
    data: { labels: labels.length ? labels : ['Sem dados'], datasets: labels.length ? datasetsEvolucao : [{ label: 'Sem OS', data: [0], backgroundColor: gridCol }] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { position: 'bottom', labels: { color: dark ? '#d6f5dc' : '#000', boxWidth: 12 } },
        tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${formatMoney(c.parsed.y)}` } }
      },
      scales: {
        x: { stacked: true, ticks: { color: txtCol, maxRotation: 35, minRotation: 0 }, grid: { color: gridCol } },
        y: { stacked: true, beginAtZero: true, ticks: { color: txtCol, callback: v => 'R$ ' + Number(v).toLocaleString('pt-BR') }, grid: { color: gridCol } }
      }
    }
  });

  const somaItens = st.valorAfiacao + st.valorVendas + st.valorOutros;
  if (somaItens <= 0) {
    document.getElementById('ficha-chart-divisao-sub').textContent = 'Sem itens faturados ainda';
    createOrUpdateChart('fichaDivisao', 'ficha-chart-divisao', {
      type: 'doughnut',
      data: { labels: ['Sem movimentação'], datasets: [{ data: [1], backgroundColor: [gridCol], borderColor: borderBar, borderWidth: 1 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: txtCol } }, tooltip: { callbacks: { label: () => ' Sem movimentação ainda' } } } }
    });
  } else {
    document.getElementById('ficha-chart-divisao-sub').textContent = `Total dos itens: ${formatMoney(somaItens)}`;
    const divLabels = ['Afiação de Tesouras', 'Vendas de Tesouras'];
    const divData = [st.valorAfiacao, st.valorVendas];
    const divColors = dark ? ['#39ff78', '#c084fc'] : ['#006600', '#4b0082'];
    if (st.valorOutros > 0) { divLabels.push('Outros'); divData.push(st.valorOutros); divColors.push(dark ? '#ffbb33' : '#804000'); }
    createOrUpdateChart('fichaDivisao', 'ficha-chart-divisao', {
      type: 'doughnut',
      data: { labels: divLabels, datasets: [{ data: divData, backgroundColor: divColors, borderColor: borderBar, borderWidth: 1 }] },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: dark ? '#d6f5dc' : '#000', boxWidth: 12 } },
          tooltip: {
            callbacks: {
              label: c => {
                const pct = somaItens > 0 ? Math.round((c.parsed / somaItens) * 100) : 0;
                return ` ${c.label}: ${formatMoney(c.parsed)} (${pct}%)`;
              }
            }
          }
        }
      }
    });
  }
}

function toggleFormOcorrenciaFicha() {
  const form = document.getElementById('ficha-oc-form');
  if (form.style.display === 'block') { fecharFormOcorrenciaFicha(); return; }
  document.getElementById('ficha-oc-edit-id').value = '';
  document.getElementById('ficha-oc-data').value = todayIso();
  document.getElementById('ficha-oc-tipo').value = 'Reclamação / Garantia';
  document.getElementById('ficha-oc-os').value = '';
  document.getElementById('ficha-oc-status').value = 'Em aberto';
  document.getElementById('ficha-oc-desc').value = '';
  document.getElementById('ficha-oc-solucao').value = '';
  document.getElementById('ficha-oc-submit-btn').textContent = '💾 Salvar Registro';
  form.style.display = 'block';
  document.getElementById('ficha-oc-desc').focus();
}

function fecharFormOcorrenciaFicha() {
  const form = document.getElementById('ficha-oc-form');
  if (form) { form.style.display = 'none'; form.reset(); }
  const ed = document.getElementById('ficha-oc-edit-id');
  if (ed) ed.value = '';
}

function handleSaveOcorrenciaFicha(e) {
  e.preventDefault();
  if (!currentUser || !fichaClienteAtualId) return;
  const c = clientes.find(x => x.id === fichaClienteAtualId);
  if (!c) return;
  const editId = document.getElementById('ficha-oc-edit-id').value;
  const lista = Array.isArray(c.ocorrencias) ? [...c.ocorrencias] : [];
  const ex = editId ? lista.find(o => o.id === editId) : null;
  const novo = {
    id: editId || uid(),
    data: document.getElementById('ficha-oc-data').value || todayIso(),
    tipo: document.getElementById('ficha-oc-tipo').value,
    osNumero: document.getElementById('ficha-oc-os').value,
    status: document.getElementById('ficha-oc-status').value,
    descricao: document.getElementById('ficha-oc-desc').value.trim(),
    solucao: document.getElementById('ficha-oc-solucao').value.trim(),
    criadoEm: ex?.criadoEm || Date.now()
  };
  if (!novo.descricao) { showToast('Descreva a reclamação ou anotação.', 'warn'); return; }
  const atualizada = editId ? lista.map(o => o.id === editId ? novo : o) : [novo, ...lista];
  const cliAtualizado = { ...c, ocorrencias: atualizada };
  const idx = clientes.findIndex(x => x.id === c.id);
  if (idx !== -1) clientes[idx] = cliAtualizado;
  userRef().collection('clientes').doc(c.id).set(cliAtualizado).catch(() => showToast('Erro ao salvar registro.', 'error'));
  fecharFormOcorrenciaFicha();
  renderFichaCliente(c.id);
  renderClientes();
  showToast(editId ? 'Registro atualizado!' : 'Ocorrência registrada na ficha!');
}

function editarOcorrenciaFicha(ocId) {
  const c = clientes.find(x => x.id === fichaClienteAtualId); if (!c) return;
  const oc = (c.ocorrencias || []).find(o => o.id === ocId); if (!oc) return;
  document.getElementById('ficha-oc-edit-id').value = oc.id;
  document.getElementById('ficha-oc-data').value = oc.data || todayIso();
  document.getElementById('ficha-oc-tipo').value = oc.tipo || 'Reclamação / Garantia';
  document.getElementById('ficha-oc-os').value = oc.osNumero || '';
  document.getElementById('ficha-oc-status').value = oc.status || 'Em aberto';
  document.getElementById('ficha-oc-desc').value = oc.descricao || '';
  document.getElementById('ficha-oc-solucao').value = oc.solucao || '';
  document.getElementById('ficha-oc-submit-btn').textContent = '💾 Atualizar Registro';
  document.getElementById('ficha-oc-form').style.display = 'block';
  document.getElementById('ficha-oc-form').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function toggleStatusOcorrenciaFicha(ocId) {
  const c = clientes.find(x => x.id === fichaClienteAtualId); if (!c) return;
  const lista = Array.isArray(c.ocorrencias) ? [...c.ocorrencias] : [];
  const atualizada = lista.map(o => o.id === ocId ? { ...o, status: o.status === 'Resolvida' ? 'Em aberto' : 'Resolvida' } : o);
  const cliAtualizado = { ...c, ocorrencias: atualizada };
  const idx = clientes.findIndex(x => x.id === c.id);
  if (idx !== -1) clientes[idx] = cliAtualizado;
  userRef().collection('clientes').doc(c.id).set(cliAtualizado).catch(() => showToast('Erro ao atualizar.', 'error'));
  renderFichaCliente(c.id);
  renderClientes();
}

function excluirOcorrenciaFicha(ocId) {
  if (!confirm('Remover esta reclamação / ocorrência da ficha?')) return;
  const c = clientes.find(x => x.id === fichaClienteAtualId); if (!c) return;
  const atualizada = (c.ocorrencias || []).filter(o => o.id !== ocId);
  const cliAtualizado = { ...c, ocorrencias: atualizada };
  const idx = clientes.findIndex(x => x.id === c.id);
  if (idx !== -1) clientes[idx] = cliAtualizado;
  userRef().collection('clientes').doc(c.id).set(cliAtualizado).catch(() => showToast('Erro ao excluir.', 'error'));
  renderFichaCliente(c.id);
  renderClientes();
  showToast('Registro removido.');
}

function novaOsDaFicha(cliId) { fecharFichaCliente(); switchTab('os'); resetOsForm(); aplicarClienteNaOs(cliId); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function agendarDaFicha(cliId) { fecharFichaCliente(); switchTab('agenda'); abrirModalAgenda(agDiaSel, '09:00'); selecionarClienteAgenda(cliId); }
function editarCliDaFicha(cliId) { fecharFichaCliente(); switchTab('clientes'); editCliente(cliId); }
function editarOsDaFicha(osId) { fecharFichaCliente(); switchTab('os'); editOs(osId); }
// ================= BUSCA & ATUALIZAÇÃO NA OS =================
function filtrarClientesRapido(qRaw) {
  const qNorm = normText(qRaw), qDigits = onlyDigits(qRaw), qTelKey = normalizarTelefoneChave(qRaw);
  return clientes.filter(c => {
    const cpf = getClienteCpf(c), cnpj = getClienteCnpj(c);
    return (qNorm && (normText(c.nome).includes(qNorm) || normText(c.instagram).includes(qNorm) || normText(c.instagramPessoal).includes(qNorm) || normText(cpf).includes(qNorm) || normText(cnpj).includes(qNorm))) ||
      (qDigits.length >= 2 && (onlyDigits(cpf).includes(qDigits) || onlyDigits(cnpj).includes(qDigits) || onlyDigits(c.telefone).includes(qDigits))) ||
      (qTelKey && normalizarTelefoneChave(c.telefone) === qTelKey);
  }).slice(0, 12);
}
function buscarClientesOs() {
  const qRaw = document.getElementById('os-cli-busca').value.trim(), box = document.getElementById('os-cli-resultados');
  if (!qRaw) { box.classList.remove('open'); box.innerHTML = ''; return; }
  const enc = filtrarClientesRapido(qRaw), digits = onlyDigits(qRaw), ehCnpjValido = digits.length === 14 && validarCnpj(digits);
  box.innerHTML = !enc.length
    ? `<div class="cli-result-item" onclick="usarBuscaComoNovoCliente()"><span class="cli-result-name" style="color:#9a3412;">${ehCnpjValido ? `🔍 Buscar CNPJ ${escapeHtml(formatarCnpj(digits))} na Receita` : `🆕 Nenhum cliente encontrado para "${escapeHtml(qRaw)}"`}</span><span class="cli-result-meta">${ehCnpjValido ? 'Toque para preencher todos os dados do CNPJ' : 'Toque aqui para preencher como novo cliente'}</span></div>`
    : enc.map(c => `<div class="cli-result-item" onclick="aplicarClienteNaOs('${c.id}')"><span class="cli-result-name">${escapeHtml(c.nome)||'(Sem nome)'}</span><span class="cli-result-meta">${escapeHtml([getClienteCpf(c),getClienteCnpj(c),c.telefone,c.instagram,c.cidade,c.estado].filter(Boolean).join(' • ')||'Sem dados')}</span></div>`).join('');
  box.classList.add('open');
}
function usarBuscaComoNovoCliente() {
  const qRaw = document.getElementById('os-cli-busca').value.trim(), digits = onlyDigits(qRaw);
  document.getElementById('os-cli-resultados').classList.remove('open');
  document.getElementById('os-cliente-id').value = '';
  osClienteTravadoId = '';
  osPermitirMesmoTelefone = false;
  const pareceTelefone = qRaw.includes('(') || qRaw.trim().startsWith('+') || (digits.length >= 12 && digits.startsWith('55') && digits.length <= 13) || (digits.length === 10 && !!normalizarTelefoneChave(qRaw));
  if (digits.length === 14 && validarCnpj(digits)) {
    document.getElementById('os-cli-cnpj').value = formatarCnpj(digits); document.getElementById('os-cli-busca').value = '';
    if (navigator.onLine) buscarDadosCnpj('os', true);
    else { document.getElementById('os-cli-nome').focus(); verificarClienteExistenteOs(); }
  } else if (pareceTelefone) {
    document.getElementById('os-cli-telefone').value = qRaw; document.getElementById('os-cli-busca').value = '';
    document.getElementById('os-cli-nome').focus(); verificarClienteExistenteOs();
  } else if (digits.length >= 5 && digits.length >= qRaw.replace(/[\.\-\/\s]/g, '').length) {
    document.getElementById('os-cli-cpf').value = digits.length === 11 ? formatarCpf(digits) : qRaw;
    document.getElementById('os-cli-busca').value = '';
    document.getElementById('os-cli-nome').focus(); verificarClienteExistenteOs();
  } else if (qRaw.startsWith('@') || qRaw.toLowerCase().includes('instagram.com')) {
    document.getElementById('os-cli-instagram').value = qRaw; document.getElementById('os-cli-busca').value = '';
    document.getElementById('os-cli-nome').focus(); verificarClienteExistenteOs();
  } else {
    document.getElementById('os-cli-nome').value = qRaw; document.getElementById('os-cli-busca').value = '';
    document.getElementById('os-cli-cpf').focus(); verificarClienteExistenteOs();
  }
}
function aplicarClienteNaOs(id) {
  const c = clientes.find(i => i.id === id); if (!c) return;
  osClienteTravadoId = c.id;
  osPermitirMesmoTelefone = false;
  document.getElementById('os-cliente-id').value = c.id;
  document.getElementById('os-cli-nome').value = c.nome || '';
  document.getElementById('os-cli-cpf').value = getClienteCpf(c);
  document.getElementById('os-cli-cnpj').value = getClienteCnpj(c);
  document.getElementById('os-cli-telefone').value = c.telefone || '';
  document.getElementById('os-cli-instagram').value = c.instagram || '';
  document.getElementById('os-cli-instagram-pessoal').value = c.instagramPessoal || '';
  document.getElementById('os-cli-endereco').value = c.endereco || '';
  document.getElementById('os-cli-cidade').value = c.cidade || '';
  document.getElementById('os-cli-estado').value = c.estado || '';
  document.getElementById('os-cli-busca').value = '';
  cnpjConsultadoOs = onlyDigits(getClienteCnpj(c));
  document.getElementById('os-cli-resultados').classList.remove('open');
  verificarClienteExistenteOs();
}
function limparClienteDaOs() {
  ['os-cliente-id','os-cli-busca','os-cli-nome','os-cli-cpf','os-cli-cnpj','os-cli-telefone','os-cli-instagram','os-cli-instagram-pessoal','os-cli-endereco','os-cli-cidade','os-cli-estado'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  osClienteTravadoId = '';
  osPermitirMesmoTelefone = false;
  cnpjConsultadoOs = '';
  document.getElementById('os-cli-resultados').classList.remove('open');
  verificarClienteExistenteOs();
}
function onOsTelefoneInput() {
  osPermitirMesmoTelefone = false;
  verificarClienteExistenteOs();
}
function permitirMesmoTelefoneOs() {
  osPermitirMesmoTelefone = true;
  verificarClienteExistenteOs();
}
function encontrarClienteCorrespondenteDetalhado(nome, cpf = '', telefone = '', ignorarTelefone = false, cnpj = '') {
  const cnpjDig = normalizarCpfCnpjChave(cnpj);
  const cpfDig = normalizarCpfCnpjChave(cpf);
  const telKey = ignorarTelefone ? '' : normalizarTelefoneChave(telefone);
  const nomeN = normText(nome);
  if (cnpjDig) {
    const p = clientes.find(c =>
      normalizarCpfCnpjChave(getClienteCnpj(c)) === cnpjDig ||
      normalizarCpfCnpjChave(getClienteCpf(c)) === cnpjDig ||
      normalizarCpfCnpjChave(c.cpfCnpj) === cnpjDig
    );
    if (p) return { cliente: p, motivo: 'CNPJ' };
  }
  if (cpfDig) {
    const p = clientes.find(c =>
      normalizarCpfCnpjChave(getClienteCpf(c)) === cpfDig ||
      normalizarCpfCnpjChave(getClienteCnpj(c)) === cpfDig ||
      normalizarCpfCnpjChave(c.cpfCnpj) === cpfDig
    );
    if (p) return { cliente: p, motivo: 'CPF' };
  }
  if (telKey) { const p = clientes.find(c => normalizarTelefoneChave(c.telefone) === telKey); if (p) return { cliente: p, motivo: 'Telefone' }; }
  if (nomeN.length >= 2) { const p = clientes.find(c => normText(c.nome) === nomeN); if (p) return { cliente: p, motivo: 'Nome' }; }
  return null;
}
function encontrarClienteCorrespondente(nome, cpf = '', telefone = '', cnpj = '') {
  return encontrarClienteCorrespondenteDetalhado(nome, cpf, telefone, false, cnpj)?.cliente || null;
}
function verificarClienteExistenteOs() {
  const box = document.getElementById('os-cli-status-box');
  const nome = document.getElementById('os-cli-nome').value.trim();
  const cpf = document.getElementById('os-cli-cpf').value.trim();
  const cnpj = document.getElementById('os-cli-cnpj').value.trim();
  const tel = document.getElementById('os-cli-telefone').value.trim();
  const ig = document.getElementById('os-cli-instagram').value.trim();
  const igPess = document.getElementById('os-cli-instagram-pessoal').value.trim();
  const end = document.getElementById('os-cli-endereco').value.trim();
  const cid = document.getElementById('os-cli-cidade').value.trim();
  const est = document.getElementById('os-cli-estado').value.trim().toUpperCase();

  const travado = osClienteTravadoId ? clientes.find(c => c.id === osClienteTravadoId) : null;
  if (!travado) osClienteTravadoId = '';
  const temTelValido = !!normalizarTelefoneChave(tel);
  if (!travado && !nome && onlyDigits(cpf).length < 5 && onlyDigits(cnpj).length < 5 && !temTelValido) {
    document.getElementById('os-cliente-id').value = '';
    box.className = 'cli-status-banner';
    box.innerHTML = '';
    return;
  }
  const matchObj = travado ? { cliente: travado, motivo: '' } : encontrarClienteCorrespondenteDetalhado(nome, cpf, tel, osPermitirMesmoTelefone, cnpj);
  const match = matchObj?.cliente || null;
  if (match) {
    document.getElementById('os-cliente-id').value = match.id;
    const matchCpf = getClienteCpf(match), matchCnpj = getClienteCnpj(match);
    const campos = [
      ['Nome', nome, match.nome || ''],
      ['CPF', cpf, matchCpf],
      ['CNPJ', cnpj, matchCnpj],
      ['Telefone', tel, match.telefone || ''],
      ['Instagram Trabalho', ig, match.instagram || ''],
      ['Instagram Pessoal', igPess, match.instagramPessoal || ''],
      ['Endereço', end, match.endereco || ''],
      ['Cidade', cid, match.cidade || ''],
      ['UF', est, String(match.estado || '').trim().toUpperCase()]
    ];
    const alterados = campos.filter(([, osV, cadV]) => osV !== '' && osV !== String(cadV).trim()).map(([lbl]) => lbl);
    const faltaNaOs = campos.some(([, osV, cadV]) => osV === '' && String(cadV).trim() !== '');
    const mkAtualizar = document.getElementById('os-atualizar-cli-check')?.checked || false;
    const motivoTxt = (!travado && matchObj?.motivo) ? ` <span style="font-weight:400;">(mesmo ${matchObj.motivo})</span>` : '';
    const docsCad = getClienteDocsTexto(match);
    let infoHtml = `<div>✅ <strong>Cliente já cadastrado${motivoTxt}:</strong> ${escapeHtml(match.nome || docsCad || match.telefone)} ${docsCad ? `(${escapeHtml(docsCad)})` : ''}`;
    if (alterados.length) infoHtml += `<div style="font-size:0.8rem; margin-top:2px;">• Novos/alterados: <strong>${escapeHtml(alterados.join(', '))}</strong></div>`;
    infoHtml += `</div>`;
    const acoes = [];
    if (faltaNaOs) acoes.push(`<button type="button" class="btn btn-success btn-sm" onclick="aplicarClienteNaOs('${match.id}')">⚡ Puxar dados</button>`);
    if (alterados.length) {
      acoes.push(`<label class="cli-save-check" style="color:#166534;"><input type="checkbox" id="os-atualizar-cli-check" ${mkAtualizar ? 'checked' : ''} />Atualizar ao salvar OS</label>`);
      acoes.push(`<button type="button" class="btn btn-primary btn-sm" onclick="atualizarClienteDaOs()">🔄 Atualizar cadastro</button>`);
    }
    if (!travado && matchObj?.motivo === 'Telefone') {
      acoes.push(`<button type="button" class="btn btn-outline btn-sm" onclick="permitirMesmoTelefoneOs()" title="Use se for outro barbeiro/profissional usando o mesmo telefone do salão">🆕 Outra pessoa (mesmo tel)</button>`);
    }
    box.className = 'cli-status-banner found';
    box.innerHTML = `${infoHtml}${acoes.length ? `<div class="btn-group">${acoes.join('')}</div>` : ''}`;
  } else {
    const mk = document.getElementById('os-salvar-novo-cli')?.checked || false;
    document.getElementById('os-cliente-id').value = '';
    box.className = 'cli-status-banner new';
    box.innerHTML = `<div>🆕 <strong>Cliente ainda não cadastrado.</strong></div><div class="btn-group"><label class="cli-save-check"><input type="checkbox" id="os-salvar-novo-cli" ${mk ? 'checked' : ''} />Salvar ao emitir OS</label><button type="button" class="btn btn-primary btn-sm" onclick="salvarClienteDaOs()">💾 Salvar agora</button></div>`;
  }
}
function atualizarClienteDaOs(silencioso = false) {
  if (!currentUser) return false;
  const cliId = document.getElementById('os-cliente-id').value || osClienteTravadoId;
  const cli = cliId ? clientes.find(c => c.id === cliId) : null;
  if (!cli) { if (!silencioso) showToast('Selecione um cliente cadastrado primeiro.', 'error'); return false; }
  const dadosAtualizados = { ...cli, cpf: getClienteCpf(cli), cnpj: getClienteCnpj(cli) };
  const novos = {
    nome: document.getElementById('os-cli-nome').value.trim(),
    cpf: document.getElementById('os-cli-cpf').value.trim(),
    cnpj: document.getElementById('os-cli-cnpj').value.trim(),
    telefone: document.getElementById('os-cli-telefone').value.trim(),
    instagram: document.getElementById('os-cli-instagram').value.trim(),
    instagramPessoal: document.getElementById('os-cli-instagram-pessoal').value.trim(),
    endereco: document.getElementById('os-cli-endereco').value.trim(),
    cidade: titleCaseBr(document.getElementById('os-cli-cidade').value.trim()),
    estado: document.getElementById('os-cli-estado').value.trim().toUpperCase()
  };
  let mudou = false;
  Object.keys(novos).forEach(k => {
    const atualCad = k === 'estado' ? String(dadosAtualizados[k] || '').trim().toUpperCase() : String(dadosAtualizados[k] || '').trim();
    if (novos[k] !== '' && novos[k] !== atualCad) { dadosAtualizados[k] = novos[k]; mudou = true; }
  });
  if (!mudou) { if (!silencioso) showToast('Nenhuma informação nova para atualizar.', 'warn'); return false; }
  dadosAtualizados.cpfCnpj = dadosAtualizados.cnpj || dadosAtualizados.cpf;
  if (dadosAtualizados.endereco !== cli.endereco || normText(dadosAtualizados.cidade) !== normText(cli.cidade)) { delete dadosAtualizados.lat; delete dadosAtualizados.lng; }
  userRef().collection('clientes').doc(cli.id).set(dadosAtualizados).catch(() => showToast('Erro ao atualizar cliente.', 'error'));
  const idx = clientes.findIndex(c => c.id === cli.id); if (idx !== -1) clientes[idx] = dadosAtualizados;
  if (!silencioso) {
    showToast(navigator.onLine ? `Cadastro de ${dadosAtualizados.nome || 'cliente'} atualizado!` : 'Atualização salva no aparelho!', navigator.onLine ? 'success' : 'warn');
    verificarClienteExistenteOs(); renderClientes();
  }
  return true;
}
function salvarClienteDaOs(silencioso = false) {
  if (!currentUser) return null;
  const nome = document.getElementById('os-cli-nome').value.trim();
  const cpf = document.getElementById('os-cli-cpf').value.trim();
  const cnpj = document.getElementById('os-cli-cnpj').value.trim();
  const telefone = document.getElementById('os-cli-telefone').value.trim();
  const instagram = document.getElementById('os-cli-instagram').value.trim();
  const instagramPessoal = document.getElementById('os-cli-instagram-pessoal').value.trim();
  const endereco = document.getElementById('os-cli-endereco').value.trim();
  const cidade = titleCaseBr(document.getElementById('os-cli-cidade').value.trim());
  const estado = document.getElementById('os-cli-estado').value.trim().toUpperCase();

  if (!nome && !cpf && !cnpj && !telefone && !instagram && !instagramPessoal && !endereco && !cidade && !estado) {
    if (!silencioso) showToast('Preencha algum dado antes de salvar.', 'error');
    return null;
  }
  const id = uid(), novoCli = { id, nome, cpf, cnpj, cpfCnpj: cnpj || cpf, telefone, instagram, instagramPessoal, endereco, cidade, estado, criadoEm: Date.now() };
  userRef().collection('clientes').doc(id).set(novoCli).catch(() => {});
  clientes.unshift(novoCli);
  osClienteTravadoId = id;
  osPermitirMesmoTelefone = false;
  document.getElementById('os-cliente-id').value = id;
  if (!silencioso) {
    showToast(navigator.onLine ? 'Cliente salvo no cadastro!' : 'Salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
    verificarClienteExistenteOs(); renderClientes();
  }
  return id;
}
document.addEventListener('click', (e) => {
  [['os-cli-busca','os-cli-resultados'],['ag-cli-busca','ag-cli-resultados'],['esp-cli-busca','esp-cli-resultados']].forEach(([inp, res]) => {
    const box = document.getElementById(res), el = document.getElementById(inp);
    if (box && el && !el.parentElement.contains(e.target)) box.classList.remove('open');
  });
});

// ================= VERIFICAR E MESCLAR DUPLICADOS =================
function carregarIgnoradosDuplicados() {
  try {
    const arr = JSON.parse(localStorage.getItem(DUP_IGNORED_KEY) || '[]');
    dupIgnoradosSet = new Set(Array.isArray(arr) ? arr : []);
  } catch { dupIgnoradosSet = new Set(); }
}
function salvarIgnoradosDuplicados() {
  localStorage.setItem(DUP_IGNORED_KEY, JSON.stringify(Array.from(dupIgnoradosSet)));
}
function chaveParIgnorado(idA, idB) { return [idA, idB].sort().join('|'); }
function grupoEstaIgnorado(membros) {
  if (membros.length < 2) return false;
  for (let i = 0; i < membros.length; i++) {
    for (let j = i + 1; j < membros.length; j++) {
      if (!dupIgnoradosSet.has(chaveParIgnorado(membros[i].id, membros[j].id))) return false;
    }
  }
  return true;
}

const PALAVRAS_GENERICAS_NOME = new Set([
  'barbearia','barbershop','barber','salao','studio','estetica','pet','shop','petshop','banho','tosa',
  'cabelo','cabeleireiro','cabeleireira','hair','beauty','beleza','centro','espaco','clube','club',
  'ltda','eireli','mei','rs','sc','pr','sp','poa','floripa','florianopolis','canoas','caxias','gravatai',
  'cachoeirinha','passo','fundo','torres','alvorada','viamao','esteio','sapucaia','montenegro','carazinho',
  'imbituba','marau','farroupilha','gramado','bento','goncalves','lajeado','pelotas','icara','criciuma',
  'tubarao','palhoca','santa','maria','sul','norte','leste','oeste','sao','do','da','de','dos','das','e',
  'em','na','no','masculino','feminino','rua','av','avenida','rod','rodovia','bairro','vila','sala','loja',
  'zona','sepe','antonio','patrulha','capao','canoa','xangrila','eldorado','sapiranga','campo','bom','novo',
  'hamburgo','leopoldo','vacaria','itajai','bombinhas','brusque','cruz','sem','cpf','cnpj'
]);
function extrairTokensSignificativos(nome) {
  return normText(nome).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !PALAVRAS_GENERICAS_NOME.has(w));
}
function nomesSaoCompativeis(membros) {
  const comNome = membros.filter(m => normText(m.nome).length >= 2);
  if (comNome.length <= 1) return true;
  for (let i = 0; i < comNome.length; i++) {
    for (let j = i + 1; j < comNome.length; j++) {
      const a = normText(comNome[i].nome), b = normText(comNome[j].nome);
      if (a === b || a.includes(b) || b.includes(a)) continue;
      const ta = extrairTokensSignificativos(comNome[i].nome);
      const tb = extrairTokensSignificativos(comNome[j].nome);
      const bate = ta.some(wa => tb.some(wb => wa === wb || (wa.length >= 4 && wb.startsWith(wa)) || (wb.length >= 4 && wa.startsWith(wb))));
      if (!bate) return false;
    }
  }
  return true;
}
function pontuarClientePrincipal(c, countsVinculo) {
  let pts = 0;
  if (normalizarCpfCnpjChave(c.cpfCnpj)) pts += 50 + (onlyDigits(c.cpfCnpj).length === 14 ? 5 : 0);
  if (c.instagram) pts += 20;
  if (c.endereco) pts += 15;
  if (c.cidade) pts += 15;
  if (c.estado) pts += 5;
  if (normalizarTelefoneChave(c.telefone)) pts += 12;
  else if (normalizarTelefoneSemDdd(c.telefone)) pts += 4;
  if (Array.isArray(c.ocorrencias) && c.ocorrencias.length) pts += 20;
  pts += (countsVinculo[c.id] || 0) * 15;
  pts += Math.min(10, (c.nome || '').trim().length * 0.1);
  return pts;
}

function agruparClientesDuplicados(incluirSemDdd = true, incluirNomes = false) {
  const n = clientes.length;
  if (n < 2) return [];

  const prevPrincipais = {};
  dupGruposAtuais.forEach(g => {
    g.membros.forEach(m => { prevPrincipais[m.id] = g.principalId; });
  });

  const parent = Array.from({ length: n }, (_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; };

  const cpfMap = new Map(), cnpjMap = new Map(), telMap = new Map(), telSuffixMap = new Map(), semDddMap = new Map();
  const nomeExatoMap = new Map(), parTokensMap = new Map();
  const motivosPorIdx = Array.from({ length: n }, () => new Set());

  clientes.forEach((c, idx) => {
    const cpfK = normalizarCpfCnpjChave(getClienteCpf(c));
    if (cpfK) {
      if (!cpfMap.has(cpfK)) cpfMap.set(cpfK, []);
      cpfMap.get(cpfK).push(idx);
    }
    const cnpjK = normalizarCpfCnpjChave(getClienteCnpj(c));
    if (cnpjK) {
      if (!cnpjMap.has(cnpjK)) cnpjMap.set(cnpjK, []);
      cnpjMap.get(cnpjK).push(idx);
    }
    const telK = normalizarTelefoneChave(c.telefone);
    if (telK) {
      if (!telMap.has(telK)) telMap.set(telK, []);
      telMap.get(telK).push(idx);
      const suf = telK.slice(-8);
      if (!telSuffixMap.has(suf)) telSuffixMap.set(suf, []);
      telSuffixMap.get(suf).push(idx);
    } else if (incluirSemDdd) {
      const semK = normalizarTelefoneSemDdd(c.telefone);
      if (semK) {
        if (!semDddMap.has(semK)) semDddMap.set(semK, []);
        semDddMap.get(semK).push(idx);
      }
    }

    if (incluirNomes) {
      const nFull = normText(c.nome);
      const tokens = Array.from(new Set(extrairTokensSignificativos(c.nome)));
      if (nFull.length >= 6 && tokens.length >= 1) {
        if (!nomeExatoMap.has(nFull)) nomeExatoMap.set(nFull, []);
        nomeExatoMap.get(nFull).push(idx);
      }
      if (tokens.length >= 2) {
        const top = tokens.slice(0, 5).sort();
        for (let i = 0; i < top.length; i++) {
          for (let j = i + 1; j < top.length; j++) {
            const par = `${top[i]}|${top[j]}`;
            if (!parTokensMap.has(par)) parTokensMap.set(par, []);
            parTokensMap.get(par).push(idx);
          }
        }
      }
    }
  });

  cpfMap.forEach(idxs => {
    if (idxs.length < 2) return;
    for (let i = 1; i < idxs.length; i++) union(idxs[0], idxs[i]);
    idxs.forEach(i => motivosPorIdx[i].add('CPF'));
  });
  cnpjMap.forEach(idxs => {
    if (idxs.length < 2) return;
    for (let i = 1; i < idxs.length; i++) union(idxs[0], idxs[i]);
    idxs.forEach(i => motivosPorIdx[i].add('CNPJ'));
  });
  telMap.forEach(idxs => {
    if (idxs.length < 2) return;
    for (let i = 1; i < idxs.length; i++) union(idxs[0], idxs[i]);
    idxs.forEach(i => motivosPorIdx[i].add('Telefone'));
  });

  if (incluirSemDdd) {
    semDddMap.forEach((idxsSem, suf) => {
      for (let i = 1; i < idxsSem.length; i++) {
        const c1 = clientes[idxsSem[0]], c2 = clientes[idxsSem[i]];
        if (!c1.cidade || !c2.cidade || normText(c1.cidade) === normText(c2.cidade)) {
          union(idxsSem[0], idxsSem[i]);
          motivosPorIdx[idxsSem[0]].add('Sem DDD');
          motivosPorIdx[idxsSem[i]].add('Sem DDD');
        }
      }
      const comDdd = telSuffixMap.get(suf) || [];
      idxsSem.forEach(iSem => {
        const cSem = clientes[iSem];
        comDdd.forEach(iCom => {
          const cCom = clientes[iCom];
          if (!cSem.cidade || !cCom.cidade || normText(cSem.cidade) === normText(cCom.cidade)) {
            union(iCom, iSem);
            motivosPorIdx[iCom].add('Sem DDD');
            motivosPorIdx[iSem].add('Sem DDD');
          }
        });
      });
    });
  }

  if (incluirNomes) {
    nomeExatoMap.forEach(idxs => {
      if (idxs.length < 2) return;
      for (let i = 1; i < idxs.length; i++) union(idxs[0], idxs[i]);
      idxs.forEach(i => motivosPorIdx[i].add('Nome parecido'));
    });
    parTokensMap.forEach(idxs => {
      if (idxs.length < 2 || idxs.length > 6) return;
      for (let i = 1; i < idxs.length; i++) union(idxs[0], idxs[i]);
      idxs.forEach(i => motivosPorIdx[i].add('Nome parecido'));
    });
  }

  const countsVinculo = {};
  ordens.forEach(o => { if (o.clienteId) countsVinculo[o.clienteId] = (countsVinculo[o.clienteId] || 0) + 1; });
  agenda.forEach(a => { if (a.clienteId) countsVinculo[a.clienteId] = (countsVinculo[a.clienteId] || 0) + 1; });
  espera.forEach(x => { if (x.clienteId) countsVinculo[x.clienteId] = (countsVinculo[x.clienteId] || 0) + 1; });

  const compMap = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!compMap.has(r)) compMap.set(r, { indices: [], motivos: new Set() });
    compMap.get(r).indices.push(i);
    motivosPorIdx[i].forEach(m => compMap.get(r).motivos.add(m));
  }

  const grupos = [];
  compMap.forEach(({ indices, motivos }) => {
    if (indices.length < 2) return;
    const membros = indices.map(i => clientes[i]).sort((a, b) => pontuarClientePrincipal(b, countsVinculo) - pontuarClientePrincipal(a, countsVinculo));
    if (grupoEstaIgnorado(membros)) return;

    let principalId = membros[0].id;
    const prev = membros.find(m => prevPrincipais[m.id] && membros.some(x => x.id === prevPrincipais[m.id]));
    if (prev) principalId = prevPrincipais[prev.id];

    const motivosArr = Array.from(motivos);
    const temDocIgual = motivosArr.includes('CPF') || motivosArr.includes('CNPJ');
    const temTelIgual = motivosArr.includes('Telefone');
    const soPorNome = !temDocIgual && !temTelIgual && motivosArr.includes('Nome parecido');
    const compativel = !soPorNome && (temDocIgual || nomesSaoCompativeis(membros));
    grupos.push({
      id: uid(),
      membros,
      principalId,
      motivos: motivosArr,
      seguro: compativel,
      soPorNome,
      countsVinculo
    });
  });

  return grupos.sort((a, b) => (b.seguro ? 1 : 0) - (a.seguro ? 1 : 0) || b.membros.length - a.membros.length);
}

function calcularPreviewMesclagem(grupo, nomeEditado = '') {
  const principal = grupo.membros.find(m => m.id === grupo.principalId) || grupo.membros[0];
  const outros = grupo.membros.filter(m => m.id !== principal.id);
  const ordenados = [principal, ...outros];

  const firstNonEmpty = (campo) => {
    for (const m of ordenados) {
      const v = String(m[campo] || '').trim();
      if (v) return v;
    }
    return '';
  };

  let cpf = '';
  for (const m of ordenados) {
    const v = getClienteCpf(m);
    if (normalizarCpfCnpjChave(v)) { cpf = v; break; }
  }
  if (!cpf) {
    for (const m of ordenados) { const v = getClienteCpf(m); if (v) { cpf = v; break; } }
  }

  let cnpj = '';
  for (const m of ordenados) {
    const v = getClienteCnpj(m);
    if (normalizarCpfCnpjChave(v)) { cnpj = v; break; }
  }
  if (!cnpj) {
    for (const m of ordenados) { const v = getClienteCnpj(m); if (v) { cnpj = v; break; } }
  }

  let telefone = '';
  for (const m of ordenados) {
    if (normalizarTelefoneChave(m.telefone)) { telefone = String(m.telefone).trim(); break; }
  }
  if (!telefone) telefone = firstNonEmpty('telefone');

  const instagram = firstNonEmpty('instagram');
  const instagramPessoal = firstNonEmpty('instagramPessoal');
  const endereco = firstNonEmpty('endereco');
  const cidade = titleCaseBr(firstNonEmpty('cidade'));
  const estado = firstNonEmpty('estado').toUpperCase();

  let lat = principal.lat, lng = principal.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') {
    const comCoord = ordenados.find(m => typeof m.lat === 'number' && typeof m.lng === 'number' && (!endereco || m.endereco === endereco));
    if (comCoord) { lat = comCoord.lat; lng = comCoord.lng; }
    else { lat = undefined; lng = undefined; }
  }

  const ocMap = new Map();
  ordenados.forEach(m => {
    (Array.isArray(m.ocorrencias) ? m.ocorrencias : []).forEach(oc => {
      const key = oc.id || `${oc.data}|${oc.descricao}`;
      if (!ocMap.has(key)) ocMap.set(key, oc);
    });
  });

  const nomePrincipal = String(principal.nome || '').trim();
  const nome = nomeEditado.trim() || nomePrincipal || firstNonEmpty('nome');

  const resultado = {
    ...principal,
    nome, cpf, cnpj, cpfCnpj: cnpj || cpf, telefone, instagram, instagramPessoal, endereco, cidade, estado
  };
  if (typeof lat === 'number' && typeof lng === 'number') { resultado.lat = lat; resultado.lng = lng; }
  else { delete resultado.lat; delete resultado.lng; }
  if (ocMap.size) resultado.ocorrencias = Array.from(ocMap.values());
  return resultado;
}

function abrirModalDuplicados() {
  document.getElementById('duplicados-modal').classList.add('open');
  renderModalDuplicados();
}
function fecharModalDuplicados() {
  document.getElementById('duplicados-modal').classList.remove('open');
}

function renderModalDuplicados() {
  const incluirSemDdd = document.getElementById('dup-incluir-sem-ddd')?.checked ?? true;
  const incluirNomes = document.getElementById('dup-incluir-nomes')?.checked ?? false;
  dupGruposAtuais = agruparClientesDuplicados(incluirSemDdd, incluirNomes);

  const totalRegistrosExtras = dupGruposAtuais.reduce((s, g) => s + (g.membros.length - 1), 0);
  const segurosCount = dupGruposAtuais.filter(g => g.seguro).length;
  const ambiguosCount = dupGruposAtuais.length - segurosCount;

  document.getElementById('dup-resumo-titulo').textContent = dupGruposAtuais.length
    ? `${dupGruposAtuais.length} grupo(s) encontrado(s) (${totalRegistrosExtras} cadastro(s) repetido(s))`
    : '✅ Nenhum cadastro duplicado encontrado!';
  document.getElementById('dup-resumo-sub').textContent = dupGruposAtuais.length
    ? `${segurosCount} seguro(s) para mesclar • ${ambiguosCount} para revisar manualmente`
    : (incluirNomes ? 'Nenhum duplicado encontrado nem por nome parecido.' : 'Dica: marque "Incluir nomes parecidos" para achar quem tem só CPF em um e só Tel no outro.');

  const btnSeguros = document.getElementById('dup-btn-mesclar-seguros');
  btnSeguros.style.display = segurosCount > 0 ? 'inline-flex' : 'none';
  btnSeguros.textContent = `⚡ Mesclar Todos os Seguros (${segurosCount})`;

  const btnIgn = document.getElementById('dup-btn-reset-ignorados');
  btnIgn.style.display = dupIgnoradosSet.size > 0 ? 'inline-flex' : 'none';

  const listaEl = document.getElementById('dup-lista');
  if (!dupGruposAtuais.length) {
    listaEl.innerHTML = `<div class="empty-state">Tudo limpo por aqui! Não há clientes duplicados com os filtros atuais.</div>`;
    return;
  }

  listaEl.innerHTML = dupGruposAtuais.map((g, idx) => {
    const preview = calcularPreviewMesclagem(g);
    const motivosBadges = g.motivos.map(m => `<span class="badge ${(m === 'CPF' || m === 'CNPJ') ? 'badge-concluida' : (m === 'Sem DDD' ? 'badge-sem-nf' : (m === 'Nome parecido' ? 'badge-roxo' : 'badge-agendado'))}">${escapeHtml(m)}</span>`).join(' ');
    const statusBadge = g.seguro
      ? `<span class="badge badge-concluida">⚡ Mesclagem Segura</span>`
      : (g.soPorNome
        ? `<span class="badge badge-cancelado">⚠️ Conferir se é a mesma pessoa</span>`
        : `<span class="badge badge-cancelado">⚠️ Nomes diferentes — revisar</span>`);

    const linhasHtml = g.membros.map(m => {
      const isP = m.id === g.principalId;
      const vinc = g.countsVinculo[m.id] || 0;
      const mCpf = getClienteCpf(m), mCnpj = getClienteCnpj(m);
      const meta = [
        mCpf ? `CPF: ${mCpf}` : '',
        mCnpj ? `CNPJ: ${mCnpj}` : '',
        m.telefone ? `Tel: ${m.telefone}` : '',
        m.instagram ? `Insta: ${m.instagram}` : '',
        m.instagramPessoal ? `Pessoal: ${m.instagramPessoal}` : '',
        [m.endereco, m.cidade, m.estado].filter(Boolean).join(', '),
        vinc > 0 ? `🔗 ${vinc} vínculo(s) (OS/Agenda)` : ''
      ].filter(Boolean).join(' • ');

      return `<label class="dup-cli-row ${isP ? 'principal' : ''}">
        <input type="radio" name="dup-pri-${idx}" ${isP ? 'checked' : ''} onchange="selecionarPrincipalDuplicado(${idx}, '${m.id}')" />
        <div style="flex:1; min-width:0;">
          <div><strong>${escapeHtml(m.nome || '(Sem nome)')}</strong> ${isP ? '<span class="badge badge-concluida" style="font-size:10px;">Principal</span>' : ''}</div>
          <div style="font-size:11px; color:var(--muted); word-break:break-word;">${escapeHtml(meta || 'Sem detalhes')}</div>
        </div>
      </label>`;
    }).join('');

    const previewMeta = [
      preview.cpf ? `CPF: ${preview.cpf}` : '',
      preview.cnpj ? `CNPJ: ${preview.cnpj}` : '',
      preview.telefone ? `📞 ${preview.telefone}` : '',
      preview.instagram ? `📸 ${preview.instagram}` : '',
      preview.instagramPessoal ? `👤 ${preview.instagramPessoal}` : '',
      [preview.endereco, preview.cidade, preview.estado].filter(Boolean).join(', ')
    ].filter(Boolean).join(' • ');

    return `<div class="dup-group-card ${g.seguro ? '' : 'ambiguo'}">
      <div class="dup-group-head">
        <div class="btn-group">${motivosBadges} ${statusBadge}</div>
        <div class="btn-group">
          <button type="button" class="btn btn-outline btn-sm" onclick="ignorarGrupoDuplicados(${idx})" title="Marcar como não duplicados (ex: 2 barbeiros do mesmo salão)">✕ Não são duplicados</button>
          <button type="button" class="btn btn-success btn-sm" onclick="mesclarGrupoDuplicados(${idx})">🔗 Mesclar (${g.membros.length} → 1)</button>
        </div>
      </div>
      <div class="dup-cli-rows">${linhasHtml}</div>
      <div class="dup-preview-box">
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px;">
          <strong style="white-space:nowrap;">Resultado final (Nome):</strong>
          <input type="text" id="dup-nome-${idx}" value="${escapeHtml(preview.nome)}" style="flex:1; min-width:200px; padding:3px 6px;" />
        </div>
        <div style="font-size:11px; color:var(--muted);">${escapeHtml(previewMeta || 'Sem outros dados')}</div>
      </div>
    </div>`;
  }).join('');
}

function selecionarPrincipalDuplicado(groupIdx, cliId) {
  const g = dupGruposAtuais[groupIdx];
  if (!g) return;
  g.principalId = cliId;
  renderModalDuplicados();
}

function ignorarGrupoDuplicados(groupIdx) {
  const g = dupGruposAtuais[groupIdx];
  if (!g) return;
  for (let i = 0; i < g.membros.length; i++) {
    for (let j = i + 1; j < g.membros.length; j++) {
      dupIgnoradosSet.add(chaveParIgnorado(g.membros[i].id, g.membros[j].id));
    }
  }
  salvarIgnoradosDuplicados();
  renderModalDuplicados();
  showToast('Grupo marcado como não duplicado.');
}

function limparIgnoradosDuplicados() {
  dupIgnoradosSet.clear();
  salvarIgnoradosDuplicados();
  renderModalDuplicados();
  showToast('Grupos ignorados restaurados para conferência.');
}

function prepararOperacoesMesclagemGrupo(g, nomeEditado = '') {
  const cliFinal = calcularPreviewMesclagem(g, nomeEditado);
  const removerIds = new Set(g.membros.filter(m => m.id !== cliFinal.id).map(m => m.id));
  const ops = [];

  ops.push({ type: 'set', ref: userRef().collection('clientes').doc(cliFinal.id), data: cliFinal });
  removerIds.forEach(remId => {
    ops.push({ type: 'delete', ref: userRef().collection('clientes').doc(remId) });
  });

  ordens.forEach(o => {
    if (removerIds.has(o.clienteId)) {
      const novoO = { ...o, clienteId: cliFinal.id };
      ops.push({ type: 'set', ref: userRef().collection('ordens').doc(o.id), data: novoO });
    }
  });
  agenda.forEach(a => {
    if (removerIds.has(a.clienteId)) {
      const novoA = { ...a, clienteId: cliFinal.id };
      ops.push({ type: 'set', ref: userRef().collection('agenda').doc(a.id), data: novoA });
    }
  });
  espera.forEach(x => {
    if (removerIds.has(x.clienteId)) {
      const novoX = { ...x, clienteId: cliFinal.id };
      ops.push({ type: 'set', ref: userRef().collection('espera').doc(x.id), data: novoX });
    }
  });

  return { cliFinal, removerIds, ops };
}

async function executarOperacoesEmLotes(ops) {
  for (let i = 0; i < ops.length; i += 400) {
    const batch = db.batch();
    ops.slice(i, i + 400).forEach(op => {
      if (op.type === 'set') batch.set(op.ref, op.data);
      else if (op.type === 'delete') batch.delete(op.ref);
    });
    if (navigator.onLine) await batch.commit();
    else batch.commit().catch(() => {});
  }
}

async function mesclarGrupoDuplicados(groupIdx) {
  if (!currentUser) return;
  const g = dupGruposAtuais[groupIdx];
  if (!g) return;

  const nomeEditado = document.getElementById(`dup-nome-${groupIdx}`)?.value || '';
  const { cliFinal, removerIds, ops } = prepararOperacoesMesclagemGrupo(g, nomeEditado);

  const idxP = clientes.findIndex(c => c.id === cliFinal.id);
  if (idxP !== -1) clientes[idxP] = cliFinal;
  clientes = clientes.filter(c => !removerIds.has(c.id));
  ordens.forEach(o => { if (removerIds.has(o.clienteId)) o.clienteId = cliFinal.id; });
  agenda.forEach(a => { if (removerIds.has(a.clienteId)) a.clienteId = cliFinal.id; });
  espera.forEach(x => { if (removerIds.has(x.clienteId)) x.clienteId = cliFinal.id; });

  try {
    await executarOperacoesEmLotes(ops);
    showToast(`🔗 "${cliFinal.nome || 'Cliente'}" unificado (${g.membros.length} → 1)!`);
  } catch {
    showToast('Erro ao gravar mesclagem no banco.', 'error');
  }
  renderClientes();
  renderOsList();
  renderModalDuplicados();
}

async function mesclarTodosSegurosDuplicados() {
  if (!currentUser) return;
  const seguros = dupGruposAtuais.filter(g => g.seguro);
  if (!seguros.length) { showToast('Nenhum grupo seguro para mesclar automaticamente.', 'warn'); return; }
  const totalRemovidos = seguros.reduce((s, g) => s + (g.membros.length - 1), 0);
  if (!confirm(`Mesclar automaticamente ${seguros.length} grupo(s) seguro(s)?\n\nIsso vai unificar os dados mais completos e remover ${totalRemovidos} cadastro(s) repetido(s), mantendo os vínculos com OS e Agenda.`)) return;

  const btn = document.getElementById('dup-btn-mesclar-seguros');
  btn.disabled = true; btn.textContent = '⏳ Mesclando...';

  const todasOps = [];
  const todosRemoverIds = new Set();
  const atualizadosMap = new Map();
  const redirectMap = new Map();

  seguros.forEach(g => {
    const idxReal = dupGruposAtuais.indexOf(g);
    const nomeEditado = document.getElementById(`dup-nome-${idxReal}`)?.value || '';
    const cliFinal = calcularPreviewMesclagem(g, nomeEditado);
    atualizadosMap.set(cliFinal.id, cliFinal);
    todasOps.push({ type: 'set', ref: userRef().collection('clientes').doc(cliFinal.id), data: cliFinal });
    g.membros.forEach(m => {
      if (m.id !== cliFinal.id) {
        todosRemoverIds.add(m.id);
        redirectMap.set(m.id, cliFinal.id);
        todasOps.push({ type: 'delete', ref: userRef().collection('clientes').doc(m.id) });
      }
    });
  });

  ordens.forEach(o => {
    if (redirectMap.has(o.clienteId)) {
      o.clienteId = redirectMap.get(o.clienteId);
      todasOps.push({ type: 'set', ref: userRef().collection('ordens').doc(o.id), data: o });
    }
  });
  agenda.forEach(a => {
    if (redirectMap.has(a.clienteId)) {
      a.clienteId = redirectMap.get(a.clienteId);
      todasOps.push({ type: 'set', ref: userRef().collection('agenda').doc(a.id), data: a });
    }
  });
  espera.forEach(x => {
    if (redirectMap.has(x.clienteId)) {
      x.clienteId = redirectMap.get(x.clienteId);
      todasOps.push({ type: 'set', ref: userRef().collection('espera').doc(x.id), data: x });
    }
  });

  clientes = clientes
    .filter(c => !todosRemoverIds.has(c.id))
    .map(c => atualizadosMap.get(c.id) || c);

  try {
    await executarOperacoesEmLotes(todasOps);
    showToast(`⚡ Pronto! ${seguros.length} grupo(s) mesclado(s) e ${totalRemovidos} duplicado(s) removido(s)!`);
  } catch {
    showToast('Erro ao mesclar lotes no banco.', 'error');
  } finally {
    btn.disabled = false;
  }
  renderClientes();
  renderOsList();
  renderModalDuplicados();
}

// ================= ORGANIZAR CADASTROS COM IA =================
function textoTemMojibake(s) {
  return /Ã[¡-¿\u0080-\u00bf]|ã[ºª]|Â|\uFFFD/.test(String(s || ''));
}
function telefoneTemSujeira(t) {
  const s = String(t || '').trim();
  if (!s) return false;
  return /^\/\/|^-|^0\d{2}|^\+?55/.test(s);
}
function clienteTemAcentoQuebradoOuTelSujo(c) {
  return textoTemMojibake(c.nome) || textoTemMojibake(c.endereco) || textoTemMojibake(c.cidade) || telefoneTemSujeira(c.telefone);
}
function clientePrecisaOrganizar(c) {
  if (clienteTemAcentoQuebradoOuTelSujo(c)) return true;
  const nome = String(c.nome || '').trim();
  const cid = String(c.cidade || '').trim();
  const est = String(c.estado || '').trim();
  if (!nome && !cid) return false;
  if (/[\/\|\n]/.test(nome)) return true;
  if (/\b(rua|r\.|av\.?|avenida|rod\.?|rodovia|travessa|estrada|alameda|sala\s*\d|loja\s*\d)\b/i.test(nome)) return true;
  if (/\b(rs|sc|pr|sp)\s*$/i.test(nome)) return true;
  if (!cid && (nome.includes(' - ') || /(canoas|gravatai|cachoeirinha|poa|porto alegre|floripa|florianopolis|caxias|torres|alvorada|viamao|esteio|sapucaia|montenegro|carazinho|marau|passo fundo|farroupilha|gramado|bento|imbituba|lajeado|pelotas|icara|criciuma|tubarao|palhoca|santa maria|capao|xangrila|eldorado|sapiranga|campo bom|novo hamburgo|sao leopoldo|vacaria|itajai|bombinhas|brusque|\bbg\b)/i.test(normText(nome)))) return true;
  if (cid && !est) return true;
  if (cid && /^(floripa|poa|bg|capao)$/i.test(normText(cid))) return true;
  return false;
}
function obterCandidatosOrganizarIa(filtro) {
  return clientes.filter(c => {
    if (filtro === 'todos') return true;
    if (orgJaAnalisadosSet.has(c.id)) return false;
    if (filtro === 'sem_cidade') return !String(c.cidade || '').trim() || !String(c.estado || '').trim();
    if (filtro === 'acentos') return clienteTemAcentoQuebradoOuTelSujo(c);
    return clientePrecisaOrganizar(c);
  });
}
function atualizarContagemOrganizarIa() {
  const filtro = document.getElementById('org-filtro-tipo')?.value || 'suspeitos';
  const cands = obterCandidatosOrganizarIa(filtro);
  const el = document.getElementById('org-contagem-txt');
  if (!el) return;
  el.textContent = cands.length
    ? `📋 ${cands.length} cliente(s) encontrado(s) para análise neste filtro.`
    : `✅ Nenhum cliente pendente neste filtro!`;
}
function limparTelefoneOrganizado(telIa, telOrig) {
  const bruto = String(telIa || telOrig || '').trim();
  if (!bruto) return '';
  if (onlyDigits(bruto).length < 8) return bruto;
  const limpo = extrairTelefoneLimpo(bruto);
  if (limpo.length === 10 || limpo.length === 11) return formatarTelefoneBr(limpo);
  return bruto.replace(/^\/\/+/, '').replace(/^-+/, '').trim();
}
function abrirModalOrganizarIa() {
  orgIaAlteracoes = []; orgIaParar = false; orgIaRodando = false;
  document.getElementById('org-etapa-config').style.display = 'flex';
  document.getElementById('org-etapa-revisao').style.display = 'none';
  document.getElementById('org-progress-wrap').style.display = 'none';
  document.getElementById('org-btn-iniciar').disabled = false;
  atualizarContagemOrganizarIa();
  document.getElementById('organizar-ia-modal').classList.add('open');
}
function fecharModalOrganizarIa() {
  if (orgIaRodando) orgIaParar = true;
  document.getElementById('organizar-ia-modal').classList.remove('open');
}
function voltarConfigOrganizarIa() {
  document.getElementById('org-etapa-revisao').style.display = 'none';
  document.getElementById('org-etapa-config').style.display = 'flex';
  document.getElementById('org-progress-wrap').style.display = 'none';
  atualizarContagemOrganizarIa();
}
function pararOrganizarIa() {
  orgIaParar = true;
  const btn = document.getElementById('org-btn-parar');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Finalizando lote atual...'; }
}
async function iniciarOrganizarIa() {
  if (orgIaRodando) return;
  const key = (empresa.geminiKey || '').trim();
  if (!key) { showToast('Configure sua chave Gemini na aba Config para usar a IA.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Sem internet para organizar com a IA.', 'error'); return; }

  const filtro = document.getElementById('org-filtro-tipo').value;
  const qtdMax = parseInt(document.getElementById('org-lote-qtd').value, 10) || 0;
  const todosCands = obterCandidatosOrganizarIa(filtro);
  const selecionados = qtdMax > 0 ? todosCands.slice(0, qtdMax) : todosCands;
  if (!selecionados.length) { showToast('Nenhum cliente encontrado neste filtro.', 'warn'); return; }

  orgIaRodando = true; orgIaParar = false; orgIaAlteracoes = [];
  const btnIni = document.getElementById('org-btn-iniciar'), btnParar = document.getElementById('org-btn-parar');
  const progWrap = document.getElementById('org-progress-wrap'), progTxt = document.getElementById('org-progress-txt');
  const progPct = document.getElementById('org-progress-pct'), progBar = document.getElementById('org-progress-bar');

  btnIni.disabled = true; btnParar.disabled = false; btnParar.textContent = '⏹ Parar e Ver Conferência';
  progWrap.style.display = 'block';

  const TAM_LOTE = 20;
  const totalLotes = Math.ceil(selecionados.length / TAM_LOTE);
  let errosLotes = 0;

  for (let i = 0; i < selecionados.length; i += TAM_LOTE) {
    if (orgIaParar) break;
    const loteNum = Math.floor(i / TAM_LOTE) + 1;
    const fatia = selecionados.slice(i, i + TAM_LOTE);
    const pct = Math.round((loteNum - 1) / totalLotes * 100);
    progTxt.textContent = `Analisando lote ${loteNum} de ${totalLotes} (${fatia.length} clientes)...`;
    progPct.textContent = `${pct}%`; progBar.style.width = `${pct}%`;

    const dadosEnvio = fatia.map(c => ({
      id: c.id,
      nome: c.nome || '',
      telefone: c.telefone || '',
      endereco: c.endereco || '',
      cidade: c.cidade || '',
      estado: c.estado || ''
    }));

    const promptOrg = `Você é um organizador especialista em cadastros brasileiros de barbearias, salões e pet shops (maioria no RS e SC).
Recebi um array JSON de clientes com nomes vindos da agenda do celular (cheios de cidade, estado, endereço grudado, erros de digitação, acentos quebrados UTF-8 e telefones com //, - ou 0 no DDD).
Para CADA cliente, devolva os campos limpos e separados seguindo RIGOROSAMENTE:
1. "nome": mantenha o nome da pessoa e/ou nome da barbearia/salão/pet shop (ex: "Valdo Rodrigues / Barbearia Via H3 - Porto Alegre Rs ( Zona Norte)" -> "Valdo Rodrigues (Barbearia Via H3)"). REMOVA rua, número, bairro, cidade, RS/SC e barras sobrando. Corrija acentos quebrados (ex: "JoÃ£o" -> "João", "ClÃ©ber" -> "Cléber", "PATRÃCIA" -> "Patrícia", "JÃºnior" -> "Júnior"). Não apague informações úteis de empresa/apelido.
2. "endereco": extraia rua, número, sala, bairro, shopping ou centro comercial que estava grudado no nome ou já no campo endereco. Corrija acentos/typos óbvios.
3. "cidade": nome completo em Title Case quando estiver claro no nome/endereço/cidade (ex: "PASSO FUNDO" -> "Passo Fundo", "Cavhoeirinha" -> "Cachoeirinha", "Floripa" -> "Florianópolis", "POA" -> "Porto Alegre", "BG" -> "Bento Gonçalves", "Criciãºma" -> "Criciúma", "IÃARA" -> "Içara", "NOVA PETRÃ“POLIS" -> "Nova Petrópolis", "ViamÃ£o" -> "Viamão", "Sao Sepe" -> "São Sepé"). NÃO chute abreviações cortadas/ambíguas como "SÃO", "CA", "GRA", "IMB" (nesse caso mantenha vazio ou o que já estava).
4. "estado": UF com 2 letras maiúsculas ("RS", "SC", etc.) quando estiver escrita no registro OU quando a cidade for inequivocamente conhecida no Brasil (ex: Porto Alegre/Cachoeirinha/Caxias do Sul/Passo Fundo/Gravataí/Canoas/Torres/Santa Maria -> "RS"; Florianópolis/Criciúma/Içara/Imbituba/Palhoça/Itajaí/Bombinhas/Brusque -> "SC"). Se não tiver certeza, deixe "".
5. "telefone": limpe prefixos como "//55", "+55", "-", e "0" antes do DDD. NÃO invente DDD faltante nem altere dígitos.
6. NUNCA invente endereço, cidade ou telefone que não exista no registro original.
7. Retorne ESTRITAMENTE um array JSON puro (sem markdown):
[{"id":"","nome":"","telefone":"","endereco":"","cidade":"","estado":""}]

CLIENTES:
${JSON.stringify(dadosEnvio)}`;

    try {
      const resp = await chamarApiGemini(key, promptOrg, false, false);
      const matchJson = resp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim().match(/\[[\s\S]*\]/);
      if (matchJson) {
        const arr = JSON.parse(matchJson[0]);
        if (Array.isArray(arr)) {
          arr.forEach(item => {
            const orig = fatia.find(x => x.id === item.id);
            if (!orig) return;
            const novoNome = String(item.nome ?? orig.nome ?? '').trim();
            const novoTel = limparTelefoneOrganizado(item.telefone, orig.telefone);
            const novoEnd = String(item.endereco ?? orig.endereco ?? '').trim();
            const novaCid = item.cidade ? titleCaseBr(String(item.cidade).trim()) : String(orig.cidade || '').trim();
            const novaUf = item.estado ? String(item.estado).trim().toUpperCase().slice(0, 2) : String(orig.estado || '').trim().toUpperCase();

            const mudancas = [];
            const check = (campo, label, de, para) => {
              const sDe = String(de || '').trim(), sPara = String(para || '').trim();
              if (sPara !== sDe) mudancas.push({ campo, label, de: sDe, para: sPara });
            };
            check('nome', 'Nome', orig.nome, novoNome);
            check('telefone', 'Telefone', orig.telefone, novoTel);
            check('endereco', 'Endereço', orig.endereco, novoEnd);
            check('cidade', 'Cidade', orig.cidade, novaCid);
            check('estado', 'UF', orig.estado, novaUf);

            if (mudancas.length) {
              orgIaAlteracoes.push({
                cliente: orig,
                novo: { nome: novoNome, telefone: novoTel, endereco: novoEnd, cidade: novaCid, estado: novaUf },
                mudancas
              });
            } else {
              orgJaAnalisadosSet.add(orig.id);
            }
          });
        }
      }
    } catch (err) {
      errosLotes++;
      console.warn('Erro no lote organizar IA:', err);
    }

    const pctFim = Math.round((loteNum / totalLotes) * 100);
    progPct.textContent = `${pctFim}%`; progBar.style.width = `${pctFim}%`;
  }

  orgIaRodando = false; btnIni.disabled = false;
  if (errosLotes > 0) showToast(`Aviso: ${errosLotes} lote(s) falharam (limite da API ou internet).`, 'warn');

  renderRevisaoOrganizarIa();
  document.getElementById('org-etapa-config').style.display = 'none';
  document.getElementById('org-etapa-revisao').style.display = 'flex';
}
function renderRevisaoOrganizarIa() {
  const tbody = document.getElementById('org-revisao-tbody');
  document.getElementById('org-revisao-resumo').textContent = `${orgIaAlteracoes.length} cliente(s) com sugestões de melhoria`;
  const btnAplicar = document.getElementById('org-btn-aplicar');
  btnAplicar.disabled = orgIaAlteracoes.length === 0;

  if (!orgIaAlteracoes.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="empty-state">Nenhuma alteração necessária encontrada neste lote!</td></tr>`;
    return;
  }

  tbody.innerHTML = orgIaAlteracoes.map((item, idx) => {
    const c = item.cliente;
    const diffs = item.mudancas.map(m =>
      `<div class="bulk-diff-item"><strong>${m.label}:</strong> ${m.de ? `<em>${escapeHtml(m.de)}</em>` : '<em>(vazio)</em>'} ➔ <span class="novo">${m.para ? escapeHtml(m.para) : '(vazio)'}</span></div>`
    ).join('');
    const subDoc = [c.cpfCnpj, c.instagram].filter(Boolean).join(' • ');
    return `<tr id="org-row-${idx}">
      <td style="text-align:center;"><input type="checkbox" class="org-item-check" data-idx="${idx}" checked /></td>
      <td><strong>${escapeHtml(c.nome || '(Sem nome)')}</strong>${subDoc ? `<div style="font-size:11px; color:var(--muted);">${escapeHtml(subDoc)}</div>` : ''}</td>
      <td>${diffs}</td>
      <td style="text-align:right; white-space:nowrap;">
        <button type="button" class="btn btn-success btn-sm" id="org-btn-item-${idx}" onclick="aplicarItemOrganizarIa(${idx}, this)">✓ Aplicar</button>
      </td>
    </tr>`;
  }).join('');
}

async function aplicarItemOrganizarIa(idx, btnEl) {
  if (!currentUser) return;
  const item = orgIaAlteracoes[idx];
  if (!item || item.aplicado) return;

  const origTxt = btnEl ? btnEl.textContent : '';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳'; }

  const c = item.cliente;
  const atualizado = {
    ...c,
    nome: item.novo.nome,
    telefone: item.novo.telefone,
    endereco: item.novo.endereco,
    cidade: item.novo.cidade,
    estado: item.novo.estado
  };
  if (atualizado.endereco !== c.endereco || normText(atualizado.cidade) !== normText(c.cidade)) {
    delete atualizado.lat; delete atualizado.lng;
  }

  try {
    await userRef().collection('clientes').doc(c.id).set(atualizado);
    const pos = clientes.findIndex(x => x.id === c.id);
    if (pos !== -1) clientes[pos] = atualizado;

    item.aplicado = true;
    showToast(`✅ "${atualizado.nome}" atualizado!`);

    // Atualiza o visual da linha:
    const row = document.getElementById(`org-row-${idx}`);
    if (row) {
      row.style.background = 'var(--rec-bg)';
      row.style.opacity = '0.75';
    }
    const chk = row ? row.querySelector('.org-item-check') : null;
    if (chk) { chk.checked = false; chk.disabled = true; }
    if (btnEl) {
      btnEl.className = 'btn btn-outline btn-sm';
      btnEl.textContent = '✅ Salvo';
      btnEl.disabled = true;
    }

    renderClientes();
    verificarClienteExistenteOs();
  } catch {
    showToast('Erro ao salvar alteração.', 'error');
    if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }
  }
}

function toggleTodosOrganizarIa() {
  const checks = document.querySelectorAll('.org-item-check');
  if (!checks.length) return;
  const todos = Array.from(checks).every(ch => ch.checked);
  checks.forEach(ch => { ch.checked = !todos; });
}
async function aplicarAlteracoesOrganizarIa() {
  if (!currentUser) return;
  const checks = Array.from(document.querySelectorAll('.org-item-check:checked'));
  if (!checks.length) { showToast('Selecione pelo menos um cliente para aplicar.', 'warn'); return; }

  const btn = document.getElementById('org-btn-aplicar');
  btn.disabled = true; btn.textContent = '💾 Salvando...';

  const atualizados = [];
  checks.forEach(ch => {
    const item = orgIaAlteracoes[parseInt(ch.dataset.idx, 10)];
    if (!item) return;
    const c = item.cliente;
    const atualizado = {
      ...c,
      nome: item.novo.nome,
      telefone: item.novo.telefone,
      endereco: item.novo.endereco,
      cidade: item.novo.cidade,
      estado: item.novo.estado
    };
    if (atualizado.endereco !== c.endereco || normText(atualizado.cidade) !== normText(c.cidade)) {
      delete atualizado.lat; delete atualizado.lng;
    }
    atualizados.push(atualizado);
    const idx = clientes.findIndex(x => x.id === c.id);
    if (idx !== -1) clientes[idx] = atualizado;
  });

  try {
    await salvarEmLotesFirestore('clientes', atualizados);
    showToast(`✅ ${atualizados.length} cadastro(s) organizado(s) com sucesso!`);
    fecharModalOrganizarIa();
    renderClientes();
    verificarClienteExistenteOs();
  } catch {
    showToast('Erro ao salvar alterações no banco.', 'error');
  } finally {
    btn.disabled = false; btn.textContent = '💾 Aplicar Selecionados';
  }
}

// ================= EXCEL =================
function checkXlsxLoaded() { if (typeof XLSX === 'undefined') { showToast('Biblioteca Excel indisponível offline.', 'error'); return false; } return true; }
function exportarClientesExcel() {
  if (!checkXlsxLoaded() || !clientes.length) return;
  const ws = XLSX.utils.json_to_sheet(clientes.map(c => ({
    'Nome': c.nome || '',
    'CPF': getClienteCpf(c),
    'CNPJ': getClienteCnpj(c),
    'Telefone': c.telefone || '',
    'Instagram Trabalho': c.instagram || '',
    'Instagram Pessoal': c.instagramPessoal || '',
    'Endereço': c.endereco || '',
    'Cidade': c.cidade || '',
    'Estado': c.estado || ''
  })));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Clientes'); XLSX.writeFile(wb, `clientes_${todayIso()}.xlsx`); showToast('Excel exportado!');
}
function baixarModeloExcel() {
  if (!checkXlsxLoaded()) return;
  const ws = XLSX.utils.json_to_sheet([{ 'Nome':'João da Silva', 'CPF':'123.456.789-00', 'CNPJ':'12.345.678/0001-00', 'Telefone':'(11) 99999-9999', 'Instagram Trabalho':'@joaobarbearia', 'Instagram Pessoal':'@joao', 'Endereço':'Rua Exemplo, 100', 'Cidade':'São Paulo', 'Estado':'SP' }]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Clientes'); XLSX.writeFile(wb, 'modelo_importacao_clientes.xlsx');
}
function normalizarChave(k) { return String(k||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,''); }
async function salvarEmLotesFirestore(colecao, lista) {
  const colRef = userRef().collection(colecao);
  for (let i = 0; i < lista.length; i += 400) {
    const batch = db.batch(); lista.slice(i, i + 400).forEach(item => batch.set(colRef.doc(item.id), item));
    if (navigator.onLine) await batch.commit(); else batch.commit().catch(() => {});
  }
}
function importarClientesExcel(event) {
  const file = event.target.files[0]; if (!file || !currentUser || !checkXlsxLoaded()) { event.target.value = ''; return; }
  const isCsv = file.name.toLowerCase().endsWith('.csv'), reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const wb = isCsv ? XLSX.read(String(e.target.result||'').replace(/^\uFEFF/,''), { type:'string' }) : XLSX.read(new Uint8Array(e.target.result), { type:'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval:'' }), novos = [], baseTime = Date.now();
      rows.forEach((row, idx) => {
        const m = {}; Object.keys(row).forEach(k => m[normalizarChave(k)] = String(row[k]??'').trim());
        let cpf = m.cpf || '';
        let cnpj = m.cnpj || '';
        const leg = m.cpfcnpj || m.documento || '';
        if (!cpf && !cnpj && leg) {
          if (onlyDigits(leg).length === 14) cnpj = leg; else cpf = leg;
        }
        const cli = {
          id: uid() + idx,
          nome: m.nome || m.cliente || m.nomecompleto || m.razaosocial || '',
          cpf,
          cnpj,
          cpfCnpj: cnpj || cpf,
          telefone: m.telefone || m.tel || m.celular || m.whatsapp || m.fone || '',
          instagram: m.instagramtrabalho || m.instagram || m.insta || m.ig || '',
          instagramPessoal: m.instagrampessoal || '',
          endereco: m.endereco || m.rua || m.logradouro || '',
          cidade: titleCaseBr(m.cidade || m.municipio || ''),
          estado: (m.estado || m.uf || '').toUpperCase(),
          criadoEm: baseTime + idx
        };
        if (['nome','cpf','cnpj','telefone','instagram','instagramPessoal','endereco','cidade','estado'].some(k => cli[k] !== '')) novos.push(cli);
      });
      if (!novos.length) showToast('Nenhum dado válido.', 'error');
      else { await salvarEmLotesFirestore('clientes', novos); showToast(`${novos.length} cliente(s) importado(s)!`); }
    } catch { showToast('Erro ao importar.', 'error'); }
    event.target.value = '';
  };
  if (isCsv) reader.readAsText(file, 'UTF-8'); else reader.readAsArrayBuffer(file);
}

// ================= ORDENS DE SERVIÇO =================
function proximoNumeroOs() {
  if (!ordens.length) return 'OS-0001';
  let max = 0; ordens.forEach(o => { const m = String(o.numero||'').match(/\d+/); if (m) { const n = parseInt(m[0],10); if (n > max) max = n; } });
  return `OS-${String(max + 1).padStart(4, '0')}`;
}
function addOsItem(produto = OPCOES_SERVICO[0], qtd = 1, valorUnit = '') { osItens.push({ id:uid(), produto:produto||OPCOES_SERVICO[0], qtd, valorUnit }); renderOsItens(); }
function removeOsItem(id) { if (osItens.length === 1) osItens[0] = { id:uid(), produto:OPCOES_SERVICO[0], qtd:1, valorUnit:'' }; else osItens = osItens.filter(i => i.id !== id); renderOsItens(); }
function setPrecoAfiacao(id, preco) { const it = osItens.find(i => i.id === id); if (!it) return; it.valorUnit = Number(preco).toFixed(2).replace('.', ','); renderOsItens(); }
function atualizarHighlightChipsItem(id) {
  const it = osItens.find(i => i.id === id); if (!it) return;
  const valNum = parseMoney(it.valorUnit);
  document.querySelectorAll(`#chips-${id} .price-chip`).forEach(btn => btn.classList.toggle('active', Number(btn.dataset.preco) === valNum));
}
function updateOsItem(id, f, v) {
  const it = osItens.find(i => i.id === id); if (!it) return;
  if (f === 'qtd') it.qtd = Math.max(0, parseFloat(v) || 0); else it[f] = v;
  if (f === 'produto') { renderOsItens(); return; }
  const el = document.getElementById(`sub-${id}`);
  if (el) el.textContent = formatMoney((Number(it.qtd)||0) * parseMoney(it.valorUnit));
  if (f === 'valorUnit') atualizarHighlightChipsItem(id);
  recalcOsTotals();
}
function renderOsItens() {
  document.getElementById('os-itens-tbody').innerHTML = osItens.map(it => {
    const sub = (Number(it.qtd)||0) * parseMoney(it.valorUnit), ops = [...OPCOES_SERVICO];
    if (it.produto && !ops.includes(it.produto)) ops.push(it.produto);
    const valNum = parseMoney(it.valorUnit);
    const chipsHtml = it.produto === 'Afiação de Tesouras'
      ? `<div class="price-chips" id="chips-${it.id}">${PRECOS_AFIACAO.map(p => `<button type="button" class="price-chip ${valNum === p ? 'active' : ''}" data-preco="${p}" onclick="setPrecoAfiacao('${it.id}',${p})">R$ ${p}</button>`).join('')}</div>` : '';
    return `<tr>
      <td class="item-col-servico"><span class="mobile-field-label">Serviço / Venda</span><select onchange="updateOsItem('${it.id}','produto',this.value)">${ops.map(op => `<option value="${escapeHtml(op)}" ${it.produto===op?'selected':''}>${escapeHtml(op)}</option>`).join('')}</select></td>
      <td class="item-col-qtd"><span class="mobile-field-label">Quantidade</span><input type="number" min="0" step="any" inputmode="decimal" value="${it.qtd}" oninput="updateOsItem('${it.id}','qtd',this.value)" /></td>
      <td class="item-col-valor"><span class="mobile-field-label">Valor Unit. (R$)</span><input type="text" inputmode="decimal" placeholder="0,00" value="${escapeHtml(it.valorUnit)}" oninput="updateOsItem('${it.id}','valorUnit',this.value)" />${chipsHtml}</td>
      <td class="item-col-sub"><span class="mobile-field-label">Subtotal:</span><strong id="sub-${it.id}" style="white-space:nowrap;">${formatMoney(sub)}</strong></td>
      <td class="item-col-acao" style="text-align:center;"><button type="button" class="btn btn-danger btn-sm" onclick="removeOsItem('${it.id}')">✕ <span class="mobile-only-txt">Remover</span></button></td>
    </tr>`;
  }).join('');
  recalcOsTotals();
}
function calcTotalsFromCurrentOs() {
  const subtotal = osItens.reduce((acc, it) => acc + (Number(it.qtd)||0) * parseMoney(it.valorUnit), 0);
  const desconto = parseMoney(document.getElementById('os-desconto').value);
  return { subtotal, desconto, total: Math.max(0, subtotal - desconto) };
}
function recalcOsTotals() { const { subtotal, total } = calcTotalsFromCurrentOs(); document.getElementById('os-subtotal-txt').textContent = formatMoney(subtotal); document.getElementById('os-total-txt').textContent = formatMoney(total); }
function coletarDadosOs() {
  const editId = document.getElementById('os-edit-id').value, ex = editId ? ordens.find(o => o.id === editId) : null, { subtotal, desconto, total } = calcTotalsFromCurrentOs();
  let numero = document.getElementById('os-numero').value.trim() || proximoNumeroOs();
  if (!editId && numero === osNumeroSugerido && ordens.some(o => o.numero === numero)) numero = proximoNumeroOs();
  const cpf = document.getElementById('os-cli-cpf').value.trim();
  const cnpj = document.getElementById('os-cli-cnpj').value.trim();
  return {
    id: editId || uid(),
    numero,
    data: document.getElementById('os-data').value || todayIso(),
    status: document.getElementById('os-status').value,
    clienteId: document.getElementById('os-cliente-id').value,
    cliente: {
      nome: document.getElementById('os-cli-nome').value.trim(),
      cpf,
      cnpj,
      cpfCnpj: cnpj || cpf,
      telefone: document.getElementById('os-cli-telefone').value.trim(),
      instagram: document.getElementById('os-cli-instagram').value.trim(),
      instagramPessoal: document.getElementById('os-cli-instagram-pessoal').value.trim(),
      endereco: document.getElementById('os-cli-endereco').value.trim(),
      cidade: titleCaseBr(document.getElementById('os-cli-cidade').value.trim()),
      estado: document.getElementById('os-cli-estado').value.trim().toUpperCase()
    },
    itens: osItens.map(i => ({ produto: i.produto || OPCOES_SERVICO[0], qtd: Number(i.qtd) || 1, valorUnit: parseMoney(i.valorUnit) })),
    subtotal,
    desconto,
    total,
    observacoes: document.getElementById('os-obs').value.trim(),
    criadoEm: ex?.criadoEm || Date.now()
  };
}
function salvarOsInternal() {
  if (!currentUser) return null;
  if (document.getElementById('os-salvar-novo-cli')?.checked && !document.getElementById('os-cliente-id').value) salvarClienteDaOs(true);
  else if (document.getElementById('os-atualizar-cli-check')?.checked && document.getElementById('os-cliente-id').value) atualizarClienteDaOs(true);
  const editId = document.getElementById('os-edit-id').value, osData = coletarDadosOs();
  userRef().collection('ordens').doc(osData.id).set(osData).catch(() => showToast('Erro ao sincronizar OS.', 'error'));
  showToast(navigator.onLine ? (editId ? `Ordem ${osData.numero} atualizada!` : `Ordem ${osData.numero} salva!`) : `Ordem ${osData.numero} salva no aparelho!`, navigator.onLine ? 'success' : 'warn');
  resetOsForm(); return osData;
}
function handleSaveOs(e) { e.preventDefault(); salvarOsInternal(); }
function resetOsForm() {
  document.getElementById('os-form').reset();
  ['os-edit-id','os-cliente-id','os-cli-busca','os-cli-cpf','os-cli-cnpj','os-cli-instagram','os-cli-instagram-pessoal','os-cli-cidade','os-cli-estado'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  osClienteTravadoId = '';
  osPermitirMesmoTelefone = false;
  cnpjConsultadoOs = '';
  document.getElementById('os-cli-resultados').classList.remove('open');
  osNumeroSugerido = proximoNumeroOs();
  document.getElementById('os-numero').value = osNumeroSugerido;
  document.getElementById('os-data').value = todayIso();
  document.getElementById('os-status').value = 'Concluída - NF não emitida';
  document.getElementById('os-desconto').value = '0,00';
  document.getElementById('os-form-title').textContent = 'Emitir Nova Ordem de Serviço';
  osItens = [];
  addOsItem();
  verificarClienteExistenteOs();
}
function editOs(id) {
  const o = ordens.find(i => i.id === id); if (!o) return;
  document.getElementById('os-edit-id').value = o.id;
  document.getElementById('os-numero').value = o.numero || '';
  document.getElementById('os-data').value = o.data || todayIso();
  document.getElementById('os-status').value = OPCOES_STATUS.includes(o.status) ? o.status : 'Concluída - NF não emitida';
  document.getElementById('os-cliente-id').value = o.clienteId || '';
  document.getElementById('os-cli-busca').value = '';
  const cliCad = o.clienteId ? clientes.find(c => c.id === o.clienteId) : null;
  osClienteTravadoId = cliCad ? cliCad.id : '';
  osPermitirMesmoTelefone = false;
  document.getElementById('os-cli-nome').value = o.cliente?.nome || '';
  document.getElementById('os-cli-cpf').value = getClienteCpf(o.cliente);
  document.getElementById('os-cli-cnpj').value = getClienteCnpj(o.cliente);
  document.getElementById('os-cli-telefone').value = o.cliente?.telefone || '';
  document.getElementById('os-cli-instagram').value = o.cliente?.instagram || cliCad?.instagram || '';
  document.getElementById('os-cli-instagram-pessoal').value = o.cliente?.instagramPessoal || cliCad?.instagramPessoal || '';
  document.getElementById('os-cli-endereco').value = o.cliente?.endereco || '';
  document.getElementById('os-cli-cidade').value = o.cliente?.cidade || '';
  document.getElementById('os-cli-estado').value = o.cliente?.estado || '';
  cnpjConsultadoOs = onlyDigits(getClienteCnpj(o.cliente));
  document.getElementById('os-desconto').value = (o.desconto || 0).toFixed(2).replace('.', ',');
  document.getElementById('os-obs').value = o.observacoes || '';
  osItens = (o.itens && o.itens.length) ? o.itens.map(i => ({ id: uid(), produto: i.produto || OPCOES_SERVICO[0], qtd: i.qtd, valorUnit: Number(i.valorUnit || 0).toFixed(2).replace('.', ',') })) : [{ id: uid(), produto: OPCOES_SERVICO[0], qtd: 1, valorUnit: '' }];
  document.getElementById('os-form-title').textContent = `Editando ${o.numero}`;
  renderOsItens();
  verificarClienteExistenteOs();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function deleteOs(id) {
  if (!confirm('Deseja excluir esta Ordem de Serviço?')) return;
  userRef().collection('ordens').doc(id).delete().catch(() => showToast('Erro ao excluir.', 'error'));
  showToast(navigator.onLine ? 'Ordem excluída.' : 'Excluída no aparelho.', navigator.onLine ? 'success' : 'warn');
}
function badgeStatus(s) {
  const map = { 'Concluída':'badge-concluida', 'Concluída - NF não emitida':'badge-sem-nf', 'Concluída - Erro CPF/CNPJ':'badge-cancelado', 'Atendido':'badge-concluida', 'Agendado':'badge-agendado', 'Cancelado':'badge-cancelado' };
  return `<span class="badge ${map[s] || 'badge-sem-nf'}">${escapeHtml(s)}</span>`;
}
let osSelIds = new Set(), osLastCheckedId = '';

function onOsSearchInput() { osRenderLimit = PAGE_SIZE; renderOsList(); }
function mostrarMaisOs() { osRenderLimit += PAGE_SIZE; renderOsList(); }

function sincronizarCheckAllOs() {
  const allCb = document.getElementById('os-check-all');
  if (!allCb) return;
  const checks = Array.from(document.querySelectorAll('#os-list-tbody .os-row-check'));
  allCb.checked = checks.length > 0 && checks.every(ch => ch.checked);
}

function renderBarraBulkOs() {
  const bar = document.getElementById('os-bulk-bar');
  if (!bar) return;
  const qtd = Array.from(osSelIds).filter(id => ordens.some(o => o.id === id)).length;
  if (!qtd) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  const statusAtual = document.getElementById('os-bulk-status')?.value || 'Concluída';
  bar.style.display = 'flex';
  bar.innerHTML = `
    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
      <strong>☑️ ${qtd} OS selecionada(s)</strong>
      <span style="font-size:11px; color:var(--muted);">(Dica: use Shift+Clique para marcar várias seguidas)</span>
    </div>
    <div class="btn-group">
      <select id="os-bulk-status" style="width:auto; min-width:215px; padding:4px 6px;">
        <option value="Concluída" ${statusAtual === 'Concluída' ? 'selected' : ''}>Concluída</option>
        <option value="Concluída - NF não emitida" ${statusAtual === 'Concluída - NF não emitida' ? 'selected' : ''}>Concluída - NF não emitida</option>
        <option value="Concluída - Erro CPF/CNPJ" ${statusAtual === 'Concluída - Erro CPF/CNPJ' ? 'selected' : ''}>Concluída - Erro CPF/CNPJ</option>
      </select>
      <button type="button" id="os-bulk-btn-aplicar" class="btn btn-success btn-sm" onclick="aplicarStatusEmLoteOs()">✓ Aplicar Status</button>
      <button type="button" class="btn btn-outline btn-sm" onclick="limparSelecaoOs()">✕ Limpar</button>
    </div>
  `;
}

function onOsCheckboxClick(e, osId) {
  const checked = e.currentTarget.checked;
  const checks = Array.from(document.querySelectorAll('#os-list-tbody .os-row-check'));

  if (e.shiftKey && osLastCheckedId && osLastCheckedId !== osId) {
    const idxA = checks.findIndex(ch => ch.dataset.osId === osLastCheckedId);
    const idxB = checks.findIndex(ch => ch.dataset.osId === osId);
    if (idxA !== -1 && idxB !== -1) {
      const ini = Math.min(idxA, idxB), fim = Math.max(idxA, idxB);
      for (let i = ini; i <= fim; i++) {
        checks[i].checked = checked;
        const idAlvo = checks[i].dataset.osId;
        if (checked) osSelIds.add(idAlvo);
        else osSelIds.delete(idAlvo);
        checks[i].closest('tr')?.classList.toggle('os-row-selected', checked);
      }
    }
  } else {
    if (checked) osSelIds.add(osId);
    else osSelIds.delete(osId);
    e.currentTarget.closest('tr')?.classList.toggle('os-row-selected', checked);
  }

  osLastCheckedId = osId;
  sincronizarCheckAllOs();
  renderBarraBulkOs();
}

function toggleTodasOsVisiveis(checked) {
  const checks = Array.from(document.querySelectorAll('#os-list-tbody .os-row-check'));
  checks.forEach(ch => {
    ch.checked = !!checked;
    const id = ch.dataset.osId;
    if (checked) osSelIds.add(id);
    else osSelIds.delete(id);
    ch.closest('tr')?.classList.toggle('os-row-selected', !!checked);
  });
  osLastCheckedId = '';
  renderBarraBulkOs();
}

function limparSelecaoOs() {
  osSelIds.clear();
  osLastCheckedId = '';
  document.querySelectorAll('#os-list-tbody .os-row-check').forEach(ch => {
    ch.checked = false;
    ch.closest('tr')?.classList.remove('os-row-selected');
  });
  sincronizarCheckAllOs();
  renderBarraBulkOs();
}

async function aplicarStatusEmLoteOs() {
  if (!currentUser) return;
  const ids = Array.from(osSelIds).filter(id => ordens.some(o => o.id === id));
  if (!ids.length) { showToast('Nenhuma OS selecionada.', 'warn'); return; }
  const novoStatus = document.getElementById('os-bulk-status')?.value;
  if (!novoStatus) return;

  if (!confirm(`Aplicar o status "${novoStatus}" em ${ids.length} ordem(ns) de serviço selecionada(s)?`)) return;

  const btn = document.getElementById('os-bulk-btn-aplicar');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Aplicando...'; }

  const atualizadas = [];
  ids.forEach(id => {
    const pos = ordens.findIndex(o => o.id === id);
    if (pos !== -1) {
      const novoObj = { ...ordens[pos], status: novoStatus };
      ordens[pos] = novoObj;
      atualizadas.push(novoObj);
    }
  });

  try {
    await salvarEmLotesFirestore('ordens', atualizadas);
    osSelIds.clear();
    osLastCheckedId = '';
    renderOsList();
    if (document.getElementById('tab-relatorios').classList.contains('active')) renderRelatorios();
    showToast(`✅ ${atualizadas.length} OS atualizada(s) para "${novoStatus}"!`);
  } catch {
    showToast('Erro ao atualizar status em lote.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '✓ Aplicar Status'; }
  }
}

function renderOsList() {
  const tbody = document.getElementById('os-list-tbody'), moreBox = document.getElementById('os-load-more');
  const qRaw = document.getElementById('os-search').value;
  const search = normText(qRaw), searchDigits = onlyDigits(qRaw), searchTelKey = normalizarTelefoneChave(qRaw), sf = document.getElementById('os-filter-status').value;
  const filtradas = ordens.filter(o => {
    if (sf && o.status !== sf) return false;
    if (!search && !searchDigits) return true;
    const cliCad = o.clienteId ? clientes.find(c => c.id === o.clienteId) : null;
    const ig = o.cliente?.instagram || cliCad?.instagram || '';
    const igP = o.cliente?.instagramPessoal || cliCad?.instagramPessoal || '';
    const tel = o.cliente?.telefone || cliCad?.telefone || '';
    const cpfO = getClienteCpf(o.cliente), cnpjO = getClienteCnpj(o.cliente);
    const txtMatch = search && normText([o.numero, o.cliente?.nome, cpfO, cnpjO, o.cliente?.cpfCnpj, tel, ig, igP, (o.itens||[]).map(i=>i.produto).join(' ')].join(' ')).includes(search);
    const digMatch = searchDigits.length >= 3 && (onlyDigits(cpfO).includes(searchDigits) || onlyDigits(cnpjO).includes(searchDigits) || onlyDigits(tel).includes(searchDigits));
    const telMatch = searchTelKey && normalizarTelefoneChave(tel) === searchTelKey;
    return txtMatch || digMatch || telMatch;
  });
  const pendentesNf = ordens.filter(o => o.status === 'Concluída - NF não emitida').length;
  const errosDoc = ordens.filter(o => o.status === 'Concluída - Erro CPF/CNPJ').length;
  document.getElementById('os-count-label').textContent = `${ordens.length} ordem(ns) • ${pendentesNf} sem NF${errosDoc ? ` • ${errosDoc} erro CPF/CNPJ` : ''}`;
  if (!filtradas.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">Nenhuma Ordem de Serviço encontrada.</td></tr>`;
    moreBox.style.display = 'none';
    sincronizarCheckAllOs();
    renderBarraBulkOs();
    return;
  }
  tbody.innerHTML = filtradas.slice(0, osRenderLimit).map(o => {
    const isSemNf = o.status === 'Concluída - NF não emitida', isErroDoc = o.status === 'Concluída - Erro CPF/CNPJ';
    const cliCad = (o.clienteId ? clientes.find(c => c.id === o.clienteId) : null) || encontrarClienteCorrespondente(o.cliente?.nome, getClienteCpf(o.cliente), o.cliente?.telefone, getClienteCnpj(o.cliente));
    const cpfShow = getClienteCpf(o.cliente) || getClienteCpf(cliCad);
    const cnpjShow = getClienteCnpj(o.cliente) || getClienteCnpj(cliCad);
    const docsParts = [];
    if (cpfShow) docsParts.push(`<span class="os-doc-copy" onclick="copiarCpfOs('${o.id}','cpf')" title="Toque para copiar CPF">📋 CPF: ${escapeHtml(cpfShow)}</span>`);
    if (cnpjShow) docsParts.push(`<span class="os-doc-copy" onclick="copiarCpfOs('${o.id}','cnpj')" title="Toque para copiar CNPJ">📋 CNPJ: ${escapeHtml(cnpjShow)}</span>`);
    const docsHtml = docsParts.length ? `<div class="os-docs-col">${docsParts.join('')}</div>` : '';
    const igHtml = renderInstagramBadge(o.cliente?.instagram || cliCad?.instagram, o.cliente?.instagramPessoal || cliCad?.instagramPessoal);
    const nomeRaw = escapeHtml(o.cliente?.nome) || '<span style="color:#94a3b8">(Não informado)</span>';
    const nomeHtml = cliCad
      ? `<span class="cli-name-link" style="font-weight:700;" onclick="abrirFichaCliente('${cliCad.id}')" title="Abrir Ficha do Cliente">${nomeRaw}</span>`
      : nomeRaw;
    const isSel = osSelIds.has(o.id);
    return `<tr class="${isSel ? 'os-row-selected' : ''}">
      <td style="text-align:center;"><input type="checkbox" class="os-row-check" data-os-id="${escapeHtml(o.id)}" ${isSel ? 'checked' : ''} onclick="onOsCheckboxClick(event,'${o.id}')" /></td>
      <td><strong>${escapeHtml(o.numero)}</strong></td><td>${formatDateBr(o.data)}</td>
      <td><div>${nomeHtml}</div>${docsHtml}${igHtml}</td>
      <td style="max-width:260px;">${(o.itens&&o.itens.length)?o.itens.map(i=>`${i.qtd}x ${escapeHtml(i.produto)}`).join(', '):'—'}</td>
      <td>${badgeStatus(o.status)}</td><td><strong>${formatMoney(o.total)}</strong></td>
      <td style="text-align:right; white-space:nowrap;">
        <button class="btn btn-success btn-sm" onclick="abrirWhatsAppOs('${o.id}')" title="Enviar resumo no WhatsApp">💬</button>
        <button class="btn btn-outline btn-sm" onclick="editOs('${o.id}')">✏️</button>
        <button class="btn ${isSemNf ? 'btn-success' : 'btn-outline'} btn-sm" onclick="toggleStatusConcluida('${o.id}')" title="${isSemNf || isErroDoc ? 'Marcar NF como emitida (Concluída)' : 'Já concluída'}">${isSemNf || isErroDoc ? '✅ NF' : '✓'}</button>
        <button class="btn ${isErroDoc ? 'btn-danger' : 'btn-outline'} btn-sm" onclick="toggleStatusErroDoc('${o.id}')" title="${isErroDoc ? 'Voltar para NF não emitida' : 'Apontar erro de CPF/CNPJ na NF'}">⚠️</button>
        <button class="btn btn-danger btn-sm" onclick="deleteOs('${o.id}')">🗑️</button>
      </td>
    </tr>`;
  }).join('');
  if (filtradas.length > osRenderLimit) {
    moreBox.style.display = 'block';
    moreBox.innerHTML = `<button type="button" class="btn btn-outline btn-sm" onclick="mostrarMaisOs()">Mostrar mais (${filtradas.length - osRenderLimit} restantes)</button>`;
  } else moreBox.style.display = 'none';
  sincronizarCheckAllOs();
  renderBarraBulkOs();
}
function exportarOsExcel() {
  if (!checkXlsxLoaded() || !ordens.length) return;
  const ws = XLSX.utils.json_to_sheet(ordens.map(o => ({ 'Nº OS':o.numero, 'Data':formatDateBr(o.data), 'Status':o.status, 'Cliente':o.cliente?.nome||'', 'CPF':getClienteCpf(o.cliente), 'CNPJ':getClienteCnpj(o.cliente), 'Telefone':o.cliente?.telefone||'', 'Instagram':o.cliente?.instagram||'', 'Instagram Pessoal':o.cliente?.instagramPessoal||'', 'Endereço':o.cliente?.endereco||'', 'Cidade':o.cliente?.cidade||'', 'Estado':o.cliente?.estado||'', 'Serviço / Venda':(o.itens||[]).map(i=>`${i.qtd}x ${i.produto} (${formatMoney(i.valorUnit)})`).join(' | '), 'Subtotal':o.subtotal||0, 'Desconto':o.desconto||0, 'Total':o.total||0, 'Observações':o.observacoes||'' })));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Ordens de Serviço'); XLSX.writeFile(wb, `ordens_servico_${todayIso()}.xlsx`); showToast('Exportado!');
}

// ================= AGENDA & IMPORTAR ROTEIRO IA =================
function mudarMesAgenda(delta) { agMesAtual += delta; if (agMesAtual < 0) { agMesAtual = 11; agAnoAtual--; } else if (agMesAtual > 11) { agMesAtual = 0; agAnoAtual++; } renderAgenda(); }
function irParaHojeAgenda() { const h = new Date(); agMesAtual = h.getMonth(); agAnoAtual = h.getFullYear(); agDiaSel = toIsoDate(h); renderAgenda(); }
function selecionarDiaAgenda(iso) { agDiaSel = iso; renderAgenda(); }
function extrairCidadeAgenda(a, cidadesConhecidas) {
  const cli = (a.clienteId && clientes.find(c => c.id === a.clienteId)) || clientes.find(c => normText(c.nome) === normText(a.clienteNome));
  if (cli && cli.cidade) return titleCaseBr(cli.cidade);

  const endRaw = String(a.endereco || '').trim();
  if (!endRaw) return '';

  const endNorm = normText(endRaw);
  for (const cid of cidadesConhecidas) {
    if (endNorm.includes(normText(cid))) return cid;
  }

  const partes = endRaw.split(/[,;\-\–\/]+/).map(p => p.trim()).filter(Boolean);
  for (let i = partes.length - 1; i >= 0; i--) {
    const p = partes[i];
    const pn = normText(p);
    if (!p || /^[a-z]{2}$/i.test(p) || /^\d[\d\-\.\s]*$/.test(p)) continue;
    if (/^(rua|r\.|av|av\.|avenida|travessa|estrada|rod|rodovia|alameda|bairro|centro|sala|loja|apt|ap|casa|brasil)\b/.test(pn)) continue;
    return titleCaseBr(p);
  }
  return '';
}

const ABREVIACOES_CIDADES_CAL = {
  'porto alegre': 'POA',
  'florianopolis': 'Floripa',
  'caxias do sul': 'Caxias',
  'sao leopoldo': 'S. Leop.',
  'novo hamburgo': 'N. Hamb.',
  'passo fundo': 'P. Fundo',
  'bento goncalves': 'Bento',
  'capao da canoa': 'Capão',
  'santa maria': 'Stª Maria',
  'sapucaia do sul': 'Sapucaia',
  'sapucaia': 'Sapucaia',
  'cachoeirinha': 'Cachoeir.',
  'charqueadas': 'Charquead.',
  'salto do jacui': 'S. Jacuí',
  'santo antonio da patrulha': 'S. Antônio',
  'nao-me-toque': 'Não-Me-Toq.',
  'nao me toque': 'Não-Me-Toq.',
  'balneario camboriu': 'BC',
  'baln camboriu': 'BC'
};

function formatarCidadeBadgeCalendario(nome, isMobile = false) {
  if (!nome) return '';
  const k = normText(nome);
  if (ABREVIACOES_CIDADES_CAL[k]) return ABREVIACOES_CIDADES_CAL[k];
  if (isMobile && nome.length > 9) {
    return nome.slice(0, 8) + '.';
  }
  return nome;
}

function renderAgenda() {
  document.getElementById('ag-mes-titulo').textContent = `${NOMES_MESES[agMesAtual]} ${agAnoAtual}`;
  const primeiroDiaSem = new Date(agAnoAtual, agMesAtual, 1).getDay(), totalDias = new Date(agAnoAtual, agMesAtual + 1, 0).getDate();
  const hoje = todayIso(), mesStr = String(agMesAtual + 1).padStart(2, '0');
  const isMobile = window.innerWidth <= 540;

  const cidadesConhecidas = Array.from(new Set(clientes.map(c => titleCaseBr(String(c.cidade || '').trim())).filter(Boolean))).sort((a, b) => b.length - a.length);
  const porDia = {};
  agenda.forEach(a => {
    if (a.status === 'Cancelado' || !a.data) return;
    if (!porDia[a.data]) porDia[a.data] = { qtd: 0, semCidade: 0, cidades: new Map() };
    porDia[a.data].qtd++;
    const cid = extrairCidadeAgenda(a, cidadesConhecidas);
    if (cid) {
      const k = normText(cid);
      if (!porDia[a.data].cidades.has(k)) porDia[a.data].cidades.set(k, { nome: cid, qtd: 0 });
      porDia[a.data].cidades.get(k).qtd++;
    } else {
      porDia[a.data].semCidade++;
    }
  });

  let html = '';
  for (let i = 0; i < primeiroDiaSem; i++) html += `<div class="cal-day empty"></div>`;
  for (let d = 1; d <= totalDias; d++) {
    const iso = `${agAnoAtual}-${mesStr}-${String(d).padStart(2, '0')}`;
    const info = porDia[iso];
    const cls = ['cal-day', iso === hoje ? 'today' : '', iso === agDiaSel ? 'selected' : ''].filter(Boolean).join(' ');
    let badgeHtml = '<span style="height:14px;"></span>';
    let tip = '';
    if (info) {
      const cids = Array.from(info.cidades.values()).sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome));
      if (cids.length) {
        const limiteBadges = isMobile ? 3 : 5;
        const cidsExibir = cids.slice(0, limiteBadges);
        const linhas = cidsExibir.map(c => `<span class="cal-badge">${escapeHtml(formatarCidadeBadgeCalendario(c.nome, isMobile))} ${c.qtd}</span>`);
        const restantesCid = cids.length - cidsExibir.length;
        if (restantesCid > 0) {
          const cliRestantes = cids.slice(limiteBadges).reduce((s, c) => s + c.qtd, 0);
          linhas.push(`<span class="cal-badge cal-badge-more">+${restantesCid} cid (${cliRestantes})</span>`);
        } else if (info.semCidade > 0) {
          linhas.push(`<span class="cal-badge cal-badge-more">Sem cid. ${info.semCidade}</span>`);
        }
        badgeHtml = `<div class="cal-cities">${linhas.join('')}</div>`;
        tip = cids.map(c => `${c.nome} ${c.qtd}`).join(' - ') + (info.semCidade > 0 ? ` - Sem cidade ${info.semCidade}` : '');
      } else {
        badgeHtml = `<span class="cal-badge">${info.qtd} cli.</span>`;
        tip = `${info.qtd} cliente(s)`;
      }
    }
    html += `<div class="${cls}" title="${escapeHtml(tip)}" onclick="selecionarDiaAgenda('${iso}')"><span class="cal-day-num">${d}</span>${badgeHtml}</div>`;
  }
  document.getElementById('ag-cal-dias').innerHTML = html;
  renderHorariosDoDia();
}
let agDragId = '', agTouchAlvoId = '', agTouchDepois = false;

function getAgendaDoDiaOrdenada(dataIso) {
  return agenda
    .filter(a => a.data === dataIso)
    .sort((a, b) => (a.hora || '').localeCompare(b.hora || '') || ((a.ordemDia ?? 9999) - (b.ordemDia ?? 9999)) || (a.criadoEm || 0) - (b.criadoEm || 0));
}

function aplicarNovaOrdemAgenda(doDia, novaLista) {
  const slots = doDia.map(a => a.hora || '');
  const batch = db.batch();
  let mudou = false;

  novaLista.forEach((item, idx) => {
    const novaHora = slots[idx];
    if (item.hora !== novaHora || item.ordemDia !== idx) {
      const atualizado = { ...item, hora: novaHora, ordemDia: idx };
      batch.set(userRef().collection('agenda').doc(item.id), atualizado);
      const pos = agenda.findIndex(x => x.id === item.id);
      if (pos !== -1) agenda[pos] = atualizado;
      mudou = true;
    }
  });

  if (!mudou) return;
  agenda.sort((a, b) => (a.hora || '').localeCompare(b.hora || '') || ((a.ordemDia ?? 9999) - (b.ordemDia ?? 9999)) || (a.criadoEm || 0) - (b.criadoEm || 0));
  renderHorariosDoDia();
  if (navigator.onLine) batch.commit().catch(() => showToast('Erro ao salvar nova ordem.', 'error'));
  else batch.commit().catch(() => {});
  showToast('↕️ Ordem e horários atualizados!');
}

function reordenarItemAgenda(dragId, targetId, inserirDepois = false) {
  if (!currentUser || !dragId || !targetId || dragId === targetId) return;
  const doDia = getAgendaDoDiaOrdenada(agDiaSel);
  const fromIdx = doDia.findIndex(a => a.id === dragId);
  const targetIdx = doDia.findIndex(a => a.id === targetId);
  if (fromIdx === -1 || targetIdx === -1) return;

  let insertAt = inserirDepois ? targetIdx + 1 : targetIdx;
  if (fromIdx < insertAt) insertAt--;
  if (insertAt === fromIdx) return;

  const novaLista = [...doDia];
  const [movido] = novaLista.splice(fromIdx, 1);
  novaLista.splice(insertAt, 0, movido);
  aplicarNovaOrdemAgenda(doDia, novaLista);
}

function moverItemAgenda(agId, delta) {
  if (!currentUser) return;
  const doDia = getAgendaDoDiaOrdenada(agDiaSel);
  const idx = doDia.findIndex(a => a.id === agId);
  const novoIdx = idx + delta;
  if (idx === -1 || novoIdx < 0 || novoIdx >= doDia.length) return;

  const novaLista = [...doDia];
  const [movido] = novaLista.splice(idx, 1);
  novaLista.splice(novoIdx, 0, movido);
  aplicarNovaOrdemAgenda(doDia, novaLista);
}

function limparDestaquesDragAgenda() {
  document.querySelectorAll('#ag-dia-lista .ag-item').forEach(el => {
    el.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
  });
}

function onAgDragStart(e, id) {
  if (e.target && e.target.closest('button, a, input, select')) { e.preventDefault(); return; }
  agDragId = id;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    try { e.dataTransfer.setData('text/plain', id); } catch {}
  }
  const el = e.currentTarget;
  requestAnimationFrame(() => el.classList.add('dragging'));
}

function onAgDragOver(e) {
  if (!agDragId) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  const el = e.currentTarget;
  if (el.dataset.agId === agDragId) return;
  const rect = el.getBoundingClientRect();
  const depois = (e.clientY - rect.top) > (rect.height / 2);
  document.querySelectorAll('#ag-dia-lista .ag-item').forEach(x => x.classList.remove('drag-over-top', 'drag-over-bottom'));
  el.classList.add(depois ? 'drag-over-bottom' : 'drag-over-top');
}

function onAgDragLeave(e) {
  const el = e.currentTarget;
  if (!el.contains(e.relatedTarget)) el.classList.remove('drag-over-top', 'drag-over-bottom');
}

function onAgDrop(e, targetId) {
  e.preventDefault();
  const dragId = agDragId || (e.dataTransfer ? e.dataTransfer.getData('text/plain') : '');
  const el = e.currentTarget;
  const depois = el.classList.contains('drag-over-bottom');
  limparDestaquesDragAgenda();
  agDragId = '';
  reordenarItemAgenda(dragId, targetId, depois);
}

function onAgDragEnd() {
  limparDestaquesDragAgenda();
  agDragId = '';
}

function onAgTouchStart(e, id) {
  if (!e.touches || !e.touches.length) return;
  agDragId = id; agTouchAlvoId = ''; agTouchDepois = false;
  const card = e.currentTarget.closest('.ag-item');
  if (card) card.classList.add('dragging');
}

function onAgTouchMove(e) {
  if (!agDragId || !e.touches || !e.touches.length) return;
  e.preventDefault();
  const t = e.touches[0];
  const under = document.elementFromPoint(t.clientX, t.clientY);
  const alvo = under ? under.closest('#ag-dia-lista .ag-item') : null;
  document.querySelectorAll('#ag-dia-lista .ag-item').forEach(x => x.classList.remove('drag-over-top', 'drag-over-bottom'));
  if (alvo && alvo.dataset.agId && alvo.dataset.agId !== agDragId) {
    const rect = alvo.getBoundingClientRect();
    agTouchDepois = (t.clientY - rect.top) > (rect.height / 2);
    agTouchAlvoId = alvo.dataset.agId;
    alvo.classList.add(agTouchDepois ? 'drag-over-bottom' : 'drag-over-top');
  } else {
    agTouchAlvoId = '';
  }
}

function onAgTouchEnd() {
  const dragId = agDragId, targetId = agTouchAlvoId, depois = agTouchDepois;
  limparDestaquesDragAgenda();
  agDragId = ''; agTouchAlvoId = ''; agTouchDepois = false;
  if (dragId && targetId) reordenarItemAgenda(dragId, targetId, depois);
}

function renderHorariosDoDia() {
  const doDia = getAgendaDoDiaOrdenada(agDiaSel), ativos = doDia.filter(a => a.status !== 'Cancelado').length;
  document.getElementById('ag-dia-titulo').textContent = `Agenda — ${formatDateBr(agDiaSel)}`;
  document.getElementById('ag-dia-sub').textContent = `${ativos} cliente(s) agendado(s) para este dia${doDia.length > 1 ? ' • arraste pelo ⠿ ou use ▲/▼ para mudar a ordem' : ''}`;
  const listaDiaEl = document.getElementById('ag-dia-lista');
  if (!doDia.length) listaDiaEl.innerHTML = `<div class="empty-state" style="padding:1.25rem; background:#f8fafc; border-radius:8px; border:1px dashed var(--border);">Nenhum cliente agendado para ${formatDateBr(agDiaSel)}.</div>`;
  else {
    listaDiaEl.innerHTML = doDia.map((a, idx) => {
      const cls = a.status === 'Atendido' ? 'atendido' : (a.status === 'Cancelado' ? 'cancelado' : '');
      const meta = [a.servico, a.telefone, a.endereco, a.observacao].filter(Boolean).join(' • ');
      const hasTel = onlyDigits(a.telefone).length >= 10;
      const cliCad = (a.clienteId && clientes.find(c => c.id === a.clienteId)) || encontrarClienteCorrespondente(a.clienteNome, '', a.telefone);
      const igHtml = cliCad ? renderInstagramBadge(cliCad.instagram, cliCad.instagramPessoal) : '';
      const nomeCliHtml = cliCad
        ? `<span class="cli-name-link" onclick="abrirFichaCliente('${cliCad.id}')" title="Abrir Ficha do Cliente">${escapeHtml(a.clienteNome)}</span>`
        : escapeHtml(a.clienteNome);
      const dragHtml = doDia.length > 1 ? `
        <div class="ag-drag-col">
          <div class="ag-drag-handle" title="Arraste para reordenar" ontouchstart="onAgTouchStart(event,'${a.id}')" ontouchmove="onAgTouchMove(event)" ontouchend="onAgTouchEnd()" ontouchcancel="onAgTouchEnd()">⠿</div>
          <div class="ag-move-btns">
            <button type="button" class="ag-move-btn" ${idx === 0 ? 'disabled' : ''} onclick="moverItemAgenda('${a.id}', -1)" title="Subir">▲</button>
            <button type="button" class="ag-move-btn" ${idx === doDia.length - 1 ? 'disabled' : ''} onclick="moverItemAgenda('${a.id}', 1)" title="Descer">▼</button>
          </div>
        </div>` : '';
      return `<div class="ag-item ${cls}" data-ag-id="${escapeHtml(a.id)}" ${doDia.length > 1 ? `draggable="true" ondragstart="onAgDragStart(event,'${a.id}')" ondragover="onAgDragOver(event)" ondragleave="onAgDragLeave(event)" ondrop="onAgDrop(event,'${a.id}')" ondragend="onAgDragEnd()"` : ''}>
        ${dragHtml}
        <div class="ag-info"><div class="ag-name"><span class="ag-time-badge">${escapeHtml(a.hora)}</span>${nomeCliHtml} ${badgeStatus(a.status)}</div>${meta ? `<div class="ag-meta">${escapeHtml(meta)}</div>` : ''}${igHtml}</div>
        <div class="btn-group">
          ${hasTel ? `<button type="button" class="btn btn-success btn-sm" onclick="abrirWhatsAppAgenda('${a.id}')" title="Confirmar no WhatsApp">💬</button>` : ''}
          <button type="button" class="btn btn-success btn-sm" onclick="toggleStatusAgenda('${a.id}')">${a.status === 'Atendido' ? '↺ Reabrir' : '✓ Atendido'}</button>
          <button type="button" class="btn btn-primary btn-sm" onclick="gerarOsDaAgenda('${a.id}')">🛠️ Gerar OS</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="editarAgenda('${a.id}')">✏️</button>
          <button type="button" class="btn btn-danger btn-sm" onclick="deleteAgenda('${a.id}')">🗑️</button>
        </div>
      </div>`;
    }).join('');
  }
  const horasSet = new Set(HORARIOS_PADRAO); doDia.forEach(a => { if (a.hora) horasSet.add(a.hora); });
  document.getElementById('ag-horarios-list').innerHTML = Array.from(horasSet).sort().map(h => {
    const ocupados = doDia.filter(a => a.hora === h && a.status !== 'Cancelado').map(a => a.clienteNome);
    const info = ocupados.length ? `<span style="font-size:0.82rem; color:var(--muted);">${escapeHtml(ocupados.join(', '))}</span>` : `<span style="font-size:0.82rem; color:#94a3b8;">Livre</span>`;
    return `<div class="slot-row"><div style="display:flex; align-items:center; gap:0.75rem; flex-wrap:wrap;"><span class="slot-time">${h}</span>${info}</div><button type="button" class="btn btn-outline btn-sm" onclick="abrirModalAgenda('${agDiaSel}','${h}')">+ Agendar</button></div>`;
  }).join('');
}
let agClienteTravadoId = '', agPermitirMesmoTelefone = false;

function formatarEnderecoCompletoCli(c) {
  if (!c) return '';
  const endCid = [c.endereco, c.cidade].filter(Boolean).join(', ');
  if (c.estado) return endCid ? `${endCid} - ${c.estado}` : c.estado;
  return endCid;
}

function normalizarComparacaoEndereco(s) {
  return normText(s).replace(/[^a-z0-9]/g, '');
}

function parsearEnderecoAgenda(raw) {
  let texto = String(raw || '').trim();
  if (!texto) return { endereco: '', cidade: '', estado: '' };

  let estado = '';
  const matchUf = texto.match(/(?:,|\s+-\s+|\s*\/\s*|\s+)([A-Za-z]{2})$/);
  if (matchUf) {
    const ufCand = matchUf[1].toUpperCase();
    if (NOME_ESTADO_POR_UF[ufCand]) {
      estado = ufCand;
      texto = texto.slice(0, matchUf.index).trim().replace(/[,\-\/\s]+$/, '').trim();
    }
  }

  let cidade = '';
  let endereco = texto;
  const naoEhCidade = /^(rua|r\.|av|av\.|avenida|travessa|estrada|rod|rodovia|alameda|bairro|centro|sala|loja|apt|ap|casa|fundos|bloco|brasil)\b/i;

  const partesVirgula = texto.split(',').map(p => p.trim()).filter(Boolean);
  if (partesVirgula.length >= 2) {
    const ultima = partesVirgula[partesVirgula.length - 1];
    if (!/\d/.test(ultima) && !naoEhCidade.test(ultima)) {
      cidade = titleCaseBr(ultima);
      endereco = partesVirgula.slice(0, -1).join(', ');
    } else if (ultima.includes(' - ')) {
      const sub = ultima.split(' - ').map(s => s.trim()).filter(Boolean);
      const ultSub = sub[sub.length - 1];
      if (ultSub && !/\d/.test(ultSub) && !naoEhCidade.test(ultSub)) {
        const ehCidConhecida = clientes.some(c => c.cidade && normText(c.cidade) === normText(ultSub)) || !!ALIAS_CIDADES_MAPA[normText(ultSub)];
        if (ehCidConhecida) {
          cidade = titleCaseBr(ultSub);
          const restoUlt = sub.slice(0, -1).join(' - ');
          endereco = [...partesVirgula.slice(0, -1), restoUlt].filter(Boolean).join(', ');
        }
      }
    }
  } else if (partesVirgula.length === 1) {
    const unica = partesVirgula[0];
    if (!/\d/.test(unica) && !naoEhCidade.test(unica)) {
      const ehCidConhecida = clientes.some(c => c.cidade && normText(c.cidade) === normText(unica)) || !!ALIAS_CIDADES_MAPA[normText(unica)] || !!estado;
      if (ehCidConhecida) {
        cidade = titleCaseBr(unica);
        endereco = '';
      }
    } else if (unica.includes(' - ')) {
      const sub = unica.split(' - ').map(s => s.trim()).filter(Boolean);
      const ultSub = sub[sub.length - 1];
      if (ultSub && !/\d/.test(ultSub) && !naoEhCidade.test(ultSub)) {
        const ehCidConhecida = clientes.some(c => c.cidade && normText(c.cidade) === normText(ultSub)) || !!ALIAS_CIDADES_MAPA[normText(ultSub)];
        if (ehCidConhecida) {
          cidade = titleCaseBr(ultSub);
          endereco = sub.slice(0, -1).join(' - ');
        }
      }
    }
  }

  return { endereco: endereco.trim(), cidade, estado };
}

function abrirModalAgenda(data, hora) {
  document.getElementById('ag-modal-title').textContent = 'Agendar Cliente';
  document.getElementById('ag-edit-id').value = '';
  document.getElementById('ag-cli-id').value = '';
  document.getElementById('ag-espera-id').value = '';
  agClienteTravadoId = '';
  agPermitirMesmoTelefone = false;
  document.getElementById('ag-data').value = data || agDiaSel;
  document.getElementById('ag-hora').value = hora || '09:00';
  document.getElementById('ag-cli-busca').value = '';
  document.getElementById('ag-cli-resultados').classList.remove('open');
  document.getElementById('ag-cli-nome').value = '';
  document.getElementById('ag-cli-tel').value = '';
  document.getElementById('ag-cli-end').value = '';
  document.getElementById('ag-obs').value = '';
  document.getElementById('ag-servico').value = 'Afiação de Tesouras';
  document.getElementById('ag-status').value = 'Agendado';
  verificarClienteExistenteAgenda();
  document.getElementById('agenda-modal').classList.add('open');
}

function editarAgenda(id) {
  const a = agenda.find(i => i.id === id); if (!a) return;
  abrirModalAgenda(a.data, a.hora);
  document.getElementById('ag-modal-title').textContent = 'Editar Agendamento';
  document.getElementById('ag-edit-id').value = a.id;
  const cliTrav = a.clienteId ? clientes.find(c => c.id === a.clienteId) : null;
  agClienteTravadoId = cliTrav ? cliTrav.id : '';
  document.getElementById('ag-cli-id').value = cliTrav ? cliTrav.id : '';
  document.getElementById('ag-cli-nome').value = a.clienteNome || '';
  document.getElementById('ag-cli-tel').value = a.telefone || '';
  document.getElementById('ag-cli-end').value = a.endereco || '';
  document.getElementById('ag-obs').value = a.observacao || '';
  document.getElementById('ag-servico').value = a.servico || 'Afiação de Tesouras';
  document.getElementById('ag-status').value = a.status || 'Agendado';
  verificarClienteExistenteAgenda();
}

function fecharModalAgenda() { document.getElementById('agenda-modal').classList.remove('open'); }

function usarTermoBuscaAgenda() {
  const qRaw = document.getElementById('ag-cli-busca').value.trim();
  const digits = onlyDigits(qRaw);
  document.getElementById('ag-cli-resultados').classList.remove('open');
  document.getElementById('ag-cli-id').value = '';
  agClienteTravadoId = '';
  agPermitirMesmoTelefone = false;
  const pareceTel = qRaw.includes('(') || qRaw.startsWith('+') || (digits.length >= 10 && digits.length <= 13);
  if (pareceTel) {
    document.getElementById('ag-cli-tel').value = qRaw;
    document.getElementById('ag-cli-nome').focus();
  } else {
    document.getElementById('ag-cli-nome').value = qRaw;
  }
  document.getElementById('ag-cli-busca').value = '';
  verificarClienteExistenteAgenda();
}

function buscarClientesAgenda() {
  const qRaw = document.getElementById('ag-cli-busca').value.trim(), box = document.getElementById('ag-cli-resultados');
  if (!qRaw) { box.classList.remove('open'); box.innerHTML = ''; return; }
  const enc = filtrarClientesRapido(qRaw);
  box.innerHTML = !enc.length
    ? `<div class="cli-result-item" onclick="usarTermoBuscaAgenda()"><span class="cli-result-name" style="color:#9a3412;">🆕 Usar "${escapeHtml(qRaw)}"</span><span class="cli-result-meta">Não encontrado no cadastro</span></div>`
    : enc.map(c => `<div class="cli-result-item" onclick="selecionarClienteAgenda('${c.id}')"><span class="cli-result-name">${escapeHtml(c.nome)||'(Sem nome)'}</span><span class="cli-result-meta">${escapeHtml([c.cpfCnpj,c.telefone,c.instagram,c.cidade,c.estado].filter(Boolean).join(' • '))}</span></div>`).join('');
  box.classList.add('open');
}

function selecionarClienteAgenda(id) {
  const c = clientes.find(i => i.id === id); if (!c) return;
  agClienteTravadoId = c.id;
  agPermitirMesmoTelefone = false;
  document.getElementById('ag-cli-id').value = c.id;
  document.getElementById('ag-cli-nome').value = c.nome || '';
  document.getElementById('ag-cli-tel').value = c.telefone || '';
  document.getElementById('ag-cli-end').value = formatarEnderecoCompletoCli(c);
  document.getElementById('ag-cli-busca').value = '';
  document.getElementById('ag-cli-resultados').classList.remove('open');
  verificarClienteExistenteAgenda();
}

function limparClienteDaAgenda() {
  ['ag-cli-id','ag-cli-busca','ag-cli-nome','ag-cli-tel','ag-cli-end'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  agClienteTravadoId = '';
  agPermitirMesmoTelefone = false;
  document.getElementById('ag-cli-resultados').classList.remove('open');
  verificarClienteExistenteAgenda();
}

function onAgTelefoneInput() {
  agPermitirMesmoTelefone = false;
  verificarClienteExistenteAgenda();
}

function permitirMesmoTelefoneAgenda() {
  agPermitirMesmoTelefone = true;
  verificarClienteExistenteAgenda();
}

function abrirFichaDaAgenda(cliId) {
  fecharModalAgenda();
  abrirFichaCliente(cliId);
}

function verificarClienteExistenteAgenda() {
  const box = document.getElementById('ag-cli-status-box');
  if (!box) return;
  const nome = document.getElementById('ag-cli-nome').value.trim();
  const tel = document.getElementById('ag-cli-tel').value.trim();
  const end = document.getElementById('ag-cli-end').value.trim();

  const travado = agClienteTravadoId ? clientes.find(c => c.id === agClienteTravadoId) : null;
  if (!travado) agClienteTravadoId = '';
  const temTelValido = !!normalizarTelefoneChave(tel);

  if (!travado && !nome && !temTelValido) {
    document.getElementById('ag-cli-id').value = '';
    box.className = 'cli-status-banner';
    box.innerHTML = '';
    return;
  }

  const matchObj = travado ? { cliente: travado, motivo: '' } : encontrarClienteCorrespondenteDetalhado(nome, '', tel, agPermitirMesmoTelefone);
  const match = matchObj?.cliente || null;

  if (match) {
    document.getElementById('ag-cli-id').value = match.id;
    const endCadStr = formatarEnderecoCompletoCli(match);
    const alterados = [];
    if (nome !== '' && nome !== String(match.nome || '').trim()) alterados.push('Nome');
    if (tel !== '' && normalizarTelefoneChave(tel) !== normalizarTelefoneChave(match.telefone) && tel !== String(match.telefone || '').trim()) alterados.push('Telefone');
    if (end !== '' && normalizarComparacaoEndereco(end) !== normalizarComparacaoEndereco(endCadStr)) alterados.push('Endereço');

    const faltaNaAg = (nome === '' && String(match.nome || '').trim() !== '') ||
      (tel === '' && String(match.telefone || '').trim() !== '') ||
      (end === '' && endCadStr !== '');

    const mkAtualizar = document.getElementById('ag-atualizar-cli-check')?.checked || false;
    const motivoTxt = (!travado && matchObj?.motivo) ? ` <span style="font-weight:400;">(mesmo ${matchObj.motivo})</span>` : '';

    let infoHtml = `<div>✅ <strong>Cliente já cadastrado${motivoTxt}:</strong> ${escapeHtml(match.nome || match.telefone || 'Sem nome')}${match.cidade ? ` (${escapeHtml(match.cidade)})` : ''}`;
    if (alterados.length) infoHtml += `<div style="font-size:0.8rem; margin-top:2px;">• Novos/alterados: <strong>${escapeHtml(alterados.join(', '))}</strong></div>`;
    infoHtml += `</div>`;

    const acoes = [`<button type="button" class="btn btn-outline btn-sm" onclick="abrirFichaDaAgenda('${match.id}')" title="Abrir Ficha do Cliente">👤 Ficha</button>`];
    if (faltaNaAg) acoes.push(`<button type="button" class="btn btn-success btn-sm" onclick="selecionarClienteAgenda('${match.id}')">⚡ Puxar dados</button>`);
    if (alterados.length) {
      acoes.push(`<label class="cli-save-check" style="color:var(--success);"><input type="checkbox" id="ag-atualizar-cli-check" ${mkAtualizar ? 'checked' : ''} />Atualizar ao salvar</label>`);
      acoes.push(`<button type="button" class="btn btn-primary btn-sm" onclick="atualizarClienteDaAgenda()">🔄 Atualizar cadastro</button>`);
    }
    if (!travado && matchObj?.motivo === 'Telefone') {
      acoes.push(`<button type="button" class="btn btn-outline btn-sm" onclick="permitirMesmoTelefoneAgenda()" title="Use se for outro profissional usando o mesmo telefone">🆕 Outra pessoa</button>`);
    }

    box.className = 'cli-status-banner found';
    box.innerHTML = `${infoHtml}<div class="btn-group">${acoes.join('')}</div>`;
  } else {
    const mk = document.getElementById('ag-salvar-novo-cli')?.checked || false;
    document.getElementById('ag-cli-id').value = '';
    box.className = 'cli-status-banner new';
    box.innerHTML = `<div>🆕 <strong>Cliente ainda não cadastrado.</strong></div><div class="btn-group"><label class="cli-save-check"><input type="checkbox" id="ag-salvar-novo-cli" ${mk ? 'checked' : ''} />Salvar ao agendar</label><button type="button" class="btn btn-primary btn-sm" onclick="salvarClienteDaAgenda()">💾 Salvar agora</button></div>`;
  }
}

function atualizarClienteDaAgenda(silencioso = false) {
  if (!currentUser) return false;
  const cliId = document.getElementById('ag-cli-id').value || agClienteTravadoId;
  const cli = cliId ? clientes.find(c => c.id === cliId) : null;
  if (!cli) { if (!silencioso) showToast('Nenhum cliente selecionado para atualizar.', 'error'); return false; }

  const dadosAtualizados = { ...cli };
  const nome = document.getElementById('ag-cli-nome').value.trim();
  const tel = document.getElementById('ag-cli-tel').value.trim();
  const end = document.getElementById('ag-cli-end').value.trim();
  let mudou = false;

  if (nome && nome !== String(cli.nome || '').trim()) { dadosAtualizados.nome = nome; mudou = true; }
  if (tel && tel !== String(cli.telefone || '').trim()) { dadosAtualizados.telefone = tel; mudou = true; }
  if (end && normalizarComparacaoEndereco(end) !== normalizarComparacaoEndereco(formatarEnderecoCompletoCli(cli))) {
    const p = parsearEnderecoAgenda(end);
    if (p.endereco && p.endereco !== String(cli.endereco || '').trim()) { dadosAtualizados.endereco = p.endereco; mudou = true; }
    if (p.cidade && p.cidade !== String(cli.cidade || '').trim()) { dadosAtualizados.cidade = p.cidade; mudou = true; }
    if (p.estado && p.estado !== String(cli.estado || '').trim().toUpperCase()) { dadosAtualizados.estado = p.estado; mudou = true; }
  }

  if (!mudou) { if (!silencioso) showToast('Nenhuma informação nova para atualizar.', 'warn'); return false; }
  if (dadosAtualizados.endereco !== cli.endereco || normText(dadosAtualizados.cidade) !== normText(cli.cidade)) {
    delete dadosAtualizados.lat; delete dadosAtualizados.lng;
  }

  userRef().collection('clientes').doc(cli.id).set(dadosAtualizados).catch(() => showToast('Erro ao atualizar cliente.', 'error'));
  const idx = clientes.findIndex(c => c.id === cli.id);
  if (idx !== -1) clientes[idx] = dadosAtualizados;

  if (!silencioso) {
    showToast(navigator.onLine ? `Cadastro de ${dadosAtualizados.nome || 'cliente'} atualizado!` : 'Atualização salva no aparelho!', navigator.onLine ? 'success' : 'warn');
    verificarClienteExistenteAgenda();
    renderClientes();
  }
  return true;
}

function salvarClienteDaAgenda(silencioso = false) {
  if (!currentUser) return null;
  const nome = document.getElementById('ag-cli-nome').value.trim();
  const telefone = document.getElementById('ag-cli-tel').value.trim();
  const end = document.getElementById('ag-cli-end').value.trim();
  if (!nome && !telefone && !end) {
    if (!silencioso) showToast('Preencha nome, telefone ou endereço antes de salvar.', 'error');
    return null;
  }
  const p = parsearEnderecoAgenda(end);
  const id = uid();
  const novoCli = {
    id, nome, cpfCnpj: '', telefone, instagram: '', instagramPessoal: '',
    endereco: p.endereco, cidade: p.cidade, estado: p.estado, criadoEm: Date.now()
  };
  userRef().collection('clientes').doc(id).set(novoCli).catch(() => {});
  clientes.unshift(novoCli);
  agClienteTravadoId = id;
  agPermitirMesmoTelefone = false;
  document.getElementById('ag-cli-id').value = id;

  if (!silencioso) {
    showToast(navigator.onLine ? 'Cliente salvo no cadastro!' : 'Salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
    verificarClienteExistenteAgenda();
    renderClientes();
  }
  return id;
}

function handleSaveAgenda(e) {
  e.preventDefault(); if (!currentUser) return;
  if (document.getElementById('ag-salvar-novo-cli')?.checked && !document.getElementById('ag-cli-id').value) salvarClienteDaAgenda(true);
  else if (document.getElementById('ag-atualizar-cli-check')?.checked && document.getElementById('ag-cli-id').value) atualizarClienteDaAgenda(true);

  const editId = document.getElementById('ag-edit-id').value, id = editId || uid(), ex = editId ? agenda.find(a => a.id === editId) : null;
  const dados = {
    id, data: document.getElementById('ag-data').value, hora: document.getElementById('ag-hora').value,
    clienteId: document.getElementById('ag-cli-id').value, clienteNome: document.getElementById('ag-cli-nome').value.trim(),
    telefone: document.getElementById('ag-cli-tel').value.trim(), endereco: document.getElementById('ag-cli-end').value.trim(),
    servico: document.getElementById('ag-servico').value, observacao: document.getElementById('ag-obs').value.trim(),
    status: document.getElementById('ag-status').value, criadoEm: ex?.criadoEm || Date.now()
  };
  agDiaSel = dados.data; const p = dados.data.split('-'); if (p.length === 3) { agAnoAtual = Number(p[0]); agMesAtual = Number(p[1]) - 1; }
  userRef().collection('agenda').doc(id).set(dados).catch(() => showToast('Erro ao salvar na agenda.', 'error'));
  const espId = document.getElementById('ag-espera-id').value;
  if (espId) {
    const espItem = espera.find(x => x.id === espId);
    if (espItem) userRef().collection('espera').doc(espId).set({ ...espItem, status: 'Agendado' }).catch(() => {});
    document.getElementById('ag-espera-id').value = '';
  }
  fecharModalAgenda(); showToast(navigator.onLine ? 'Horário salvo na agenda!' : 'Salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
}
function toggleStatusAgenda(id) { const a = agenda.find(i => i.id === id); if (!a) return; userRef().collection('agenda').doc(id).set({ ...a, status: a.status === 'Atendido' ? 'Agendado' : 'Atendido' }).catch(() => {}); }
function deleteAgenda(id) { if (!confirm('Remover este agendamento?')) return; userRef().collection('agenda').doc(id).delete().catch(() => {}); showToast('Agendamento removido.'); }
function gerarOsDaAgenda(id) {
  const a = agenda.find(i => i.id === id); if (!a) return;
  switchTab('os'); resetOsForm(); document.getElementById('os-data').value = a.data || todayIso();
  const cli = (a.clienteId && clientes.find(c => c.id === a.clienteId)) || encontrarClienteCorrespondente(a.clienteNome, '', a.telefone);
  if (cli) aplicarClienteNaOs(cli.id);
  else { document.getElementById('os-cli-nome').value = a.clienteNome || ''; document.getElementById('os-cli-telefone').value = a.telefone || ''; document.getElementById('os-cli-endereco').value = a.endereco || ''; verificarClienteExistenteOs(); }
  document.getElementById('os-obs').value = a.observacao || '';
  osItens = a.servico === 'Afiação + Venda'
    ? [{ id:uid(), produto:'Afiação de Tesouras', qtd:1, valorUnit:'' }, { id:uid(), produto:'Vendas de Tesouras', qtd:1, valorUnit:'' }]
    : [{ id:uid(), produto: OPCOES_SERVICO.includes(a.servico) ? a.servico : OPCOES_SERVICO[0], qtd:1, valorUnit:'' }];
  renderOsItens(); window.scrollTo({ top: 0, behavior: 'smooth' }); showToast('Dados trazidos da Agenda! Coloque os valores e salve a OS.');
}

// Importar Roteiro (IA)
function abrirModalRoteiroIa() {
  document.getElementById('rot-data').value = agDiaSel || todayIso();
  document.getElementById('rot-texto').value = '';
  document.getElementById('rot-etapa-input').style.display = 'flex';
  document.getElementById('rot-etapa-revisao').style.display = 'none';
  roteiroIaLista = [];
  document.getElementById('roteiro-ia-modal').classList.add('open');
}
function fecharModalRoteiroIa() { document.getElementById('roteiro-ia-modal').classList.remove('open'); }
function voltarParaInputRoteiro() { document.getElementById('rot-etapa-revisao').style.display = 'none'; document.getElementById('rot-etapa-input').style.display = 'flex'; }
async function montarRoteiroIa() {
  const texto = document.getElementById('rot-texto').value.trim();
  if (!texto) { showToast('Cole o texto do roteiro primeiro.', 'warn'); return; }
  const key = (empresa.geminiKey || '').trim();
  if (!key) { showToast('Configure sua chave Gemini na aba Config para usar a IA.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Sem internet para montar o roteiro com IA.', 'error'); return; }
  const dataPadrao = document.getElementById('rot-data').value || agDiaSel || todayIso();
  const horaIni = document.getElementById('rot-hora').value || '09:00';
  const intervalo = parseInt(document.getElementById('rot-intervalo').value, 10) || 45;
  const otimizar = document.getElementById('rot-otimizar').checked;
  const btn = document.getElementById('rot-btn-montar');
  btn.disabled = true; btn.textContent = '✨ Montando roteiro...';

  const promptRot = `Organize este roteiro de visitas em uma lista JSON para agendamento.
REGRAS:
1. Data padrão: "${dataPadrao}" (formato YYYY-MM-DD). Se o texto mencionar outra data específica, converta para YYYY-MM-DD usando o ano ${dataPadrao.slice(0,4)}.
2. Se um cliente já tiver horário explícito no texto, mantenha esse horário (HH:MM). Para os sem horário, distribua sequencialmente a partir de "${horaIni}" somando ${intervalo} minutos entre eles.
3. ${otimizar ? 'Agrupe e ordene as visitas por cidade e bairro próximos para economizar deslocamento, respeitando horários fixos.' : 'Mantenha a ordem original do texto.'}
4. Em "servico", use apenas "Afiação de Tesouras", "Vendas de Tesouras" ou "Afiação + Venda".
5. Retorne ESTRITAMENTE um array JSON puro:
[{"data":"YYYY-MM-DD","hora":"HH:MM","clienteNome":"","endereco":"","telefone":"","servico":"Afiação de Tesouras","observacao":""}]

TEXTO DO ROTEIRO:
${texto}`;

  try {
    const resp = await chamarApiGemini(key, promptRot, false, false);
    const matchJson = resp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim().match(/\[[\s\S]*\]/);
    if (!matchJson) throw new Error('A IA não conseguiu estruturar as visitas desse texto.');
    const arr = JSON.parse(matchJson[0]);
    if (!Array.isArray(arr) || !arr.length) throw new Error('Nenhuma visita identificada.');
    roteiroIaLista = arr.map((it, idx) => {
      const cliMatch = encontrarClienteCorrespondente(it.clienteNome, '', it.telefone) || clientes.find(c => it.clienteNome && normText(c.nome).includes(normText(it.clienteNome)));
      return {
        id: uid() + idx,
        data: (it.data && /^\d{4}-\d{2}-\d{2}$/.test(it.data)) ? it.data : dataPadrao,
        hora: (it.hora && /^\d{2}:\d{2}$/.test(it.hora)) ? it.hora : horaIni,
        clienteId: cliMatch?.id || '',
        clienteNome: String(it.clienteNome || 'Cliente').trim(),
        telefone: String(it.telefone || cliMatch?.telefone || '').trim(),
        endereco: String(it.endereco || (cliMatch ? [cliMatch.endereco, cliMatch.cidade, cliMatch.estado].filter(Boolean).join(', ') : '')).trim(),
        servico: ['Afiação de Tesouras','Vendas de Tesouras','Afiação + Venda'].includes(it.servico) ? it.servico : 'Afiação de Tesouras',
        observacao: String(it.observacao || '').trim(),
        status: 'Agendado',
        criadoEm: Date.now() + idx
      };
    });
    document.getElementById('rot-resumo-txt').textContent = `${roteiroIaLista.length} visita(s) pronta(s) para agendar`;
    document.getElementById('rot-tabela-tbody').innerHTML = roteiroIaLista.map(r => `<tr>
      <td><strong>${formatDateBr(r.data)}</strong><br><span class="ag-time-badge">${escapeHtml(r.hora)}</span></td>
      <td><strong>${escapeHtml(r.clienteNome)}</strong>${r.telefone ? `<br><span style="font-size:11px; color:var(--muted);">${escapeHtml(r.telefone)}</span>` : ''}</td>
      <td>${escapeHtml(r.endereco || '—')}</td>
      <td>${escapeHtml(r.servico)}${r.observacao ? `<br><span style="font-size:11px; color:var(--muted);">${escapeHtml(r.observacao)}</span>` : ''}</td>
    </tr>`).join('');
    document.getElementById('rot-etapa-input').style.display = 'none';
    document.getElementById('rot-etapa-revisao').style.display = 'flex';
  } catch (err) {
    showToast(err.message || 'Erro ao montar roteiro.', 'error');
  } finally {
    btn.disabled = false; btn.textContent = '✨ Montar Roteiro e Conferir';
  }
}
async function confirmarSalvarRoteiroIa() {
  if (!roteiroIaLista.length || !currentUser) return;
  const btn = document.getElementById('rot-btn-salvar');
  btn.disabled = true; btn.textContent = '💾 Salvando...';
  try {
    await salvarEmLotesFirestore('agenda', roteiroIaLista);
    if (roteiroIaLista[0]?.data) {
      agDiaSel = roteiroIaLista[0].data;
      const p = agDiaSel.split('-'); if (p.length === 3) { agAnoAtual = Number(p[0]); agMesAtual = Number(p[1]) - 1; }
    }
    fecharModalRoteiroIa();
    renderAgenda();
    showToast(`${roteiroIaLista.length} agendamento(s) salvos na agenda!`);
  } catch { showToast('Erro ao salvar roteiro.', 'error'); }
  finally { btn.disabled = false; btn.textContent = '💾 Salvar Tudo na Agenda'; }
}
// ================= LISTA DE ESPERA / CHAMADOS =================
function atualizarBadgeEspera() {
  const badge = document.getElementById('nav-espera-badge');
  if (!badge) return;
  const qtd = espera.filter(x => x.status === 'Aguardando').length;
  badge.textContent = qtd;
  badge.style.display = qtd > 0 ? 'inline-block' : 'none';
}

function resetEsperaForm() {
  const form = document.getElementById('espera-form');
  if (form) form.reset();
  document.getElementById('esp-edit-id').value = '';
  document.getElementById('esp-cli-id').value = '';
  document.getElementById('esp-cli-busca').value = '';
  document.getElementById('esp-cli-resultados').classList.remove('open');
  document.getElementById('esp-data').value = todayIso();
  document.getElementById('esp-servico').value = 'Afiação de Tesouras';
  document.getElementById('esp-prioridade').value = 'Normal';
  document.getElementById('esp-form-title').textContent = '⏳ Adicionar à Lista de Espera';
  document.getElementById('esp-submit-btn').textContent = '⏳ Salvar na Lista de Espera';
}

function buscarClientesEspera() {
  const qRaw = document.getElementById('esp-cli-busca').value.trim();
  const box = document.getElementById('esp-cli-resultados');
  if (!qRaw) { box.classList.remove('open'); box.innerHTML = ''; return; }
  const enc = filtrarClientesRapido(qRaw);
  box.innerHTML = !enc.length
    ? `<div class="cli-result-item" onclick="usarTermoBuscaEspera()"><span class="cli-result-name" style="color:#9a3412;">🆕 Usar "${escapeHtml(qRaw)}"</span><span class="cli-result-meta">Ainda não cadastrado — preencher manualmente</span></div>`
    : enc.map(c => `<div class="cli-result-item" onclick="selecionarClienteEspera('${c.id}')"><span class="cli-result-name">${escapeHtml(c.nome)||'(Sem nome)'}</span><span class="cli-result-meta">${escapeHtml([c.telefone,c.cidade,c.estado].filter(Boolean).join(' • '))}</span></div>`).join('');
  box.classList.add('open');
}

function usarTermoBuscaEspera() {
  document.getElementById('esp-cli-nome').value = document.getElementById('esp-cli-busca').value.trim();
  document.getElementById('esp-cli-resultados').classList.remove('open');
  document.getElementById('esp-cidade').focus();
}

function selecionarClienteEspera(id) {
  const c = clientes.find(x => x.id === id); if (!c) return;
  document.getElementById('esp-cli-id').value = c.id;
  document.getElementById('esp-cli-nome').value = c.nome || '';
  document.getElementById('esp-cidade').value = c.cidade || '';
  document.getElementById('esp-estado').value = c.estado || '';
  document.getElementById('esp-tel').value = c.telefone || '';
  document.getElementById('esp-cli-busca').value = '';
  document.getElementById('esp-cli-resultados').classList.remove('open');
}

function handleSaveEspera(e) {
  e.preventDefault(); if (!currentUser) return;
  const editId = document.getElementById('esp-edit-id').value;
  const id = editId || uid();
  const ex = editId ? espera.find(x => x.id === editId) : null;
  const dados = {
    id,
    clienteId: document.getElementById('esp-cli-id').value,
    clienteNome: document.getElementById('esp-cli-nome').value.trim(),
    cidade: titleCaseBr(document.getElementById('esp-cidade').value.trim()),
    estado: document.getElementById('esp-estado').value.trim().toUpperCase(),
    telefone: document.getElementById('esp-tel').value.trim(),
    servico: document.getElementById('esp-servico').value,
    prioridade: document.getElementById('esp-prioridade').value,
    data: document.getElementById('esp-data').value || todayIso(),
    observacao: document.getElementById('esp-obs').value.trim(),
    status: ex?.status || 'Aguardando',
    criadoEm: ex?.criadoEm || Date.now()
  };
  userRef().collection('espera').doc(id).set(dados).catch(() => showToast('Erro ao salvar na espera.', 'error'));
  showToast(navigator.onLine ? (editId ? 'Registro atualizado!' : 'Cliente salvo na lista de espera!') : 'Salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
  resetEsperaForm();
}

function editEspera(id) {
  const x = espera.find(i => i.id === id); if (!x) return;
  document.getElementById('esp-edit-id').value = x.id;
  document.getElementById('esp-cli-id').value = x.clienteId || '';
  document.getElementById('esp-cli-nome').value = x.clienteNome || '';
  document.getElementById('esp-cidade').value = x.cidade || '';
  document.getElementById('esp-estado').value = x.estado || '';
  document.getElementById('esp-tel').value = x.telefone || '';
  document.getElementById('esp-servico').value = x.servico || 'Afiação de Tesouras';
  document.getElementById('esp-prioridade').value = x.prioridade || 'Normal';
  document.getElementById('esp-data').value = x.data || todayIso();
  document.getElementById('esp-obs').value = x.observacao || '';
  document.getElementById('esp-form-title').textContent = 'Editar Lista de Espera';
  document.getElementById('esp-submit-btn').textContent = '💾 Atualizar Registro';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function toggleStatusEspera(id) {
  const x = espera.find(i => i.id === id); if (!x) return;
  const novoStatus = x.status === 'Resolvido' ? 'Aguardando' : 'Resolvido';
  userRef().collection('espera').doc(id).set({ ...x, status: novoStatus }).catch(() => showToast('Erro ao atualizar.', 'error'));
  showToast(novoStatus === 'Resolvido' ? 'Marcado como resolvido!' : 'Voltou para aguardando.');
}

function deleteEspera(id) {
  if (!confirm('Remover este cliente da lista de espera?')) return;
  userRef().collection('espera').doc(id).delete().catch(() => showToast('Erro ao excluir.', 'error'));
  showToast('Removido da lista de espera.');
}

function abrirWhatsAppEspera(id) {
  const x = espera.find(i => i.id === id); if (!x) return;
  const nome = (x.clienteNome || '').split(' ')[0] || 'tudo bem';
  const loc = x.cidade ? ` em ${x.cidade}` : '';
  const ass = empresa.nome ? `\n_${empresa.nome}_` : '';
  abrirWhatsApp(x.telefone, `Olá ${nome}, tudo bem? Estou organizando minha rota${loc} e lembrei que você tinha me chamado para ${x.servico}. Podemos combinar um horário?${ass}`);
}

function agendarDaEspera(id) {
  const x = espera.find(i => i.id === id); if (!x) return;
  const cli = (x.clienteId && clientes.find(c => c.id === x.clienteId)) || encontrarClienteCorrespondente(x.clienteNome, '', x.telefone);
  switchTab('agenda');
  abrirModalAgenda(agDiaSel, '09:00');
  document.getElementById('ag-espera-id').value = x.id;
  agClienteTravadoId = cli ? cli.id : '';
  document.getElementById('ag-cli-id').value = cli?.id || '';
  document.getElementById('ag-cli-nome').value = x.clienteNome || '';
  document.getElementById('ag-cli-tel').value = x.telefone || cli?.telefone || '';
  document.getElementById('ag-cli-end').value = cli ? formatarEnderecoCompletoCli(cli) : [x.cidade, x.estado].filter(Boolean).join(' - ');
  document.getElementById('ag-servico').value = x.servico || 'Afiação de Tesouras';
  document.getElementById('ag-obs').value = x.observacao || '';
  verificarClienteExistenteAgenda();
  showToast('Escolha o dia/horário e salve — ele sairá da espera sozinho!');
}

function gerarOsDaEspera(id) {
  const x = espera.find(i => i.id === id); if (!x) return;
  switchTab('os'); resetOsForm();
  const cli = (x.clienteId && clientes.find(c => c.id === x.clienteId)) || encontrarClienteCorrespondente(x.clienteNome, '', x.telefone);
  if (cli) aplicarClienteNaOs(cli.id);
  else {
    document.getElementById('os-cli-nome').value = x.clienteNome || '';
    document.getElementById('os-cli-telefone').value = x.telefone || '';
    document.getElementById('os-cli-cidade').value = x.cidade || '';
    document.getElementById('os-cli-estado').value = x.estado || '';
    verificarClienteExistenteOs();
  }
  document.getElementById('os-obs').value = x.observacao || '';
  osItens = x.servico === 'Afiação + Venda'
    ? [{ id:uid(), produto:'Afiação de Tesouras', qtd:1, valorUnit:'' }, { id:uid(), produto:'Vendas de Tesouras', qtd:1, valorUnit:'' }]
    : [{ id:uid(), produto: OPCOES_SERVICO.includes(x.servico) ? x.servico : OPCOES_SERVICO[0], qtd:1, valorUnit:'' }];
  renderOsItens(); window.scrollTo({ top: 0, behavior: 'smooth' });
  showToast('Dados trazidos da Lista de Espera!');
}

function selecionarCidadeEspera(cityKey) {
  espCidadeFiltro = cityKey;
  renderEspera();
}

function renderEspera() {
  atualizarBadgeEspera();
  const aguardando = espera.filter(x => x.status === 'Aguardando');
  const urgentes = aguardando.filter(x => x.prioridade === 'Urgente');
  const cidadesMap = new Map();
  aguardando.forEach(x => {
    const raw = String(x.cidade || 'Sem cidade').trim();
    const norm = normText(raw);
    if (!cidadesMap.has(norm)) cidadesMap.set(norm, { norm, label: titleCaseBr(raw), count: 0 });
    cidadesMap.get(norm).count++;
  });
  const cidadesLista = Array.from(cidadesMap.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  if (espCidadeFiltro && !cidadesMap.has(espCidadeFiltro)) espCidadeFiltro = '';

  document.getElementById('esp-kpi-aguardando').textContent = aguardando.length;
  document.getElementById('esp-kpi-aguardando-sub').textContent = `${espera.length} registro(s) no total`;
  document.getElementById('esp-kpi-cidades').textContent = cidadesLista.length;
  document.getElementById('esp-kpi-urgentes').textContent = urgentes.length;

  const chipsEl = document.getElementById('esp-cidades-chips');
  if (cidadesLista.length) {
    chipsEl.innerHTML = `<button type="button" class="espera-chip ${!espCidadeFiltro ? 'active' : ''}" data-city="" onclick="selecionarCidadeEspera(this.dataset.city)">Todas (${aguardando.length})</button>` +
      cidadesLista.map(c => `<button type="button" class="espera-chip ${espCidadeFiltro === c.norm ? 'active' : ''}" data-city="${escapeHtml(c.norm)}" onclick="selecionarCidadeEspera(this.dataset.city)">📍 ${escapeHtml(c.label)} (${c.count})</button>`).join('');
  } else chipsEl.innerHTML = '';

  const sf = document.getElementById('esp-filter-status').value;
  const q = normText(document.getElementById('esp-search').value);
  const ordemStatus = { 'Aguardando': 0, 'Agendado': 1, 'Resolvido': 2 };

  const filtrados = espera.filter(x => {
    if (sf && x.status !== sf) return false;
    if (espCidadeFiltro && normText(x.cidade || 'Sem cidade') !== espCidadeFiltro) return false;
    if (q && !normText([x.clienteNome, x.cidade, x.estado, x.telefone, x.servico, x.observacao].join(' ')).includes(q)) return false;
    return true;
  }).sort((a, b) => {
    const ds = (ordemStatus[a.status] ?? 9) - (ordemStatus[b.status] ?? 9);
    if (ds !== 0) return ds;
    const dp = (b.prioridade === 'Urgente' ? 1 : 0) - (a.prioridade === 'Urgente' ? 1 : 0);
    if (dp !== 0) return dp;
    return (a.data || '').localeCompare(b.data || '');
  });

  document.getElementById('esp-count-label').textContent = `${filtrados.length} cliente(s) exibido(s)${espCidadeFiltro ? ' nesta cidade' : ''}`;
  const listaEl = document.getElementById('esp-lista');
  if (!filtrados.length) {
    listaEl.innerHTML = `<div class="empty-state" style="padding:1.25rem; background:#f8fafc; border:1px dashed var(--border);">Nenhum cliente encontrado nesta fila.</div>`;
    return;
  }

  listaEl.innerHTML = filtrados.map(x => {
    const isUrg = x.prioridade === 'Urgente' && x.status === 'Aguardando';
    const cls = x.status === 'Resolvido' ? 'resolvido' : (x.status === 'Agendado' ? 'agendado' : (isUrg ? 'urgente' : ''));
    const dias = diasDesde(x.data);
    const esperaTxt = dias === null ? '' : (dias === 0 ? 'Chamou hoje' : `Há ${dias}d esperando`);
    const badgeEsperaCls = dias >= 15 ? 'badge-cancelado' : (dias >= 7 ? 'badge-sem-nf' : 'badge-agendado');
    const stBadgeCls = x.status === 'Resolvido' ? 'badge-concluida' : (x.status === 'Agendado' ? 'badge-agendado' : 'badge-sem-nf');
    const locTxt = [x.cidade, x.estado].filter(Boolean).join(' - ') || 'Sem cidade';
    const meta = [x.servico, x.telefone, x.observacao].filter(Boolean).join(' • ');
    const hasTel = onlyDigits(x.telefone).length >= 10;
    const cliCad = (x.clienteId && clientes.find(c => c.id === x.clienteId)) || encontrarClienteCorrespondente(x.clienteNome, '', x.telefone);
    const nomeHtml = cliCad
      ? `<span class="cli-name-link" onclick="abrirFichaCliente('${cliCad.id}')" title="Abrir Ficha do Cliente">${escapeHtml(x.clienteNome)}</span>`
      : escapeHtml(x.clienteNome);

    return `<div class="esp-item ${cls}">
      <div class="ag-info">
        <div class="ag-name">
          ${isUrg ? '<span class="badge badge-cancelado">🔥 URGENTE</span>' : ''}
          <strong>${nomeHtml}</strong>
          <span class="badge badge-roxo">📍 ${escapeHtml(locTxt)}</span>
          <span class="badge ${stBadgeCls}">${escapeHtml(x.status)}</span>
          ${(x.status === 'Aguardando' && esperaTxt) ? `<span class="badge ${badgeEsperaCls}">${esperaTxt}</span>` : ''}
        </div>
        ${meta ? `<div class="ag-meta">${escapeHtml(meta)} • Contato: ${formatDateBr(x.data)}</div>` : `<div class="ag-meta">Contato: ${formatDateBr(x.data)}</div>`}
      </div>
      <div class="btn-group">
        ${hasTel ? `<button type="button" class="btn btn-success btn-sm" onclick="abrirWhatsAppEspera('${x.id}')" title="Responder no WhatsApp">💬</button>` : ''}
        ${x.status === 'Aguardando' ? `<button type="button" class="btn btn-primary btn-sm" onclick="agendarDaEspera('${x.id}')">📅 Agendar</button>` : ''}
        <button type="button" class="btn btn-outline btn-sm" onclick="gerarOsDaEspera('${x.id}')">🛠️ OS</button>
        <button type="button" class="btn ${x.status === 'Resolvido' ? 'btn-outline' : 'btn-success'} btn-sm" onclick="toggleStatusEspera('${x.id}')">${x.status === 'Resolvido' ? '↺ Reabrir' : '✓ Resolvido'}</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="editEspera('${x.id}')">✏️</button>
        <button type="button" class="btn btn-danger btn-sm" onclick="deleteEspera('${x.id}')">🗑️</button>
      </div>
    </div>`;
  }).join('');
}

// ================= MAPA RÁPIDO (OSM + CANVAS + PROSPECÇÃO ROXA) =================
function obterRegioesMapa() {
  const { mapId, mapCpf, mapTel, mapNome } = calcularResumoClientes();
  const regioesMap = new Map();

  clientes.forEach(c => {
    const cidRaw = String(c.cidade || '').trim();
    if (!cidRaw) return;
    const key = normText(cidRaw);
    if (!regioesMap.has(key)) {
      regioesMap.set(key, { key, cidade: titleCaseBr(cidRaw), estado: String(c.estado || '').trim().toUpperCase(), clientes: [], ultimaVisita: '', totalGasto: 0 });
    }
    const reg = regioesMap.get(key);
    if (!reg.estado && c.estado) reg.estado = String(c.estado).trim().toUpperCase();

    const st = mapId[c.id] || mapCpf[normalizarCpfCnpjChave(c.cpfCnpj)] || mapTel[normalizarTelefoneChave(c.telefone)] || mapNome[normText(c.nome)];
    const ultimaCli = st?.ultima || '';
    const totalCli = st?.total || 0;
    const diasCli = diasDesde(ultimaCli);
    const corCli = (diasCli !== null && diasCli <= 30) ? 'verde' : ((diasCli !== null && diasCli < 60) ? 'amarelo' : 'vermelho');

    reg.clientes.push({ cliente: c, ultima: ultimaCli, dias: diasCli, cor: corCli, total: totalCli });
    reg.totalGasto += totalCli;
    if (ultimaCli && ultimaCli > reg.ultimaVisita) reg.ultimaVisita = ultimaCli;
  });

  ordens.forEach(o => {
    const cidO = String(o.cliente?.cidade || '').trim();
    if (!cidO || !o.data) return;
    const reg = regioesMap.get(normText(cidO));
    if (reg && o.data > reg.ultimaVisita) reg.ultimaVisita = o.data;
  });

  const lista = Array.from(regioesMap.values()).map(reg => {
    const dias = diasDesde(reg.ultimaVisita);
    const statusCor = (dias !== null && dias <= 30) ? 'verde' : ((dias !== null && dias < 60) ? 'amarelo' : 'vermelho');
    reg.dias = dias;
    reg.statusCor = statusCor;
    reg.clientes.sort((a, b) => (b.dias ?? 9999) - (a.dias ?? 9999) || b.total - a.total);
    return reg;
  });

  return lista.sort((a, b) => (b.dias ?? 9999) - (a.dias ?? 9999) || b.clientes.length - a.clientes.length);
}

function initMapaIfNeeded() {
  if (typeof L === 'undefined') return false;
  if (leafletMap) { leafletMap.invalidateSize(); return true; }
  leafletMap = L.map('mapa-container', { preferCanvas: true }).setView([-28.5, -51.5], 6);
  mapaTileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19
  }).addTo(leafletMap);
  mapaLayerCidades = L.layerGroup().addTo(leafletMap);
  mapaLayerClientes = L.layerGroup().addTo(leafletMap);
  mapaLayerProspects = L.layerGroup().addTo(leafletMap);
  return true;
}

function renderMapaTab(autoSync = false) {
  const regioes = obterRegioesMapa();
  const totalClientesCid = regioes.reduce((s, r) => s + r.clientes.length, 0);
  document.getElementById('mapa-kpi-cidades').textContent = regioes.length;
  document.getElementById('mapa-kpi-clientes').textContent = `${totalClientesCid} cliente(s) com cidade`;
  document.getElementById('mapa-kpi-verde').textContent = regioes.filter(r => r.statusCor === 'verde').length;
  document.getElementById('mapa-kpi-amarelo').textContent = regioes.filter(r => r.statusCor === 'amarelo').length;
  document.getElementById('mapa-kpi-vermelho').textContent = regioes.filter(r => r.statusCor === 'vermelho').length;

  const initOk = initMapaIfNeeded();
  if (!initOk) {
    document.getElementById('mapa-status-bar').textContent = '📴 Mapa indisponível offline. Use a lista lateral para encontrar seus clientes.';
    renderListaLateralMapa();
    return;
  }

  atualizarCamadasEListaMapa();
  if (autoSync && navigator.onLine) mapearNovasCidades(false);
}

function atualizarCamadasEListaMapa() {
  atualizarPinosMapa();
  renderListaLateralMapa();
}

const NOME_ESTADO_POR_UF = {
  AC:'Acre', AL:'Alagoas', AP:'Amapá', AM:'Amazonas', BA:'Bahia', CE:'Ceará',
  DF:'Distrito Federal', ES:'Espírito Santo', GO:'Goiás', MA:'Maranhão', MT:'Mato Grosso',
  MS:'Mato Grosso do Sul', MG:'Minas Gerais', PA:'Pará', PB:'Paraíba', PR:'Paraná',
  PE:'Pernambuco', PI:'Piauí', RJ:'Rio de Janeiro', RN:'Rio Grande do Norte',
  RS:'Rio Grande do Sul', RO:'Rondônia', RR:'Roraima', SC:'Santa Catarina',
  SP:'São Paulo', SE:'Sergipe', TO:'Tocantins'
};
const UF_POR_DDD = {
  '51':'RS','53':'RS','54':'RS','55':'RS',
  '47':'SC','48':'SC','49':'SC',
  '41':'PR','42':'PR','43':'PR','44':'PR','45':'PR','46':'PR',
  '11':'SP','12':'SP','13':'SP','14':'SP','15':'SP','16':'SP','17':'SP','18':'SP','19':'SP',
  '21':'RJ','22':'RJ','24':'RJ','27':'ES','28':'ES',
  '31':'MG','32':'MG','33':'MG','34':'MG','35':'MG','37':'MG','38':'MG'
};
const ALIAS_CIDADES_MAPA = {
  'floripa': { cidade: 'Florianópolis', uf: 'SC' },
  'poa': { cidade: 'Porto Alegre', uf: 'RS' },
  'bg': { cidade: 'Bento Gonçalves', uf: 'RS' },
  'caxias': { cidade: 'Caxias do Sul', uf: 'RS' },
  'capao': { cidade: 'Capão da Canoa', uf: 'RS' },
  'sao sepe': { cidade: 'São Sepé', uf: 'RS' },
  'sao jose': { cidade: 'São José', uf: 'SC' },
  'santo antonio da patrulha': { cidade: 'Santo Antônio da Patrulha', uf: 'RS' },
  'nao-me-toque': { cidade: 'Não-Me-Toque', uf: 'RS' },
  'nao me toque': { cidade: 'Não-Me-Toque', uf: 'RS' },
  'cavhoeirinha': { cidade: 'Cachoeirinha', uf: 'RS' }
};

function inferirUfRegiaoMapa(r) {
  if (r.estado && r.estado.length === 2 && NOME_ESTADO_POR_UF[r.estado.toUpperCase()]) {
    return r.estado.toUpperCase();
  }
  const contagem = {};
  (r.clientes || []).forEach(it => {
    const tk = normalizarTelefoneChave(it.cliente?.telefone);
    const uf = tk ? UF_POR_DDD[tk.slice(0, 2)] : '';
    if (uf) contagem[uf] = (contagem[uf] || 0) + 1;
  });
  const top = Object.entries(contagem).sort((a, b) => b[1] - a[1])[0];
  if (top) return top[0];
  const alias = ALIAS_CIDADES_MAPA[r.key];
  return alias ? alias.uf : '';
}

function coordCacheValidaParaUf(coord, ufEsperada) {
  if (!coord || typeof coord.lat !== 'number' || typeof coord.lng !== 'number') return false;
  if (!coord.uf) return false; // cache antigo (antes da trava por UF/DDD)
  if (ufEsperada && coord.uf !== ufEsperada) return false;
  if (ufEsperada === 'RS' && (coord.lat > -26.8 || coord.lat < -34.0)) return false;
  if (ufEsperada === 'SC' && (coord.lat > -25.8 || coord.lat < -29.6)) return false;
  return true;
}

function escolherMelhorResultadoNominatim(arr, ufEsperada) {
  if (!Array.isArray(arr) || !arr.length) return null;
  const tiposCidade = new Set(['city', 'town', 'municipality', 'village', 'administrative']);
  const scored = arr.map(item => {
    const a = item.address || {};
    const candUf = estadoParaUf(a.state || (a['ISO3166-2-lvl4'] || '').split('-')[1] || '');
    let score = Number(item.importance || 0) * 10;
    if (tiposCidade.has(item.addresstype) || tiposCidade.has(item.type)) score += 25;
    if (ufEsperada) {
      if (candUf === ufEsperada) score += 100;
      else score -= 80;
    } else {
      if (candUf === 'RS') score += 30;
      else if (candUf === 'SC') score += 25;
      else if (candUf === 'PR') score += 10;
    }
    return { item, candUf, score };
  }).sort((a, b) => b.score - a.score);

  const melhor = scored[0];
  if (ufEsperada && melhor.candUf && melhor.candUf !== ufEsperada) return null;
  return melhor;
}

async function limparCacheERemapearMapa() {
  if (mapaGeocodingAtivo) { showToast('Aguarde a busca atual terminar.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Conecte-se à internet para remapear as cidades.', 'error'); return; }
  if (!confirm('Apagar os pinos antigos das cidades e buscar todos novamente usando Estado (UF) / DDD?')) return;
  mapaCidadesCache = {};
  localStorage.removeItem(MAPA_CACHE_KEY);
  if (currentUser) {
    try { await userRef().collection('config').doc('mapa_cidades').set({}); } catch {}
  }
  atualizarCamadasEListaMapa();
  mapearNovasCidades(true);
}

async function mapearNovasCidades(manual = false) {
  if (mapaGeocodingAtivo) return;
  if (!navigator.onLine) { if (manual) showToast('Sem internet para localizar novas cidades.', 'error'); return; }
  const regioes = obterRegioesMapa();
  const faltantes = regioes.filter(r => !coordCacheValidaParaUf(mapaCidadesCache[r.key], inferirUfRegiaoMapa(r)));
  const stBar = document.getElementById('mapa-status-bar'), btn = document.getElementById('btn-mapa-sync');

  if (!faltantes.length) {
    if (stBar && !mapaRegiaoSelecionada && !mapaProspects.length) {
      stBar.textContent = `✅ Todas as ${regioes.length} região(ões) validadas no mapa.`;
    }
    if (manual) showToast('Todas as cidades já estão mapeadas no estado certo!');
    return;
  }

  mapaGeocodingAtivo = true;
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Mapeando...'; }

  let achou = false;
  for (let i = 0; i < faltantes.length; i++) {
    const r = faltantes[i];
    const ufEsp = inferirUfRegiaoMapa(r);
    const alias = ALIAS_CIDADES_MAPA[r.key];
    const cidBusca = (alias && (!ufEsp || alias.uf === ufEsp)) ? alias.cidade : r.cidade;
    if (stBar) stBar.textContent = `⏳ Localizando cidade (${i + 1}/${faltantes.length}): ${cidBusca}${ufEsp ? ` - ${ufEsp}` : ''}...`;

    let melhor = null;
    try {
      if (ufEsp && NOME_ESTADO_POR_UF[ufEsp]) {
        const res1 = await fetchComTimeout(`https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&countrycodes=br&city=${encodeURIComponent(cidBusca)}&state=${encodeURIComponent(NOME_ESTADO_POR_UF[ufEsp])}`, {}, 8000);
        if (res1.ok) melhor = escolherMelhorResultadoNominatim(await res1.json(), ufEsp);
      }
      if (!melhor) {
        const q = [cidBusca, ufEsp ? NOME_ESTADO_POR_UF[ufEsp] : '', 'Brasil'].filter(Boolean).join(', ');
        const res2 = await fetchComTimeout(`https://nominatim.openstreetmap.org/search?format=json&limit=6&addressdetails=1&countrycodes=br&q=${encodeURIComponent(q)}`, {}, 8000);
        if (res2.ok) melhor = escolherMelhorResultadoNominatim(await res2.json(), ufEsp);
      }
      if (melhor) {
        const ufFinal = melhor.candUf || ufEsp || '';
        mapaCidadesCache[r.key] = {
          lat: parseFloat(melhor.item.lat),
          lng: parseFloat(melhor.item.lon),
          label: ufFinal ? `${cidBusca} - ${ufFinal}` : cidBusca,
          uf: ufFinal
        };
        achou = true;
        if ((i + 1) % 4 === 0) atualizarPinosMapa();
      } else {
        delete mapaCidadesCache[r.key];
      }
    } catch {}
    if (i < faltantes.length - 1) await new Promise(res => setTimeout(res, 1100));
  }

  if (achou) {
    localStorage.setItem(MAPA_CACHE_KEY, JSON.stringify(mapaCidadesCache));
    if (currentUser) userRef().collection('config').doc('mapa_cidades').set(mapaCidadesCache).catch(() => {});
    atualizarCamadasEListaMapa();
  }
  if (stBar) stBar.textContent = `✅ Mapa atualizado (${Object.keys(mapaCidadesCache).length} cidade(s) validadas por UF/DDD).`;
  if (btn) { btn.disabled = false; btn.textContent = '🔄 Mapear Cidades Novas'; }
  mapaGeocodingAtivo = false;
}
function atualizarPinosMapa() {
  if (!leafletMap || !mapaLayerCidades || !mapaLayerClientes || !mapaLayerProspects) return;
  mapaLayerCidades.clearLayers();
  mapaLayerClientes.clearLayers();
  mapaLayerProspects.clearLayers();
  mapaClienteMarkers = {};
  mapaProspectMarkers = {};

  const filtroTempo = document.getElementById('mapa-filtro-tempo').value;
  const filtroCamada = document.getElementById('mapa-filtro-camada').value;
  const buscaQ = normText(document.getElementById('mapa-busca').value);
  const regioes = obterRegioesMapa();
  const coresHex = { verde: '#16a34a', amarelo: '#d97706', vermelho: '#dc2626', roxo: '#9333ea' };
  const bounds = [];

  if (filtroCamada !== 'prospects') {
    regioes.forEach(r => {
      if (filtroTempo && r.statusCor !== filtroTempo) return;
      const coord = mapaCidadesCache[r.key];
      if (!coord) return;
      bounds.push([coord.lat, coord.lng]);

      if (mapaRegiaoSelecionada && mapaRegiaoSelecionada === r.key) return;

      const cor = coresHex[r.statusCor] || '#dc2626';
      const raio = Math.min(24, 11 + Math.sqrt(r.clientes.length) * 2.5);
      const diasTxt = r.dias === null ? 'Sem OS' : (r.dias === 0 ? 'Hoje' : `há ${r.dias}d`);

      const marker = L.circleMarker([coord.lat, coord.lng], {
        radius: raio, color: '#000', weight: 2, fillColor: cor, fillOpacity: mapaRegiaoSelecionada ? 0.4 : 0.85
      }).addTo(mapaLayerCidades);

      marker.bindTooltip(`${r.cidade} (${r.clientes.length}) • ${diasTxt}`, { direction: 'top', className: 'mapa-pin-label' });
      marker.on('click', () => selecionarRegiaoMapa(r.key, true));
    });
  }

  if (filtroCamada !== 'prospects') {
    const cliParaPlotar = [];
    if (buscaQ) {
      regioes.forEach(r => {
        r.clientes.forEach(item => {
          const c = item.cliente;
          if (filtroTempo && item.cor !== filtroTempo) return;
          if (normText([c.nome, c.cidade, c.endereco, c.instagram, c.telefone].join(' ')).includes(buscaQ)) cliParaPlotar.push(item);
        });
      });
    } else if (mapaRegiaoSelecionada) {
      const reg = regioes.find(x => x.key === mapaRegiaoSelecionada);
      if (reg) reg.clientes.forEach(item => { if (!filtroTempo || item.cor === filtroTempo) cliParaPlotar.push(item); });
    } else {
      regioes.forEach(r => {
        r.clientes.forEach(item => {
          if (typeof item.cliente.lat === 'number' && typeof item.cliente.lng === 'number') {
            if (!filtroTempo || item.cor === filtroTempo) cliParaPlotar.push(item);
          }
        });
      });
    }

    cliParaPlotar.forEach(({ cliente: c, dias, cor, total }) => {
      if (typeof c.lat !== 'number' || typeof c.lng !== 'number') return;
      const hex = coresHex[cor] || '#dc2626';
      const cm = L.circleMarker([c.lat, c.lng], {
        radius: mapaRegiaoSelecionada || buscaQ ? 8 : 6,
        color: '#ffffff', weight: 2, fillColor: hex, fillOpacity: 0.96
      }).addTo(mapaLayerClientes);

      const ultTxt = dias === null ? 'Sem OS' : (dias === 0 ? 'Hoje' : `há ${dias}d`);
      const corEmoji = cor === 'verde' ? '🟢' : (cor === 'amarelo' ? '🟡' : '🔴');
      cm.bindTooltip(`${corEmoji} ${c.nome || 'Cliente'} (${ultTxt})`, { direction: 'top', className: 'mapa-pin-label' });
      cm.bindPopup(`
        <strong>${corEmoji} ${escapeHtml(c.nome || 'Cliente')}</strong><br>
        ${escapeHtml([c.endereco, c.cidade].filter(Boolean).join(' - ') || 'Sem endereço')}<br>
        Última: <strong>${ultTxt}</strong> • Total: <strong>${formatMoney(total)}</strong>
        <div style="margin-top:6px; display:flex; gap:4px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" onclick="abrirFichaCliente('${c.id}')">👤 Ficha</button>
          <button class="btn btn-success btn-sm" onclick="abrirWhatsAppCliente('${c.id}')">💬 Whats</button>
          <button class="btn btn-outline btn-sm" onclick="abrirGpsCliente('${c.id}')">📍 GPS</button>
	  <button class="btn ${mapaRotaSel.includes('cli:' + c.id) ? 'btn-success' : 'btn-outline'} btn-sm" onclick="toggleRotaPopupMapa('cli:${c.id}', this)">${mapaRotaSel.includes('cli:' + c.id) ? '✓ Na Rota' : '+ Rota'}</button>
          <button class="btn btn-primary btn-sm" onclick="gerarOsDoMapa('${c.id}')">🛠️ OS</button>
        </div>
      `);
      cm.on('click', () => destacarItemLateral(`cli-${c.id}`));
      mapaClienteMarkers[c.id] = cm;
    });
  }

  if (filtroCamada !== 'clientes' && mapaProspects.length) {
    mapaProspects.forEach(p => {
      if (buscaQ && !normText([p.nome, p.tipoLabel, p.endereco, p.cidade].join(' ')).includes(buscaQ)) return;
      const pm = L.circleMarker([p.lat, p.lng], {
        radius: 8, color: '#ffffff', weight: 2, fillColor: '#9333ea', fillOpacity: 0.94
      }).addTo(mapaLayerProspects);

      pm.bindTooltip(`🟣 ${p.nome} (${p.tipoLabel})`, { direction: 'top', className: 'mapa-pin-label' });
      pm.bindPopup(`
        <strong class="prospect-title">🟣 ${escapeHtml(p.nome)}</strong><br>
        <span style="font-size:11px;">${escapeHtml(p.tipoLabel)} • Ainda não é cliente</span><br>
        ${p.endereco ? `${escapeHtml(p.endereco)}<br>` : ''}
        ${p.telefone ? `📞 ${escapeHtml(p.telefone)}<br>` : ''}
        ${p.instagram ? `${renderInstagramBadge(p.instagram)}<br>` : ''}
        <div style="margin-top:6px; display:flex; gap:4px; flex-wrap:wrap;">
          <button class="btn btn-ai btn-sm" onclick="cadastrarProspectNoSistema('${p.id}', this)">+ Cadastrar Cliente</button>
          <button class="btn btn-outline btn-sm" onclick="abrirBuscaGoogleProspect('${p.id}')">🔎 Tel/Insta</button>
          <button class="btn btn-outline btn-sm" onclick="abrirGpsProspect('${p.id}')">📍 GPS</button>
	  <button class="btn ${mapaRotaSel.includes('pro:' + p.id) ? 'btn-success' : 'btn-outline'} btn-sm" onclick="toggleRotaPopupMapa('pro:${p.id}', this)">${mapaRotaSel.includes('pro:' + p.id) ? '✓ Na Rota' : '+ Rota'}</button>
        </div>
      `);
      pm.on('click', () => destacarItemLateral(`pro-${p.id}`));
      mapaProspectMarkers[p.id] = pm;
    });
  }

  if (bounds.length && !mapaRegiaoSelecionada && !buscaQ && !mapaProspects.length) {
    leafletMap.fitBounds(bounds, { padding: [30, 30], maxZoom: 11 });
  }
}

function selecionarRegiaoMapa(cityKey, darZoom = true) {
  mapaRegiaoSelecionada = cityKey;
  mapaPinAtivoId = '';
  document.getElementById('mapa-busca').value = '';
  const regioes = obterRegioesMapa();
  const r = regioes.find(x => x.key === cityKey);
  if (!r) { voltarVisaoGeralMapa(); return; }

  document.getElementById('btn-mapa-voltar').style.display = 'inline-flex';
  const coord = mapaCidadesCache[r.key];
  if (darZoom && leafletMap && coord) leafletMap.setView([coord.lat, coord.lng], 13);

  atualizarCamadasEListaMapa();

  const semPin = r.clientes.map(x => x.cliente).filter(c => c.endereco && (typeof c.lat !== 'number' || typeof c.lng !== 'number'));
  const stBar = document.getElementById('mapa-status-bar');
  if (semPin.length > 0 && semPin.length <= 8 && navigator.onLine) {
    pincarRuasDaCidade(cityKey, false);
  } else if (semPin.length > 8 && stBar) {
    stBar.textContent = `💡 ${r.cidade}: ${semPin.length} cliente(s) com endereço aguardando marcação — clique em "📍 Localizar Ruas" na lista ao lado.`;
  } else if (stBar) {
    stBar.textContent = `📍 ${r.cidade}: exibindo ${r.clientes.filter(x => typeof x.cliente.lat === 'number').length}/${r.clientes.length} pino(s) no mapa.`;
  }
}

function voltarVisaoGeralMapa() {
  mapaRegiaoSelecionada = '';
  mapaPinAtivoId = '';
  document.getElementById('mapa-busca').value = '';
  document.getElementById('btn-mapa-voltar').style.display = 'none';
  document.getElementById('mapa-status-bar').textContent = '';
  atualizarCamadasEListaMapa();
  if (leafletMap) {
    const regioes = obterRegioesMapa();
    const bounds = regioes.map(r => mapaCidadesCache[r.key]).filter(Boolean).map(co => [co.lat, co.lng]);
    if (bounds.length) leafletMap.fitBounds(bounds, { padding: [30, 30], maxZoom: 11 });
  }
}

function destacarItemLateral(domId) {
  mapaPinAtivoId = domId;
  document.querySelectorAll('.mapa-side-item.ativo').forEach(el => el.classList.remove('ativo'));
  const el = document.getElementById(`side-item-${domId}`);
  if (el) { el.classList.add('ativo'); el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
}

function renderCardClienteLateral(item) {
  const { cliente: c, ultima, dias, cor, total } = item;
  const badgeCor = cor === 'verde' ? 'badge-concluida' : (cor === 'amarelo' ? 'badge-agendado' : 'badge-sem-nf');
  const ultTxt = dias === null ? 'Sem OS' : (dias === 0 ? 'Hoje' : `${formatDateBr(ultima)} (há ${dias}d)`);
  const endTxt = [c.endereco, c.cidade, c.estado].filter(Boolean).join(', ');
  const hasTel = onlyDigits(c.telefone).length >= 10;
  const temPin = typeof c.lat === 'number' && typeof c.lng === 'number';
  const ativoCls = mapaPinAtivoId === `cli-${c.id}` ? 'ativo' : '';
  const chave = `cli:${c.id}`;
  const idxRota = mapaRotaSel.indexOf(chave);
  const naRota = idxRota !== -1;

  return `<div id="side-item-cli-${c.id}" class="mapa-side-item ${cor} ${ativoCls} ${naRota ? 'na-rota' : ''}">
    <div class="mapa-side-row">
      <div style="display:flex; align-items:flex-start; gap:6px; min-width:0;">
        <label class="mapa-rota-check-wrap" title="Marcar para montar rota no Google Maps">
          <input type="checkbox" ${naRota ? 'checked' : ''} onchange="toggleItemRotaMapa('${chave}')" />
          ${naRota ? `<span class="mapa-rota-ordem-badge">${idxRota + 1}</span>` : ''}
        </label>
        <div style="min-width:0;">
          <strong class="cli-name-link" onclick="abrirFichaCliente('${c.id}')" title="Abrir Ficha do Cliente">${escapeHtml(c.nome) || '(Sem nome)'}</strong>
          ${(c.instagram || c.instagramPessoal) ? `<div>${renderInstagramBadge(c.instagram, c.instagramPessoal)}</div>` : ''}
        </div>
      </div>
      <span class="badge ${badgeCor}">${ultTxt}</span>
    </div>
    <div class="mapa-side-addr">📍 ${escapeHtml(endTxt || 'Sem endereço cadastrado')}${!temPin && c.endereco ? ' • <em>(toque em 🎯 para pinçar)</em>' : ''}</div>
    <div class="mapa-side-row" style="align-items:center; margin-top:2px;">
      <strong style="font-size:11px;">Total: ${formatMoney(total)}</strong>
      <div class="btn-group">
        ${(temPin || c.endereco) ? `<button type="button" class="btn btn-outline btn-sm" onclick="focarOuPincarClienteMapa('${c.id}')" title="${temPin ? 'Ver pino no mapa' : 'Localizar endereço no mapa'}">🎯</button>` : `<button type="button" class="btn btn-outline btn-sm" onclick="editarCliDoMapa('${c.id}')" title="Adicionar endereço">✏️</button>`}
        <button type="button" class="btn btn-primary btn-sm" onclick="abrirFichaCliente('${c.id}')" title="Ficha">👤</button>
        ${hasTel ? `<button type="button" class="btn btn-success btn-sm" onclick="abrirWhatsAppCliente('${c.id}')" title="WhatsApp">💬</button>` : ''}
        <button type="button" class="btn btn-outline btn-sm" onclick="abrirGpsCliente('${c.id}')" title="Google Maps">GPS</button>
        <button type="button" class="btn btn-primary btn-sm" onclick="gerarOsDoMapa('${c.id}')" title="Nova OS">🛠️ OS</button>
      </div>
    </div>
  </div>`;
}

function renderCardProspectLateral(p) {
  const ativoCls = mapaPinAtivoId === `pro-${p.id}` ? 'ativo' : '';
  const chave = `pro:${p.id}`;
  const idxRota = mapaRotaSel.indexOf(chave);
  const naRota = idxRota !== -1;

  return `<div id="side-item-pro-${p.id}" class="mapa-side-item roxo ${ativoCls} ${naRota ? 'na-rota' : ''}">
    <div class="mapa-side-row">
      <div style="display:flex; align-items:flex-start; gap:6px; min-width:0;">
        <label class="mapa-rota-check-wrap" title="Marcar para montar rota no Google Maps">
          <input type="checkbox" ${naRota ? 'checked' : ''} onchange="toggleItemRotaMapa('${chave}')" />
          ${naRota ? `<span class="mapa-rota-ordem-badge">${idxRota + 1}</span>` : ''}
        </label>
        <div style="min-width:0;">
          <strong class="prospect-title">🟣 ${escapeHtml(p.nome)}</strong>
          ${p.instagram ? `<div>${renderInstagramBadge(p.instagram)}</div>` : ''}
        </div>
      </div>
      <span class="badge badge-roxo">${escapeHtml(p.tipoLabel)}</span>
    </div>
    <div class="mapa-side-addr">📍 ${escapeHtml(p.endereco || p.cidade || 'Localizado no mapa')}${p.telefone ? ` • 📞 ${escapeHtml(p.telefone)}` : ''}</div>
    <div class="mapa-side-row" style="justify-content:flex-end; margin-top:2px;">
      <div class="btn-group">
        <button type="button" class="btn btn-outline btn-sm" onclick="focarProspectMapa('${p.id}')" title="Ver pino roxo no mapa">🎯</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="abrirBuscaGoogleProspect('${p.id}')" title="Buscar telefone e Instagram no Google">🔎 Tel/Insta</button>
        <button type="button" class="btn btn-outline btn-sm" onclick="abrirGpsProspect('${p.id}')" title="Abrir no GPS">GPS</button>
        <button type="button" class="btn btn-ai btn-sm" onclick="cadastrarProspectNoSistema('${p.id}', this)">+ Cadastrar</button>
      </div>
    </div>
  </div>`;
}

function renderListaLateralMapa() {
  renderBarraRotaMapa();

  const tituloEl = document.getElementById('mapa-side-titulo');
  const subEl = document.getElementById('mapa-side-sub');
  const acoesEl = document.getElementById('mapa-side-acoes');
  const listaEl = document.getElementById('mapa-side-lista');

  const buscaQ = normText(document.getElementById('mapa-busca').value);
  const filtroTempo = document.getElementById('mapa-filtro-tempo').value;
  const filtroCamada = document.getElementById('mapa-filtro-camada').value;
  const regioes = obterRegioesMapa();

  if (buscaQ) {
    const cliEnc = [];
    if (filtroCamada !== 'prospects') {
      regioes.forEach(r => r.clientes.forEach(item => {
        if (filtroTempo && item.cor !== filtroTempo) return;
        const c = item.cliente;
        if (normText([c.nome, c.cidade, c.endereco, c.instagram, c.telefone].join(' ')).includes(buscaQ)) cliEnc.push(item);
      }));
    }
    const proEnc = (filtroCamada !== 'clientes')
      ? mapaProspects.filter(p => normText([p.nome, p.tipoLabel, p.endereco, p.cidade].join(' ')).includes(buscaQ))
      : [];

    tituloEl.textContent = `🔍 Busca: "${document.getElementById('mapa-busca').value.trim()}"`;
    subEl.textContent = `${cliEnc.length} cliente(s) • ${proEnc.length} novo(s) 🟣`;
    acoesEl.innerHTML = '';

    const html = [
      ...cliEnc.slice(0, 50).map(renderCardClienteLateral),
      ...proEnc.slice(0, 50).map(renderCardProspectLateral)
    ].join('');
    listaEl.innerHTML = html || `<div class="empty-state">Nenhum resultado encontrado para essa busca.</div>`;
    return;
  }

  if (mapaRegiaoSelecionada) {
    const r = regioes.find(x => x.key === mapaRegiaoSelecionada);
    if (!r) { voltarVisaoGeralMapa(); return; }
    const cliFiltrados = (filtroCamada === 'prospects') ? [] : r.clientes.filter(item => !filtroTempo || item.cor === filtroTempo);
    const prosFiltrados = (filtroCamada === 'clientes') ? [] : mapaProspects;
    const diasTxt = r.dias === null ? 'Nenhuma OS ainda' : (r.dias === 0 ? 'Visitada hoje' : `Última visita há ${r.dias}d`);

    tituloEl.textContent = `📍 ${r.cidade}${r.estado ? ` - ${r.estado}` : ''}`;
    subEl.textContent = `${cliFiltrados.length} cliente(s) • ${diasTxt}${prosFiltrados.length ? ` • ${prosFiltrados.length} novo(s) 🟣` : ''}`;
    acoesEl.innerHTML = `
      <button type="button" class="btn btn-ai btn-sm" onclick="abrirCampanhaDaCidade('${escapeHtml(r.key)}')">📢 Campanha</button>
      <button type="button" id="btn-pincar-ruas" class="btn btn-outline btn-sm" onclick="pincarRuasDaCidade('${escapeHtml(r.key)}', true)">📍 Localizar Ruas</button>
    `;

    const html = [
      ...cliFiltrados.slice(0, 70).map(renderCardClienteLateral),
      ...prosFiltrados.slice(0, 70).map(renderCardProspectLateral)
    ].join('');
    listaEl.innerHTML = html || `<div class="empty-state">Nenhum item para exibir com o filtro atual.</div>`;
    return;
  }

  if (filtroCamada === 'prospects') {
    tituloEl.textContent = `🟣 Novos Locais na Área (${mapaProspects.length})`;
    subEl.textContent = mapaProspects.length ? 'Toque em + Cadastrar para salvar no sistema' : 'Use o botão "🟣 Buscar Novos nesta Área" acima';
    acoesEl.innerHTML = '';
    listaEl.innerHTML = mapaProspects.length ? mapaProspects.slice(0, 80).map(renderCardProspectLateral).join('') : `<div class="empty-state">Dê zoom numa cidade e clique em <strong>🟣 Buscar Novos nesta Área</strong>.</div>`;
    return;
  }

  const regsFiltradas = regioes.filter(r => !filtroTempo || r.statusCor === filtroTempo);
  const prosGeral = (filtroCamada === 'tudo') ? mapaProspects : [];

  tituloEl.textContent = `Regiões Cadastradas (${regsFiltradas.length})`;
  subEl.textContent = prosGeral.length
    ? `${regsFiltradas.length} cidade(s) • ${prosGeral.length} novo(s) local(is) 🟣 encontrado(s)`
    : 'Clique numa cidade para detalhar clientes e ruas';
  acoesEl.innerHTML = '';

  const htmlCidades = regsFiltradas.map(r => {
    const diasTxt = r.dias === null ? 'Sem OS' : (r.dias === 0 ? 'Hoje' : `há ${r.dias}d`);
    const badgeCor = r.statusCor === 'verde' ? 'badge-concluida' : (r.statusCor === 'amarelo' ? 'badge-agendado' : 'badge-sem-nf');
    return `<div class="mapa-side-item ${r.statusCor} clickable" onclick="selecionarRegiaoMapa('${escapeHtml(r.key)}', true)">
      <div class="mapa-side-row">
        <strong>📍 ${escapeHtml(r.cidade)}${r.estado ? ` - ${escapeHtml(r.estado)}` : ''}</strong>
        <span class="badge ${badgeCor}">${diasTxt}</span>
      </div>
      <div class="mapa-side-row" style="font-size:11px; color:var(--muted);">
        <span>${r.clientes.length} cliente(s)</span>
        <strong>${formatMoney(r.totalGasto)}</strong>
      </div>
    </div>`;
  }).join('');

  const htmlPros = prosGeral.slice(0, 60).map(renderCardProspectLateral).join('');
  listaEl.innerHTML = (htmlPros + htmlCidades) || `<div class="empty-state">Nenhuma região ou cliente com cidade cadastrada.</div>`;
}

function obterItemRotaMapa(chave) {
  const [tipo, id] = String(chave || '').split(':');
  if (tipo === 'cli') {
    const c = clientes.find(x => x.id === id);
    if (!c) return null;
    const temCoord = typeof c.lat === 'number' && typeof c.lng === 'number';
    const query = temCoord
      ? `${c.lat.toFixed(6)},${c.lng.toFixed(6)}`
      : ([c.endereco, c.cidade, c.estado].filter(Boolean).join(', ') || c.nome || '');
    if (!query) return null;
    return { chave, tipo, id, nome: c.nome || 'Cliente', query, lat: temCoord ? c.lat : null, lng: temCoord ? c.lng : null };
  }
  if (tipo === 'pro') {
    const p = mapaProspects.find(x => x.id === id);
    if (!p) return null;
    return { chave, tipo, id, nome: p.nome || 'Novo Local', query: `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`, lat: p.lat, lng: p.lng };
  }
  return null;
}

function toggleItemRotaMapa(chave) {
  const idx = mapaRotaSel.indexOf(chave);
  if (idx !== -1) mapaRotaSel.splice(idx, 1);
  else mapaRotaSel.push(chave);

  const listaEl = document.getElementById('mapa-side-lista');
  const prevScroll = listaEl ? listaEl.scrollTop : 0;
  renderListaLateralMapa();
  if (listaEl) listaEl.scrollTop = prevScroll;
}

function toggleRotaPopupMapa(chave, btnEl) {
  toggleItemRotaMapa(chave);
  if (!btnEl) return;
  const naRota = mapaRotaSel.includes(chave);
  btnEl.className = `btn ${naRota ? 'btn-success' : 'btn-outline'} btn-sm`;
  btnEl.textContent = naRota ? '✓ Na Rota' : '+ Rota';
}

function limparRotaMapa() {
  mapaRotaSel = [];
  renderListaLateralMapa();
}

function ordenarRotaPorProximidade() {
  const validos = mapaRotaSel.map(obterItemRotaMapa).filter(Boolean);
  const comCoord = validos.filter(it => it.lat !== null && it.lng !== null);
  const semCoord = validos.filter(it => it.lat === null || it.lng === null);
  if (comCoord.length < 2) { showToast('Marque ao menos 2 locais com pino no mapa para ordenar.', 'warn'); return; }

  const ordenados = [comCoord.shift()];
  while (comCoord.length) {
    const ult = ordenados[ordenados.length - 1];
    let melhorIdx = 0, menorDist = Infinity;
    for (let i = 0; i < comCoord.length; i++) {
      const d = distanciaMetros(ult.lat, ult.lng, comCoord[i].lat, comCoord[i].lng);
      if (d < menorDist) { menorDist = d; melhorIdx = i; }
    }
    ordenados.push(comCoord.splice(melhorIdx, 1)[0]);
  }
  mapaRotaSel = [...ordenados, ...semCoord].map(it => it.chave);
  renderListaLateralMapa();
  showToast('⚡ Rota ordenada por proximidade a partir da parada 1!');
}

function montarUrlGoogleMapsRota(itens) {
  if (!itens.length) return '';
  const dest = encodeURIComponent(itens[itens.length - 1].query);
  if (itens.length === 1) {
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`;
  }
  const wp = itens.slice(0, -1).map(it => encodeURIComponent(it.query)).join('|');
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&waypoints=${wp}&travelmode=driving`;
}

function abrirRotaGoogleMaps(inicio = 0, fim = null) {
  const validos = mapaRotaSel.map(obterItemRotaMapa).filter(Boolean);
  if (!validos.length) { showToast('Selecione pelo menos 1 local para montar a rota.', 'warn'); return; }
  const trecho = (fim !== null ? validos.slice(inicio, fim) : validos.slice(inicio)).slice(0, 10);
  const url = montarUrlGoogleMapsRota(trecho);
  if (!url) return;
  window.open(url, '_blank');
}

function renderBarraRotaMapa() {
  const bar = document.getElementById('mapa-rota-bar');
  if (!bar) return;
  const validos = mapaRotaSel.map(obterItemRotaMapa).filter(Boolean);
  mapaRotaSel = validos.map(it => it.chave);

  if (!validos.length) { bar.style.display = 'none'; bar.innerHTML = ''; return; }
  bar.style.display = 'flex';

  const comCoord = validos.filter(it => it.lat !== null && it.lng !== null).length;
  const previewTxt = validos.slice(0, 8).map((it, i) => `${i + 1}.${it.nome.split(/[\s\/\-]/)[0]}`).join(' → ') + (validos.length > 8 ? ' ...' : '');

  let btnsRota = '';
  if (validos.length <= 10) {
    btnsRota = `<button type="button" class="btn btn-success btn-sm" onclick="abrirRotaGoogleMaps(0, ${validos.length})">🧭 Abrir Rota no Maps (${validos.length})</button>`;
  } else {
    const partes = [];
    for (let i = 0; i < validos.length; i += 10) {
      const f = Math.min(i + 10, validos.length);
      partes.push(`<button type="button" class="btn btn-success btn-sm" onclick="abrirRotaGoogleMaps(${i}, ${f})">🧭 Parte ${partes.length + 1} (${i + 1}–${f})</button>`);
    }
    btnsRota = partes.join(' ');
  }

  bar.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
      <strong>🗺️ ${validos.length} selecionado(s) para rota</strong>
      <button type="button" class="btn btn-outline btn-sm" onclick="limparRotaMapa()">✕ Limpar</button>
    </div>
    <div class="mapa-rota-preview" title="${escapeHtml(validos.map((v, i) => `${i + 1}. ${v.nome}`).join('\n'))}">${escapeHtml(previewTxt)}</div>
    <div class="btn-group">
      ${btnsRota}
      ${comCoord >= 2 ? `<button type="button" class="btn btn-outline btn-sm" onclick="ordenarRotaPorProximidade()" title="Reordenar as paradas pelo caminho mais próximo">⚡ Ordenar perto</button>` : ''}
    </div>
    ${validos.length > 10 ? `<div style="font-size:10px; color:var(--warning); font-weight:700;">O Google Maps aceita até 10 paradas por link — dividido em trechos acima.</div>` : ''}
  `;
}

function renderListaMapaBusca() {
  atualizarCamadasEListaMapa();
  const q = normText(document.getElementById('mapa-busca').value);
  if (!q || !leafletMap) return;
  const prim = clientes.find(c => normText([c.nome, c.cidade, c.endereco, c.instagram, c.telefone].join(' ')).includes(q));
  if (prim) {
    if (typeof prim.lat === 'number' && typeof prim.lng === 'number') leafletMap.setView([prim.lat, prim.lng], 14);
    else if (prim.cidade && mapaCidadesCache[normText(prim.cidade)]) {
      const co = mapaCidadesCache[normText(prim.cidade)]; leafletMap.setView([co.lat, co.lng], 12);
    }
  }
}

async function pincarRuasDaCidade(cityKey, manual = false) {
  if (mapaPinandoRuas) return;
  if (!navigator.onLine) { if (manual) showToast('Conecte-se à internet para localizar as ruas.', 'error'); return; }
  const regioes = obterRegioesMapa(), r = regioes.find(x => x.key === cityKey);
  if (!r) return;
  const pendentes = r.clientes.map(x => x.cliente).filter(c => c.endereco && (typeof c.lat !== 'number' || typeof c.lng !== 'number'));
  if (!pendentes.length) {
    if (manual) showToast('Todos os clientes com endereço desta cidade já têm pino no mapa!');
    return;
  }

  mapaPinandoRuas = true;
  const btn = document.getElementById('btn-pincar-ruas'), stBar = document.getElementById('mapa-status-bar');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Localizando...'; }
  const atualizados = [];

  for (let i = 0; i < pendentes.length; i++) {
    if (mapaRegiaoSelecionada !== cityKey) break;
    const c = pendentes[i];
    if (stBar) stBar.textContent = `📍 Localizando endereço (${i + 1}/${pendentes.length}): ${c.nome || c.endereco}...`;
    const q = [c.endereco, c.cidade, c.estado, 'Brasil'].filter(Boolean).join(', ');
    try {
      const res = await fetchComTimeout(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, {}, 8000);
      if (res.ok) {
        const arr = await res.json();
        if (arr && arr[0]) {
          c.lat = parseFloat(arr[0].lat); c.lng = parseFloat(arr[0].lon);
          atualizados.push(c);
          if ((i + 1) % 3 === 0) atualizarPinosMapa();
        }
      }
    } catch {}
    if (i < pendentes.length - 1) await new Promise(res => setTimeout(res, 1100));
  }

  if (atualizados.length) {
    await salvarEmLotesFirestore('clientes', atualizados);
    atualizarCamadasEListaMapa();
    if (manual) showToast(`📍 ${atualizados.length} endereço(s) localizado(s) no mapa!`);
  } else if (manual) {
    showToast('Não foi possível encontrar os endereços exatos dessas ruas.', 'warn');
  }
  if (stBar) stBar.textContent = `✅ ${r.cidade}: ${r.clientes.filter(x => typeof x.cliente.lat === 'number').length}/${r.clientes.length} pino(s) marcado(s) no mapa.`;
  if (btn) { btn.disabled = false; btn.textContent = '📍 Localizar Ruas'; }
  mapaPinandoRuas = false;
}

async function focarOuPincarClienteMapa(cliId) {
  const c = clientes.find(x => x.id === cliId); if (!c || !leafletMap) return;
  destacarItemLateral(`cli-${c.id}`);
  if (typeof c.lat === 'number' && typeof c.lng === 'number') {
    leafletMap.setView([c.lat, c.lng], 16);
    if (mapaClienteMarkers[c.id]) mapaClienteMarkers[c.id].openPopup();
    document.getElementById('mapa-container').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  if (!c.endereco) { showToast('Cliente sem endereço cadastrado.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Sem internet para localizar essa rua.', 'error'); return; }

  const stBar = document.getElementById('mapa-status-bar');
  if (stBar) stBar.textContent = `📍 Localizando ${c.nome || c.endereco}...`;
  const q = [c.endereco, c.cidade, c.estado, 'Brasil'].filter(Boolean).join(', ');
  try {
    const res = await fetchComTimeout(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, {}, 8000);
    if (res.ok) {
      const arr = await res.json();
      if (arr && arr[0]) {
        c.lat = parseFloat(arr[0].lat); c.lng = parseFloat(arr[0].lon);
        userRef().collection('clientes').doc(c.id).set(c).catch(() => {});
        atualizarCamadasEListaMapa();
        leafletMap.setView([c.lat, c.lng], 16);
        if (mapaClienteMarkers[c.id]) mapaClienteMarkers[c.id].openPopup();
        if (stBar) stBar.textContent = `✅ Endereço de ${c.nome || 'cliente'} localizado!`;
        return;
      }
    }
    showToast('Endereço exato não encontrado no mapa. Tente abrir no GPS.', 'warn');
  } catch { showToast('Erro ao buscar endereço.', 'error'); }
}

function focarProspectMapa(prospectId) {
  const p = mapaProspects.find(x => x.id === prospectId); if (!p || !leafletMap) return;
  destacarItemLateral(`pro-${p.id}`);
  leafletMap.setView([p.lat, p.lng], 16);
  if (mapaProspectMarkers[p.id]) mapaProspectMarkers[p.id].openPopup();
  document.getElementById('mapa-container').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function focarClienteNoMapa(cliId) { focarOuPincarClienteMapa(cliId); }

function abrirGpsCliente(cliId) {
  const c = clientes.find(x => x.id === cliId); if (!c) return;
  const q = [c.nome, c.endereco, c.cidade, c.estado].filter(Boolean).join(', ');
  if (!q) { showToast('Cliente sem endereço ou cidade.', 'warn'); return; }
  window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, '_blank');
}
function abrirGpsCoords(lat, lng, nome) {
  const q = nome ? `${nome} @${lat},${lng}` : `${lat},${lng}`;
  window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, '_blank');
}
function abrirGpsProspect(prospectId) {
  const p = mapaProspects.find(x => x.id === prospectId); if (!p) return;
  abrirGpsCoords(p.lat, p.lng, p.nome);
}
function gerarOsDoMapa(cliId) { switchTab('os'); resetOsForm(); aplicarClienteNaOs(cliId); window.scrollTo({ top: 0, behavior: 'smooth' }); }
function editarCliDoMapa(cliId) { switchTab('clientes'); editCliente(cliId); }
function abrirCampanhaDaCidade(cityKey) {
  abrirModalCampanha();
  const sel = document.getElementById('camp-filtro-cidade');
  if (sel) { sel.value = cityKey; atualizarListaClientesCampanha(); }
}

// ================= PROSPECÇÃO ROXA (OVERPASS PARALELO + PHOTON FALLBACK) =================
function ehEstabelecimentoJaCliente(nomeEst, telEst, latEst, lngEst, cidEst) {
  const nEst = normText(nomeEst);
  return clientes.some(c => {
    if (telefonesIguais(c.telefone, telEst, false)) return true;
    const nCli = normText(c.nome);
    if (nEst.length >= 4 && nCli.length >= 4) {
      const mesmoNome = nCli === nEst || nCli.includes(nEst) || nEst.includes(nCli);
      if (mesmoNome) {
        if (!cidEst || !c.cidade || normText(c.cidade) === normText(cidEst)) return true;
        if (typeof c.lat === 'number' && typeof c.lng === 'number' && distanciaMetros(latEst, lngEst, c.lat, c.lng) < 500) return true;
      }
    }
    if (typeof c.lat === 'number' && typeof c.lng === 'number' && distanciaMetros(latEst, lngEst, c.lat, c.lng) < 35) {
      if (nEst && nCli && (nCli.slice(0, 5) === nEst.slice(0, 5))) return true;
    }
    return false;
  });
}

function classificarTipoOsm(tags) {
  const shop = String(tags.shop || '').toLowerCase();
  const craft = String(tags.craft || '').toLowerCase();
  const amen = String(tags.amenity || '').toLowerCase();
  const nomeN = normText(tags.name || '');
  if (shop === 'pet' || shop === 'pet_grooming' || amen === 'veterinary' || /pet|banho|tosa/.test(nomeN)) return { cat: 'pet', label: 'Banho e Tosa / Pet' };
  if (craft === 'barber' || shop === 'barber' || /barbearia|barber/.test(nomeN)) return { cat: 'barbearia', label: 'Barbearia' };
  return { cat: 'salao', label: 'Salão / Beleza' };
}

async function consultarOverpassEndpoint(endpoint, ql) {
  const res = await fetchComTimeout(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: `data=${encodeURIComponent(ql)}`
  }, 12000);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (!json || !Array.isArray(json.elements)) throw new Error('JSON inválido');
  return json.elements;
}

async function buscarViaPhotonFallback(cat, termo, latCentro, lngCentro) {
  const consultas = termo
    ? [termo]
    : (cat === 'barbearia' ? ['barbearia'] : (cat === 'salao' ? ['salao de beleza'] : (cat === 'pet' ? ['pet shop', 'banho e tosa'] : ['barbearia', 'salao de beleza', 'pet shop'])));
  const todos = [];
  await Promise.allSettled(consultas.map(async (q) => {
    const res = await fetchComTimeout(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${latCentro.toFixed(5)}&lon=${lngCentro.toFixed(5)}&limit=35`, {}, 8000);
    if (!res.ok) return;
    const json = await res.json().catch(() => null);
    if (!json || !Array.isArray(json.features)) return;
    json.features.forEach(f => {
      const p = f.properties || {}, coords = f.geometry?.coordinates || [];
      if (coords.length < 2 || !p.name) return;
      const lng = coords[0], lat = coords[1];
      if (distanciaMetros(latCentro, lngCentro, lat, lng) > 15000) return;
      todos.push({
        type: p.osm_type || 'node',
        id: p.osm_id || uid(),
        lat, lon: lng,
        tags: {
          name: p.name,
          shop: p.osm_key === 'shop' ? p.osm_value : '',
          craft: p.osm_key === 'craft' ? p.osm_value : '',
          amenity: p.osm_key === 'amenity' ? p.osm_value : '',
          'addr:street': p.street || '',
          'addr:housenumber': p.housenumber || '',
          'addr:suburb': p.district || '',
          'addr:city': p.city || '',
          'addr:state': p.state || ''
        }
      });
    });
  }));
  return todos;
}

async function buscarProspectsMapa() {
  if (mapaProspectsBuscando) return;
  if (!navigator.onLine) { showToast('Conecte-se à internet para buscar estabelecimentos.', 'error'); return; }
  if (!leafletMap) { showToast('Mapa ainda não carregado.', 'error'); return; }

  if (leafletMap.getZoom() < 11) {
    if (mapaRegiaoSelecionada && mapaCidadesCache[mapaRegiaoSelecionada]) {
      const co = mapaCidadesCache[mapaRegiaoSelecionada];
      leafletMap.setView([co.lat, co.lng], 13);
    } else {
      showToast('Dê zoom na cidade (ou toque numa bolinha de cidade) antes de buscar novos locais!', 'warn');
      return;
    }
  }

  const cat = document.getElementById('mapa-prospect-cat').value;
  const termo = normText(document.getElementById('mapa-prospect-termo').value);
  const b = leafletMap.getBounds(), c = leafletMap.getCenter();
  const s = Math.max(b.getSouth(), c.lat - 0.12), n = Math.min(b.getNorth(), c.lat + 0.12);
  const w = Math.max(b.getWest(), c.lng - 0.15), e = Math.min(b.getEast(), c.lng + 0.15);
  const bbox = `${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)}`;

  const partesQuery = [];
  if (cat === 'todos') {
    partesQuery.push(`nw["shop"~"^(hairdresser|barber|beauty|pet|pet_grooming)$"];`);
    partesQuery.push(`nw["craft"="barber"];`);
    partesQuery.push(`nw["amenity"="veterinary"];`);
  } else if (cat === 'barbearia') {
    partesQuery.push(`nw["shop"~"^(hairdresser|barber)$"];`);
    partesQuery.push(`nw["craft"="barber"];`);
  } else if (cat === 'salao') {
    partesQuery.push(`nw["shop"~"^(hairdresser|beauty)$"];`);
  } else if (cat === 'pet') {
    partesQuery.push(`nw["shop"~"^(pet|pet_grooming)$"];`);
    partesQuery.push(`nw["amenity"="veterinary"];`);
  }
  const ql = `[out:json][timeout:12][bbox:${bbox}];(${partesQuery.join('')});out center 180;`;

  const btn = document.getElementById('btn-mapa-buscar-novos'), stBar = document.getElementById('mapa-status-bar');
  mapaProspectsBuscando = true;
  btn.disabled = true; btn.textContent = '🟣 Buscando...';
  if (stBar) stBar.textContent = '🟣 Consultando mapa rápido (Overpass + Photon)...';

  let elements = null;
  const endpoints = [
    'https://overpass.private.coffee/api/interpreter',
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
  ];
  try {
    elements = await primeiraRespostaValida(endpoints.map(ep => consultarOverpassEndpoint(ep, ql)));
  } catch {
    try {
      elements = await buscarViaPhotonFallback(cat, termo, c.lat, c.lng);
    } catch { elements = null; }
  }

  mapaProspectsBuscando = false;
  btn.disabled = false; btn.textContent = '🟣 Buscar Novos nesta Área';

  if (!elements || !Array.isArray(elements)) {
    showToast('Não foi possível consultar o mapa agora. Tente novamente ou use o botão Google Maps.', 'error');
    if (stBar) stBar.textContent = '⚠️ Servidores de busca indisponíveis no momento.';
    return;
  }

  const regioes = obterRegioesMapa();
  const regSel = mapaRegiaoSelecionada ? regioes.find(x => x.key === mapaRegiaoSelecionada) : null;
  const vistos = new Set();
  const novosLista = [];
  let jaClientesCount = 0;

  elements.forEach(el => {
    const tags = el.tags || {};
    const nome = String(tags.name || tags.brand || tags.operator || '').trim();
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!nome || typeof lat !== 'number' || typeof lng !== 'number') return;

    const chaveUnica = `${normText(nome)}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
    if (vistos.has(chaveUnica)) return;
    vistos.add(chaveUnica);

    const tipo = classificarTipoOsm(tags);
    if (cat === 'barbearia' && tipo.cat === 'pet') return;
    if (cat === 'salao' && tipo.cat === 'pet') return;
    if (cat === 'pet' && tipo.cat !== 'pet') return;

    const rua = String(tags['addr:street'] || '').trim();
    const num = String(tags['addr:housenumber'] || '').trim();
    const bairro = String(tags['addr:suburb'] || '').trim();
    const ep = []; if (rua) ep.push(num ? `${rua}, ${num}` : rua); if (bairro) ep.push(bairro);
    const endereco = ep.join(' - ');
    const cidade = titleCaseBr(tags['addr:city'] || regSel?.cidade || '');
    const estado = estadoParaUf(tags['addr:state'] || regSel?.estado || '');
    const telRaw = tags['contact:whatsapp'] || tags['contact:phone'] || tags.phone || tags['contact:mobile'] || tags.mobile || '';
    const telefone = formatarTelefoneBr(telRaw);
    const siteRaw = String(tags['contact:website'] || tags.website || '').trim();
    let instagram = String(tags['contact:instagram'] || tags.instagram || '').trim();
    if (!instagram && siteRaw.toLowerCase().includes('instagram.com')) instagram = siteRaw;
    if (termo && !normText([nome, tipo.label, endereco, bairro, cidade].join(' ')).includes(termo)) return;

    if (ehEstabelecimentoJaCliente(nome, telefone, lat, lng, cidade)) {
      jaClientesCount++;
      return;
    }

    novosLista.push({
      id: `${el.type}_${el.id}`,
      nome, tipoCat: tipo.cat, tipoLabel: tipo.label,
      lat, lng, endereco, cidade, estado, telefone, instagram
    });
  });

  mapaProspects = novosLista;
  document.getElementById('btn-mapa-limpar-novos').style.display = mapaProspects.length ? 'inline-flex' : 'none';
  if (document.getElementById('mapa-filtro-camada').value === 'clientes' && mapaProspects.length) {
    document.getElementById('mapa-filtro-camada').value = 'tudo';
  }
  atualizarCamadasEListaMapa();

  if (stBar) {
    stBar.textContent = `🟣 Encontrado(s) ${mapaProspects.length} estabelecimento(s) novo(s) na área${jaClientesCount ? ` (${jaClientesCount} já eram seus clientes e ficaram nas cores normais)` : ''}.`;
  }
  if (!mapaProspects.length) {
    showToast('Nenhum novo local encontrado no OpenStreetMap nessa área. Use "🔎 Google Maps" para ver mais!', 'warn');
  } else {
    showToast(`🟣 ${mapaProspects.length} possível(is) novo(s) cliente(s) marcado(s) em roxo!`);
  }
}

function limparProspectsMapa() {
  mapaProspects = [];
  mapaRotaSel = mapaRotaSel.filter(k => !k.startsWith('pro:'));
  document.getElementById('btn-mapa-limpar-novos').style.display = 'none';
  if (document.getElementById('mapa-filtro-camada').value === 'prospects') {
    document.getElementById('mapa-filtro-camada').value = 'tudo';
  }
  document.getElementById('mapa-status-bar').textContent = '';
  atualizarCamadasEListaMapa();
}

const UF_POR_ESTADO = {
  'acre':'AC','alagoas':'AL','amapa':'AP','amazonas':'AM','bahia':'BA','ceara':'CE',
  'distrito federal':'DF','espirito santo':'ES','goias':'GO','maranhao':'MA','mato grosso':'MT',
  'mato grosso do sul':'MS','minas gerais':'MG','para':'PA','paraiba':'PB','parana':'PR',
  'pernambuco':'PE','piaui':'PI','rio de janeiro':'RJ','rio grande do norte':'RN',
  'rio grande do sul':'RS','rondonia':'RO','roraima':'RR','santa catarina':'SC',
  'sao paulo':'SP','sergipe':'SE','tocantins':'TO'
};
function estadoParaUf(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.length === 2) return s.toUpperCase();
  return UF_POR_ESTADO[normText(s)] || '';
}
async function reverseGeocodeCoords(lat, lng) {
  try {
    const res = await fetchComTimeout(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {}, 8000);
    if (!res.ok) return null;
    const j = await res.json();
    const a = j?.address || {};
    const rua = String(a.road || a.pedestrian || a.residential || '').trim();
    const num = String(a.house_number || '').trim();
    const bairro = String(a.suburb || a.neighbourhood || a.quarter || a.city_district || '').trim();
    const ep = [];
    if (rua) ep.push(num ? `${rua}, ${num}` : rua);
    if (bairro) ep.push(bairro);
    const cid = titleCaseBr(a.city || a.town || a.village || a.municipality || '');
    const uf = estadoParaUf(a.state || (a['ISO3166-2-lvl4'] || '').split('-')[1] || '');
    return { endereco: ep.join(' - '), cidade: cid, estado: uf };
  } catch { return null; }
}
function abrirBuscaGoogleProspect(prospectId) {
  const p = mapaProspects.find(x => x.id === prospectId);
  if (!p) return;
  const q = [p.nome, p.cidade, p.estado, 'instagram telefone'].filter(Boolean).join(' ');
  window.open(`https://www.google.com/search?q=${encodeURIComponent(q)}`, '_blank');
}
async function cadastrarProspectNoSistema(prospectId, btnEl) {
  if (!currentUser) return;
  const p = mapaProspects.find(x => x.id === prospectId);
  if (!p) return;

  const origTxt = btnEl ? btnEl.textContent : '';
  if (btnEl) { btnEl.disabled = true; btnEl.textContent = '⏳...'; }

  let endereco = p.endereco || '';
  let cidade = p.cidade || '';
  let estado = estadoParaUf(p.estado || '');

  if (navigator.onLine && (!endereco || !cidade || !estado)) {
    const rev = await reverseGeocodeCoords(p.lat, p.lng);
    if (rev) {
      if (!endereco && rev.endereco) endereco = rev.endereco;
      if (!cidade && rev.cidade) cidade = rev.cidade;
      if (!estado && rev.estado) estado = rev.estado;
    }
  }

  const novoId = uid();
  const novoCli = {
    id: novoId,
    nome: p.nome,
    cpfCnpj: '',
    telefone: p.telefone || '',
    instagram: p.instagram || '',
    endereco,
    cidade,
    estado,
    lat: p.lat,
    lng: p.lng,
    criadoEm: Date.now()
  };

  userRef().collection('clientes').doc(novoId).set(novoCli).catch(() => showToast('Erro ao cadastrar cliente.', 'error'));
  clientes.unshift(novoCli);
  mapaProspects = mapaProspects.filter(x => x.id !== prospectId);
  document.getElementById('btn-mapa-limpar-novos').style.display = mapaProspects.length ? 'inline-flex' : 'none';
  renderClientes();
  atualizarCamadasEListaMapa();
  if (btnEl) { btnEl.disabled = false; btnEl.textContent = origTxt; }

  const extras = [];
  if (endereco) extras.push('endereço');
  if (novoCli.telefone) extras.push('tel');
  if (novoCli.instagram) extras.push('insta');
  showToast(`✅ "${p.nome}" cadastrado${extras.length ? ` (com ${extras.join(', ')})` : ''}!`);
}
function abrirBuscaGoogleMapsRegiao() {
  const cat = document.getElementById('mapa-prospect-cat').value;
  const termo = document.getElementById('mapa-prospect-termo').value.trim();
  const mapCat = { todos: 'barbearia salão de beleza banho e tosa', barbearia: 'barbearia', salao: 'salão de beleza', pet: 'banho e tosa pet shop' };
  const buscaTxt = termo || mapCat[cat] || 'barbearia';
  const regioes = obterRegioesMapa();
  const reg = mapaRegiaoSelecionada ? regioes.find(x => x.key === mapaRegiaoSelecionada) : null;
  const q = reg ? `${buscaTxt} em ${reg.cidade}${reg.estado ? ` ${reg.estado}` : ''}` : buscaTxt;

  if (!reg && leafletMap) {
    const c = leafletMap.getCenter(), z = Math.max(12, leafletMap.getZoom());
    window.open(`https://www.google.com/maps/search/${encodeURIComponent(q)}/@${c.lat.toFixed(5)},${c.lng.toFixed(5)},${z}z`, '_blank');
  } else {
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`, '_blank');
  }
}

// ================= GASTOS, HONORÁRIOS, INSS, IMPOSTOS, PRÓ-LABORE & VIAGENS =================
const CAT_GASTO_CONTABIL = 'Honorário Contábil';
const CAT_GASTO_INSS = 'INSS';
const CAT_GASTO_IMPOSTO = 'Impostos';
const CAT_GASTO_PROLABORE = 'Pró-labore Sócios';

function gastoEhContabil(g) { return g?.categoria === CAT_GASTO_CONTABIL; }
function gastoEhInss(g) { return g?.categoria === CAT_GASTO_INSS; }
function gastoEhImposto(g) { return g?.categoria === CAT_GASTO_IMPOSTO || g?.categoria === 'Impostos / Contabilidade / Fixos'; }
function gastoEhProlabore(g) { return g?.categoria === CAT_GASTO_PROLABORE || g?.categoria === 'Pró-labore / Retiradas'; }

function gastoEstaAtivoNoCalculo(g, opts) {
  if (gastoEhContabil(g)) return !!opts.contabil;
  if (gastoEhInss(g)) return !!opts.inss;
  if (gastoEhImposto(g)) return !!opts.impostos;
  if (gastoEhProlabore(g)) return !!opts.prolabore;
  return true;
}

function lerOpcoesGasto(prefixo) {
  const padraoFixos = prefixo === 'rel';
  return {
    contabil: document.getElementById(`${prefixo}-inc-contabil`)?.checked ?? padraoFixos,
    inss: document.getElementById(`${prefixo}-inc-inss`)?.checked ?? padraoFixos,
    impostos: document.getElementById(`${prefixo}-inc-impostos`)?.checked ?? padraoFixos,
    prolabore: document.getElementById(`${prefixo}-inc-prolabore`)?.checked ?? false
  };
}

function getIntervaloSemana(offsetSemanas = 0) {
  const hoje = new Date();
  const diaSem = hoje.getDay();
  const diffSeg = diaSem === 0 ? -6 : 1 - diaSem;
  const seg = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + diffSeg + (offsetSemanas * 7));
  const dom = new Date(seg.getFullYear(), seg.getMonth(), seg.getDate() + 6);
  return { ini: toIsoDate(seg), fim: toIsoDate(dom) };
}

function getGastoRange() {
  const elIni = document.getElementById('gasto-data-ini');
  const elFim = document.getElementById('gasto-data-fim');
  if (!elIni || !elFim) return { ini: '', fim: '', isSingle: false, ativo: false };
  let ini = elIni.value, fim = elFim.value;
  if (!ini && fim) { ini = fim; fim = ''; }
  if (!ini) return { ini: '', fim: '', isSingle: false, ativo: false };
  if (!fim || fim === ini) return { ini, fim: ini, isSingle: true, ativo: true };
  if (fim < ini) return { ini: fim, fim: ini, isSingle: false, ativo: true };
  return { ini, fim, isSingle: false, ativo: true };
}

function selecionarGastoPeriodoRapido(tipo) {
  const elIni = document.getElementById('gasto-data-ini');
  const elFim = document.getElementById('gasto-data-fim');
  if (!elIni || !elFim) return;
  const hoje = new Date();
  if (tipo === 'semana') {
    const s = getIntervaloSemana(0);
    elIni.value = s.ini; elFim.value = s.fim;
  } else if (tipo === 'semana_ant') {
    const s = getIntervaloSemana(-1);
    elIni.value = s.ini; elFim.value = s.fim;
  } else if (tipo === '7d') {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 6);
    elIni.value = toIsoDate(ini); elFim.value = toIsoDate(hoje);
  } else if (tipo === 'mes') {
    const ini = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
    const fim = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
    elIni.value = toIsoDate(ini); elFim.value = toIsoDate(fim);
  }
  onGastoFilterChange();
}

function limparFiltroGastoData() {
  const elIni = document.getElementById('gasto-data-ini');
  const elFim = document.getElementById('gasto-data-fim');
  if (elIni) elIni.value = '';
  if (elFim) elFim.value = '';
  onGastoFilterChange();
}

function onGastoFilterChange() {
  const elIni = document.getElementById('gasto-data-ini');
  const elFim = document.getElementById('gasto-data-fim');
  if (elIni && elFim && elIni.value && elFim.value && elFim.value < elIni.value) {
    const tmp = elIni.value; elIni.value = elFim.value; elFim.value = tmp;
  }
  gastoRenderLimit = PAGE_SIZE;
  renderGastos();
}

function abrirPeriodoGastoNoRelatorio() {
  const r = getGastoRange();
  if (!r.ativo) return;
  switchTab('relatorios');
  if (relModo !== 'mes') setRelModo('mes');
  document.getElementById('rel-dia-ini').value = r.ini;
  document.getElementById('rel-dia-fim').value = r.isSingle ? '' : r.fim;
  onRelDiaChange();
}

function resetGastoForm() {
  document.getElementById('gasto-form').reset(); document.getElementById('gasto-edit-id').value = '';
  document.getElementById('gasto-data').value = todayIso(); document.getElementById('gasto-categoria').value = 'Gasolina / Combustível';
  document.getElementById('gasto-form-title').textContent = 'Lançar Gasto / Despesa'; document.getElementById('gasto-submit-btn').textContent = '💸 Salvar Gasto';
}
function handleSaveGasto(e) {
  e.preventDefault(); if (!currentUser) return;
  const valor = parseMoney(document.getElementById('gasto-valor').value);
  if (valor <= 0) { showToast('Informe um valor maior que zero.', 'error'); return; }
  const editId = document.getElementById('gasto-edit-id').value, id = editId || uid(), ex = editId ? gastos.find(g => g.id === editId) : null;
  const dados = { id, data: document.getElementById('gasto-data').value || todayIso(), categoria: document.getElementById('gasto-categoria').value, descricao: document.getElementById('gasto-desc').value.trim(), valor, criadoEm: ex?.criadoEm || Date.now() };
  userRef().collection('gastos').doc(id).set(dados).catch(() => showToast('Erro ao salvar gasto.', 'error'));
  showToast(navigator.onLine ? (editId ? 'Gasto atualizado!' : 'Gasto registrado!') : 'Gasto salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
  resetGastoForm();
}
function editGasto(id) {
  const g = gastos.find(i => i.id === id); if (!g) return;
  let catVal = g.categoria || 'Outros Gastos';
  if (catVal === 'Impostos / Contabilidade / Fixos') catVal = CAT_GASTO_IMPOSTO;
  if (catVal === 'Pró-labore / Retiradas') catVal = CAT_GASTO_PROLABORE;
  document.getElementById('gasto-edit-id').value = g.id; document.getElementById('gasto-data').value = g.data || todayIso();
  document.getElementById('gasto-categoria').value = catVal; document.getElementById('gasto-desc').value = g.descricao || '';
  document.getElementById('gasto-valor').value = Number(g.valor || 0).toFixed(2).replace('.', ',');
  document.getElementById('gasto-form-title').textContent = 'Editar Gasto'; document.getElementById('gasto-submit-btn').textContent = '💾 Atualizar Gasto';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function deleteGasto(id) {
  if (!confirm('Deseja excluir este gasto?')) return;
  userRef().collection('gastos').doc(id).delete().catch(() => showToast('Erro ao excluir.', 'error'));
  showToast(navigator.onLine ? 'Gasto excluído.' : 'Excluído no aparelho.', navigator.onLine ? 'success' : 'warn');
}
function onGastoSearchInput() { gastoRenderLimit = PAGE_SIZE; renderGastos(); }
function mostrarMaisGastos() { gastoRenderLimit += PAGE_SIZE; renderGastos(); }

function getGastosFiltradosAtual() {
  const q = normText(document.getElementById('gasto-search').value);
  const cat = document.getElementById('gasto-filter-cat').value;
  const r = getGastoRange();
  return gastos.filter(g => {
    const catMatch = !cat || g.categoria === cat ||
      (cat === CAT_GASTO_IMPOSTO && g.categoria === 'Impostos / Contabilidade / Fixos') ||
      (cat === CAT_GASTO_PROLABORE && g.categoria === 'Pró-labore / Retiradas');
    return (!r.ativo || (g.data && g.data >= r.ini && g.data <= r.fim)) &&
      catMatch &&
      (!q || normText([g.categoria, g.descricao, formatDateBr(g.data)].join(' ')).includes(q));
  });
}

function badgeClasseGasto(g) {
  if (gastoEhContabil(g) || gastoEhImposto(g)) return 'badge-agendado';
  if (gastoEhInss(g)) return 'badge-sem-nf';
  if (gastoEhProlabore(g)) return 'badge-roxo';
  return 'badge-gasto';
}

function renderGastos() {
  const tbody = document.getElementById('gastos-tbody'), moreBox = document.getElementById('gastos-load-more');
  const hoje = todayIso(), mesAtual = hoje.slice(0, 7), sem = getIntervaloSemana(0);
  const opts = lerOpcoesGasto('gasto');

  const gastosHoje = gastos.filter(g => g.data === hoje && gastoEstaAtivoNoCalculo(g, opts));
  const gastosSem = gastos.filter(g => g.data && g.data >= sem.ini && g.data <= sem.fim && gastoEstaAtivoNoCalculo(g, opts));
  const gastosMes = gastos.filter(g => (g.data || '').startsWith(mesAtual) && gastoEstaAtivoNoCalculo(g, opts));
  const osSem = ordens.filter(o => o.data && o.data >= sem.ini && o.data <= sem.fim);

  const totalHoje = gastosHoje.reduce((s, g) => s + (Number(g.valor) || 0), 0);
  const totalSem = gastosSem.reduce((s, g) => s + (Number(g.valor) || 0), 0);
  const totalMes = gastosMes.reduce((s, g) => s + (Number(g.valor) || 0), 0);
  const fatSem = osSem.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const lucroSem = fatSem - totalSem;

  document.getElementById('gasto-kpi-hoje').textContent = formatMoney(totalHoje);
  document.getElementById('gasto-kpi-hoje-sub').textContent = `${gastosHoje.length} lançamento(s)`;
  const elSem = document.getElementById('gasto-kpi-semana');
  if (elSem) {
    elSem.textContent = formatMoney(totalSem);
    document.getElementById('gasto-kpi-semana-sub').textContent = `${gastosSem.length} gasto(s) • ${formatDateBr(sem.ini).slice(0, 5)} a ${formatDateBr(sem.fim).slice(0, 5)}`;
  }
  document.getElementById('gasto-kpi-mes').textContent = formatMoney(totalMes);
  document.getElementById('gasto-kpi-mes-sub').textContent = `${gastosMes.length} lançamento(s) no mês`;

  const elLucroSem = document.getElementById('gasto-kpi-lucro-sem');
  const elLucroCard = document.getElementById('gasto-kpi-lucro-card');
  if (elLucroSem && elLucroCard) {
    elLucroSem.textContent = formatMoney(lucroSem);
    elLucroSem.style.color = lucroSem < 0 ? 'var(--danger)' : 'var(--success)';
    elLucroCard.className = `kpi-card ${lucroSem < 0 ? 'red' : 'green'}`;
    document.getElementById('gasto-kpi-lucro-sem-sub').textContent = `Fat: ${formatMoney(fatSem)} (${osSem.length} OS)`;
  }

  const r = getGastoRange();
  const btnLimparData = document.getElementById('gasto-data-limpar');
  if (btnLimparData) btnLimparData.style.display = r.ativo ? 'inline-flex' : 'none';

  const viagemBox = document.getElementById('gasto-viagem-resumo');
  if (viagemBox) {
    if (r.ativo) {
      const todosPer = gastos.filter(g => g.data && g.data >= r.ini && g.data <= r.fim);
      const gastosPer = todosPer.filter(g => gastoEstaAtivoNoCalculo(g, opts));
      const osPer = ordens.filter(o => o.data && o.data >= r.ini && o.data <= r.fim);
      const totGasPer = gastosPer.reduce((s, g) => s + (Number(g.valor) || 0), 0);
      const totFatPer = osPer.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const lucroPer = totFatPer - totGasPer;
      const margem = totFatPer > 0 ? Math.round((lucroPer / totFatPer) * 100) : (totGasPer > 0 ? -100 : 0);

      let clsStatus = 'lucro-ok', veredito = '✅ Valeu a pena!';
      if (lucroPer < 0) { clsStatus = 'lucro-bad'; veredito = '🔴 No prejuízo'; }
      else if (totFatPer === 0 && totGasPer === 0) { clsStatus = ''; veredito = 'Sem movimentação'; }
      else if (margem < 35) { clsStatus = 'lucro-warn'; veredito = '⚠️ Margem apertada'; }

      const porCat = {};
      gastosPer.forEach(g => {
        const c = g.categoria || 'Outros Gastos';
        porCat[c] = (porCat[c] || 0) + (Number(g.valor) || 0);
      });
      const chipsCat = Object.entries(porCat).sort((a, b) => b[1] - a[1])
        .map(([catNome, val]) => `<span class="gasto-cat-chip">${escapeHtml(catNome)}: <strong>${formatMoney(val)}</strong></span>`).join('');

      const extrasFora = [];
      const addFora = (ativo, fn, lbl) => {
        if (!ativo) {
          const v = todosPer.filter(fn).reduce((s, g) => s + (Number(g.valor) || 0), 0);
          if (v > 0) extrasFora.push(`${lbl}: ${formatMoney(v)}`);
        }
      };
      addFora(opts.contabil, gastoEhContabil, '📊 Honorário Contábil');
      addFora(opts.inss, gastoEhInss, '🧾 INSS');
      addFora(opts.impostos, gastoEhImposto, '🏛️ Impostos');
      addFora(opts.prolabore, gastoEhProlabore, '💵 Pró-labore Sócios');

      const periodoLbl = r.isSingle ? formatDateBr(r.ini) : `${formatDateBr(r.ini)} a ${formatDateBr(r.fim)}`;
      viagemBox.className = `gasto-viagem-resumo open ${clsStatus}`;
      viagemBox.innerHTML = `
        <div class="gasto-viagem-head">
          <div>
            <strong>🧳 Resumo da Viagem / Período (${periodoLbl})</strong>
            <span class="badge ${lucroPer < 0 ? 'badge-cancelado' : (margem < 35 && totFatPer > 0 ? 'badge-sem-nf' : 'badge-concluida')}" style="margin-left:6px;">${veredito}${totFatPer > 0 ? ` (${margem}% margem)` : ''}</span>
          </div>
          <button type="button" class="btn btn-outline btn-sm" onclick="abrirPeriodoGastoNoRelatorio()">📈 Ver OS &amp; Gráficos</button>
        </div>
        <div class="gasto-viagem-nums">
          <span>Faturamento: <strong>${formatMoney(totFatPer)}</strong> (${osPer.length} OS)</span>
          <span>Gastos Considerados: <strong style="color:var(--danger);">${formatMoney(totGasPer)}</strong> (${gastosPer.length} lanç.)</span>
          <span>Lucro Líquido: <strong style="font-size:14px; color:${lucroPer < 0 ? 'var(--danger)' : 'var(--success)'};">${formatMoney(lucroPer)}</strong></span>
        </div>
        ${chipsCat ? `<div class="gasto-cat-chips">${chipsCat}</div>` : ''}
        ${extrasFora.length ? `<div style="font-size:11px; color:var(--muted);">Não descontados acima: <strong>${extrasFora.join(' • ')}</strong> (marque as caixinhas se quiser somar)</div>` : ''}
      `;
    } else {
      viagemBox.className = 'gasto-viagem-resumo';
      viagemBox.innerHTML = '';
    }
  }

  const filtrados = getGastosFiltradosAtual();
  const totalFiltrado = filtrados.reduce((s, g) => s + (Number(g.valor) || 0), 0);
  const temFiltro = r.ativo || document.getElementById('gasto-search').value.trim() !== '' || document.getElementById('gasto-filter-cat').value !== '';
  document.getElementById('gasto-count-label').textContent = temFiltro
    ? `${filtrados.length} gasto(s) no filtro (${formatMoney(totalFiltrado)}) • ${gastos.length} no total`
    : `${gastos.length} gasto(s) registrado(s)`;

  if (!filtrados.length) { tbody.innerHTML = `<tr><td colspan="5" class="empty-state">Nenhum gasto encontrado.</td></tr>`; moreBox.style.display = 'none'; return; }
  tbody.innerHTML = filtrados.slice(0, gastoRenderLimit).map(g => `<tr>
    <td>${formatDateBr(g.data)}</td><td><span class="badge ${badgeClasseGasto(g)}">${escapeHtml(g.categoria)}</span></td>
    <td>${escapeHtml(g.descricao) || '<span style="color:#94a3b8">—</span>'}</td><td><strong style="color:var(--danger);">${formatMoney(g.valor)}</strong></td>
    <td style="text-align:right; white-space:nowrap;"><button class="btn btn-outline btn-sm" onclick="editGasto('${g.id}')">✏️</button> <button class="btn btn-danger btn-sm" onclick="deleteGasto('${g.id}')">🗑️</button></td>
  </tr>`).join('');
  if (filtrados.length > gastoRenderLimit) {
    moreBox.style.display = 'block';
    moreBox.innerHTML = `<button type="button" class="btn btn-outline btn-sm" onclick="mostrarMaisGastos()">Mostrar mais (${filtrados.length - gastoRenderLimit} restantes)</button>`;
  } else moreBox.style.display = 'none';
}

function exportarGastosExcel() {
  const lista = getGastosFiltradosAtual();
  if (!checkXlsxLoaded() || !lista.length) return;
  const ws = XLSX.utils.json_to_sheet(lista.map(g => ({ 'Data':formatDateBr(g.data), 'Categoria':g.categoria, 'Descrição':g.descricao||'', 'Valor (R$)':Number(g.valor)||0 })));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Gastos'); XLSX.writeFile(wb, `gastos_${todayIso()}.xlsx`); showToast(`${lista.length} gasto(s) exportado(s)!`);
}

// ================= RELATÓRIOS =================
function setRelModo(modo) {
  relModo = modo;
  ['mes','ano','anual'].forEach(m => document.getElementById(`rel-btn-${m}`).classList.toggle('active', m === modo));
  document.getElementById('rel-dia-group').style.display = modo === 'mes' ? 'flex' : 'none';
  document.getElementById('rel-mes-group').style.display = modo === 'mes' ? 'flex' : 'none';
  document.getElementById('rel-ano-group').style.display = modo !== 'anual' ? 'flex' : 'none';
  document.getElementById('charts-modo-mes').style.display = modo === 'mes' ? 'grid' : 'none';
  document.getElementById('charts-modo-ano').style.display = modo === 'ano' ? 'block' : 'none';
  document.getElementById('charts-modo-anual').style.display = modo === 'anual' ? 'block' : 'none';
  renderRelatorios();
}
function getRelRange() {
  if (relModo !== 'mes') return { ini: '', fim: '', isSingle: false, ativo: false };
  let ini = document.getElementById('rel-dia-ini').value, fim = document.getElementById('rel-dia-fim').value;
  if (!ini && fim) { ini = fim; fim = ''; }
  if (!ini) return { ini: '', fim: '', isSingle: false, ativo: false };
  if (!fim || fim === ini) return { ini, fim: ini, isSingle: true, ativo: true };
  if (fim < ini) return { ini: fim, fim: ini, isSingle: false, ativo: true };
  return { ini, fim, isSingle: false, ativo: true };
}
function onRelDiaChange() {
  const inpIni = document.getElementById('rel-dia-ini'), inpFim = document.getElementById('rel-dia-fim');
  let ini = inpIni.value, fim = inpFim.value;
  if (ini && fim && fim < ini) { inpIni.value = fim; inpFim.value = ini; ini = inpIni.value; fim = inpFim.value; }
  document.getElementById('rel-dia-limpar').style.display = (ini || fim) ? 'inline-flex' : 'none';
  const ref = ini || fim;
  if (ref && ref.length === 10) {
    const [ano, mes] = ref.split('-'), selAno = document.getElementById('rel-ano');
    if (!Array.from(selAno.options).some(o => o.value === ano)) { const opt = document.createElement('option'); opt.value = ano; opt.textContent = ano; selAno.appendChild(opt); }
    selAno.value = ano; document.getElementById('rel-mes').value = mes;
  }
  renderRelatorios();
}
function onRelMesAnoChange() { document.getElementById('rel-dia-ini').value = ''; document.getElementById('rel-dia-fim').value = ''; document.getElementById('rel-dia-limpar').style.display = 'none'; renderRelatorios(); }
function limparRelDia() { document.getElementById('rel-dia-ini').value = ''; document.getElementById('rel-dia-fim').value = ''; document.getElementById('rel-dia-limpar').style.display = 'none'; renderRelatorios(); }
function selecionarRelDiaRapido(offsetDias) {
  const d = new Date(); d.setDate(d.getDate() + offsetDias);
  document.getElementById('rel-dia-ini').value = toIsoDate(d); document.getElementById('rel-dia-fim').value = '';
  if (relModo !== 'mes') setRelModo('mes'); onRelDiaChange();
}
function selecionarRelPeriodoRapido(diasAtras) {
  const fim = new Date(), ini = new Date(); ini.setDate(ini.getDate() - diasAtras);
  document.getElementById('rel-dia-ini').value = toIsoDate(ini); document.getElementById('rel-dia-fim').value = toIsoDate(fim);
  if (relModo !== 'mes') setRelModo('mes'); onRelDiaChange();
}
function popularAnosRelatorio() {
  const sel = document.getElementById('rel-ano'), at = sel.value, aa = new Date().getFullYear(), set = new Set([aa, aa-1, aa-2]);
  ordens.forEach(o => { if (o.data && o.data.length >= 4) { const y = parseInt(o.data.slice(0,4),10); if (!isNaN(y)) set.add(y); } });
  gastos.forEach(g => { if (g.data && g.data.length >= 4) { const y = parseInt(g.data.slice(0,4),10); if (!isNaN(y)) set.add(y); } });
  if (at && !isNaN(Number(at))) set.add(Number(at));
  sel.innerHTML = Array.from(set).sort((a,b) => b-a).map(y => `<option value="${y}">${y}</option>`).join('');
  sel.value = (at && set.has(Number(at))) ? at : String(aa);
}
function getOrdensFiltradasRelatorio() {
  const f = document.getElementById('rel-status-filtro').value;
  if (f === 'concluidas') return ordens.filter(o => o.status === 'Concluída');
  if (f === 'sem_nf') return ordens.filter(o => o.status === 'Concluída - NF não emitida');
  if (f === 'erro_doc') return ordens.filter(o => o.status === 'Concluída - Erro CPF/CNPJ');
  return ordens;
}
function calcularDadosRelatorio() {
  const lista = getOrdensFiltradasRelatorio(), hoje = new Date(), mesSel = document.getElementById('rel-mes').value;
  const anoSel = document.getElementById('rel-ano').value || String(hoje.getFullYear()), mesNome = NOMES_MESES[Number(mesSel)-1] || '', ymSel = `${anoSel}-${mesSel}`;
  const opts = lerOpcoesGasto('rel');

  const range = getRelRange(), matchRange = (dt) => dt && dt >= range.ini && dt <= range.fim;
  const listaMes = lista.filter(o => (o.data||'').startsWith(ymSel)), listaAno = lista.filter(o => (o.data||'').startsWith(`${anoSel}-`));
  const listaPeriodo = range.ativo ? lista.filter(o => matchRange(o.data)).sort((a,b) => (b.data||'').localeCompare(a.data||'') || (b.criadoEm||0) - (a.criadoEm||0)) : (relModo === 'mes' ? listaMes : (relModo === 'ano' ? listaAno : lista));

  const gastosPeriodoTodos = range.ativo ? gastos.filter(g => matchRange(g.data)) : (relModo === 'mes' ? gastos.filter(g => (g.data||'').startsWith(ymSel)) : (relModo === 'ano' ? gastos.filter(g => (g.data||'').startsWith(`${anoSel}-`)) : gastos));
  const gastosPeriodo = gastosPeriodoTodos.filter(g => gastoEstaAtivoNoCalculo(g, opts));
  const totalGastos = gastosPeriodo.reduce((acc, g) => acc + (Number(g.valor)||0), 0);
  const totalContabilPeriodo = gastosPeriodoTodos.filter(gastoEhContabil).reduce((acc, g) => acc + (Number(g.valor)||0), 0);
  const totalInssPeriodo = gastosPeriodoTodos.filter(gastoEhInss).reduce((acc, g) => acc + (Number(g.valor)||0), 0);
  const totalImpostosPeriodo = gastosPeriodoTodos.filter(gastoEhImposto).reduce((acc, g) => acc + (Number(g.valor)||0), 0);
  const totalProlaborePeriodo = gastosPeriodoTodos.filter(gastoEhProlabore).reduce((acc, g) => acc + (Number(g.valor)||0), 0);

  const totalPeriodo = listaPeriodo.reduce((acc, o) => acc + (Number(o.total)||0), 0), qtdPeriodo = listaPeriodo.length, ticketMedio = qtdPeriodo > 0 ? totalPeriodo/qtdPeriodo : 0;
  const lucroPeriodo = totalPeriodo - totalGastos;

  let totalAfiacao = 0, qtdAfiacao = 0, totalVendas = 0, qtdVendas = 0, qtdSemNfPeriodo = 0, qtdErroDocPeriodo = 0;
  const prodMap = {}, cidMap = {};
  listaPeriodo.forEach(o => {
    if (o.status === 'Concluída - NF não emitida') qtdSemNfPeriodo++;
    else if (o.status === 'Concluída - Erro CPF/CNPJ') qtdErroDocPeriodo++;
    (o.itens||[]).forEach(it => {
      const nome = (it.produto||OPCOES_SERVICO[0]).trim(), q = Number(it.qtd)||0, val = q*(Number(it.valorUnit)||0);
      if (nome === 'Afiação de Tesouras') { totalAfiacao += val; qtdAfiacao += q; } else if (nome === 'Vendas de Tesouras') { totalVendas += val; qtdVendas += q; }
      if (!prodMap[nome]) prodMap[nome] = { nome, qtd:0, total:0 }; prodMap[nome].qtd += q; prodMap[nome].total += val;
    });
    const cliCad = (o.clienteId ? clientes.find(c => c.id === o.clienteId) : null) || encontrarClienteCorrespondente(o.cliente?.nome, o.cliente?.cpfCnpj, o.cliente?.telefone);
    const cidRaw = String(o.cliente?.cidade || cliCad?.cidade || '').trim();
    const ufRaw = String(o.cliente?.estado || cliCad?.estado || '').trim().toUpperCase();
    const cidLabel = cidRaw ? `${titleCaseBr(cidRaw)}${ufRaw ? ` - ${ufRaw}` : ''}` : '(Sem cidade)';
    const cidKey = normText(cidLabel);
    if (!cidMap[cidKey]) cidMap[cidKey] = { nome: cidLabel, qtd: 0, total: 0 };
    cidMap[cidKey].qtd++;
    cidMap[cidKey].total += Number(o.total) || 0;
  });

  const catMap = {};
  gastosPeriodoTodos.forEach(g => {
    const nome = g.categoria || 'Outros Gastos';
    if (!catMap[nome]) catMap[nome] = { nome, qtd: 0, total: 0, ativo: gastoEstaAtivoNoCalculo(g, opts) };
    catMap[nome].qtd++;
    catMap[nome].total += Number(g.valor) || 0;
  });

  const gastosMesAtivos = gastos.filter(g => (g.data||'').startsWith(ymSel) && gastoEstaAtivoNoCalculo(g, opts));
  const diasNoMes = new Date(Number(anoSel), Number(mesSel), 0).getDate(), diarioLabels = [], diarioValores = [], diarioGastos = [];
  for (let d = 1; d <= diasNoMes; d++) {
    const ds = String(d).padStart(2,'0'), iso = `${anoSel}-${mesSel}-${ds}`;
    diarioLabels.push(ds);
    diarioValores.push(listaMes.filter(o => o.data === iso).reduce((s,o)=>s+(Number(o.total)||0),0));
    diarioGastos.push(gastosMesAtivos.filter(g => g.data === iso).reduce((s,g)=>s+(Number(g.valor)||0),0));
  }

  const blocos = [[1,7],[8,14],[15,21],[22,28]]; if (diasNoMes >= 29) blocos.push([29,diasNoMes]);
  const semanalLabels = [], semanalValores = [], semanalGastos = [];
  blocos.forEach(([ini, fim], idx) => {
    const iS = String(ini).padStart(2,'0'), fS = String(fim).padStart(2,'0');
    semanalLabels.push(ini===fim?`Sem ${idx+1} (${iS})`:`Sem ${idx+1} (${iS}–${fS})`);
    semanalValores.push(listaMes.filter(o=>(o.data||'')>=`${anoSel}-${mesSel}-${iS}`&&(o.data||'')<=`${anoSel}-${mesSel}-${fS}`).reduce((s,o)=>s+(Number(o.total)||0),0));
    semanalGastos.push(gastosMesAtivos.filter(g=>(g.data||'')>=`${anoSel}-${mesSel}-${iS}`&&(g.data||'')<=`${anoSel}-${mesSel}-${fS}`).reduce((s,g)=>s+(Number(g.valor)||0),0));
  });

  const gastosAnoAtivos = gastos.filter(g => (g.data||'').startsWith(`${anoSel}-`) && gastoEstaAtivoNoCalculo(g, opts));
  const mensalLabels = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'], mensalValores = [], mensalGastos = [], mensalLucro = [];
  for (let m = 1; m <= 12; m++) {
    const ym = `${anoSel}-${String(m).padStart(2,'0')}`;
    const vFat = listaAno.filter(o=>(o.data||'').startsWith(ym)).reduce((s,o)=>s+(Number(o.total)||0),0);
    const vGas = gastosAnoAtivos.filter(g=>(g.data||'').startsWith(ym)).reduce((s,g)=>s+(Number(g.valor)||0),0);
    mensalValores.push(vFat); mensalGastos.push(vGas); mensalLucro.push(vFat - vGas);
  }

  const gastosTodosAtivos = gastos.filter(g => gastoEstaAtivoNoCalculo(g, opts));
  const anosSet = new Set([hoje.getFullYear(), hoje.getFullYear()-1, hoje.getFullYear()-2]);
  lista.forEach(o => { if (o.data&&o.data.length>=4) { const y = parseInt(o.data.slice(0,4),10); if (!isNaN(y)) anosSet.add(y); } });
  gastos.forEach(g => { if (g.data&&g.data.length>=4) { const y = parseInt(g.data.slice(0,4),10); if (!isNaN(y)) anosSet.add(y); } });
  const anualLabels = Array.from(anosSet).sort((a,b)=>a-b).map(String);
  const anualValores = anualLabels.map(yr => lista.filter(o=>(o.data||'').startsWith(yr)).reduce((s,o)=>s+(Number(o.total)||0),0));
  const anualGastos = anualLabels.map(yr => gastosTodosAtivos.filter(g=>(g.data||'').startsWith(yr)).reduce((s,g)=>s+(Number(g.valor)||0),0));
  const anualLucro = anualValores.map((v, i) => v - anualGastos[i]);

  const ordensNoPeriodo = range.ativo ? ordens.filter(o => matchRange(o.data)) : (relModo === 'mes' ? ordens.filter(o=>(o.data||'').startsWith(ymSel)) : (relModo === 'ano' ? ordens.filter(o=>(o.data||'').startsWith(`${anoSel}-`)) : ordens));
  const statusContagem = { 'Concluída':0, 'Concluída - NF não emitida':0, 'Concluída - Erro CPF/CNPJ':0 };
  ordensNoPeriodo.forEach(o => { if (statusContagem[o.status] !== undefined) statusContagem[o.status]++; });
  const erroDocOrdens = ordensNoPeriodo.filter(o => o.status === 'Concluída - Erro CPF/CNPJ').sort((a,b) => (b.data||'').localeCompare(a.data||''));
  const periodoTexto = range.ativo ? (range.isSingle ? formatDateBr(range.ini) : `${formatDateBr(range.ini)} a ${formatDateBr(range.fim)}`) : (relModo==='mes'?`${mesNome} de ${anoSel}`:(relModo==='ano'?`Ano de ${anoSel}`:'Todos os Anos'));
  return {
    opts, range, listaPeriodo, gastosPeriodo, gastosPeriodoTodos, erroDocOrdens, periodoTexto, mesNome, anoSel,
    kpis:{ totalPeriodo, qtdPeriodo, totalGastos, qtdGastos:gastosPeriodo.length, lucroPeriodo, totalContabilPeriodo, totalInssPeriodo, totalImpostosPeriodo, totalProlaborePeriodo, totalAfiacao, qtdAfiacao, totalVendas, qtdVendas, ticketMedio, qtdSemNfPeriodo, qtdErroDocPeriodo },
    diario:{labels:diarioLabels,valores:diarioValores,gastos:diarioGastos},
    semanal:{labels:semanalLabels,valores:semanalValores,gastos:semanalGastos},
    mensal:{labels:mensalLabels,valores:mensalValores,gastos:mensalGastos,lucro:mensalLucro},
    anual:{labels:anualLabels,valores:anualValores,gastos:anualGastos,lucro:anualLucro},
    statusContagem,
    topProdutos:Object.values(prodMap).sort((a,b)=>b.total-a.total),
    topCidades:Object.values(cidMap).sort((a,b)=>b.total-a.total),
    gastosPorCat:Object.values(catMap).sort((a,b)=>b.total-a.total)
  };
}
function createOrUpdateChart(k, id, cfg) { if (typeof Chart === 'undefined') return; if (chartInstances[k]) chartInstances[k].destroy(); chartInstances[k] = new Chart(document.getElementById(id).getContext('2d'), cfg); }
function tooltipMoneyOptions(extraOpts = {}, showLegend = false) {
  const dark = document.body.classList.contains('dark'), txtCol = dark ? '#82ad8a' : '#404040', gridCol = dark ? '#2a3a2f' : '#c0c0c0', legCol = dark ? '#d6f5dc' : '#000';
  return {
    responsive:true, maintainAspectRatio:false,
    plugins:{
      legend:{ display: showLegend, position:'bottom', labels:{ color: legCol, boxWidth: 12 } },
      tooltip:{ callbacks:{ label:c=>` ${c.dataset.label ? c.dataset.label + ': ' : ''}${formatMoney(c.parsed.y)}` } }
    },
    scales:{ x:{ ticks:{ color:txtCol }, grid:{ color:gridCol } }, y:{ beginAtZero:true, ticks:{ color:txtCol, callback:v=>'R$ '+Number(v).toLocaleString('pt-BR') }, grid:{ color:gridCol } } },
    ...extraOpts
  };
}
function renderRelatorios() {
  const d = calcularDadosRelatorio(), dark = document.body.classList.contains('dark');
  const borderBar = dark ? '#0c120e' : '#000';
  const colFat = dark ? '#26b85a' : '#000080';
  const colGas = dark ? '#ff6666' : '#800000';
  const colLuc = dark ? '#39ff78' : '#006600';

  document.getElementById('kpi-1-label').textContent = d.range.ativo ? `Faturamento (${d.periodoTexto})` : (relModo==='mes'?`Faturamento (${d.mesNome}/${d.anoSel})`:(relModo==='ano'?`Faturamento (${d.anoSel})`:'Faturamento Total'));
  document.getElementById('kpi-1-val').textContent = formatMoney(d.kpis.totalPeriodo);
  document.getElementById('kpi-1-sub').textContent = `${d.kpis.qtdPeriodo} ${d.range.isSingle ? 'OS no dia' : 'OS no período'}`;

  const descParts = ['Operacional'];
  if (d.opts.contabil) descParts.push('Contáb.');
  if (d.opts.inss) descParts.push('INSS');
  if (d.opts.impostos) descParts.push('Impostos');
  if (d.opts.prolabore) descParts.push('Pró-labore');
  document.getElementById('kpi-5-val').textContent = formatMoney(d.kpis.totalGastos);
  document.getElementById('kpi-5-sub').textContent = `${d.kpis.qtdGastos} lanç. (${descParts.join(' + ')})`;

  const lucroEl = document.getElementById('kpi-6-val'), lucroCard = document.getElementById('kpi-lucro-card');
  const lucroLbl = document.getElementById('kpi-6-label'), lucroSub = document.getElementById('kpi-6-sub');
  if (lucroLbl) lucroLbl.textContent = d.opts.prolabore ? 'Caixa após Pró-labore' : 'Lucro da Empresa';
  lucroEl.textContent = formatMoney(d.kpis.lucroPeriodo);
  lucroEl.style.color = d.kpis.lucroPeriodo < 0 ? 'var(--danger)' : 'var(--success)';
  lucroCard.className = `kpi-card ${d.kpis.lucroPeriodo < 0 ? 'red' : 'green'}`;
  if (lucroSub) {
    if (!d.opts.prolabore && d.kpis.totalProlaborePeriodo > 0) {
      const caixaFinal = d.kpis.lucroPeriodo - d.kpis.totalProlaborePeriodo;
      lucroSub.textContent = `Após pró-labore (${formatMoney(d.kpis.totalProlaborePeriodo)}): ${formatMoney(caixaFinal)}`;
    } else {
      const fora = [];
      if (!d.opts.contabil && d.kpis.totalContabilPeriodo > 0) fora.push(`Contáb.: ${formatMoney(d.kpis.totalContabilPeriodo)}`);
      if (!d.opts.inss && d.kpis.totalInssPeriodo > 0) fora.push(`INSS: ${formatMoney(d.kpis.totalInssPeriodo)}`);
      if (!d.opts.impostos && d.kpis.totalImpostosPeriodo > 0) fora.push(`Imp.: ${formatMoney(d.kpis.totalImpostosPeriodo)}`);
      lucroSub.textContent = fora.length ? `Fora: ${fora.join(' • ')}` : 'Faturamento − Gastos';
    }
  }

  document.getElementById('kpi-2-val').textContent = formatMoney(d.kpis.totalAfiacao); document.getElementById('kpi-2-sub').textContent = `${d.kpis.qtdAfiacao} tesoura(s) afiada(s)`;
  document.getElementById('kpi-3-val').textContent = formatMoney(d.kpis.totalVendas); document.getElementById('kpi-3-sub').textContent = `${d.kpis.qtdVendas} tesoura(s) vendida(s)`;
  document.getElementById('kpi-4-val').textContent = formatMoney(d.kpis.ticketMedio);
  document.getElementById('kpi-4-sub').textContent = d.kpis.qtdErroDocPeriodo > 0 ? `${d.kpis.qtdSemNfPeriodo} sem NF • ${d.kpis.qtdErroDocPeriodo} erro CPF/CNPJ` : `${d.kpis.qtdSemNfPeriodo} ${d.range.isSingle ? 'OS sem NF no dia' : 'OS sem NF emitida'}`;
  document.getElementById('chart-status-sub').textContent = d.periodoTexto;
  document.getElementById('rel-prod-sub').textContent = d.periodoTexto;
  const relCidSub = document.getElementById('rel-cid-sub'); if (relCidSub) relCidSub.textContent = d.periodoTexto;
  const relCatSub = document.getElementById('rel-cat-sub'); if (relCatSub) relCatSub.textContent = d.periodoTexto;

  const diaCard = document.getElementById('rel-dia-ordens-card');
  if (d.range.ativo) {
    diaCard.style.display = 'block';
    document.getElementById('rel-dia-ordens-titulo').textContent = d.range.isSingle ? `Ordens do Dia ${formatDateBr(d.range.ini)}` : `Ordens de ${d.periodoTexto}`;
    document.getElementById('rel-dia-ordens-sub').textContent = `${d.listaPeriodo.length} ordem(ns) • Gastos: ${formatMoney(d.kpis.totalGastos)} • Lucro: ${formatMoney(d.kpis.lucroPeriodo)}`;
    document.getElementById('rel-dia-ordens-tbody').innerHTML = !d.listaPeriodo.length
      ? `<tr><td colspan="6" class="empty-state">Nenhuma ordem registrada em ${d.periodoTexto}.</td></tr>`
      : d.listaPeriodo.map(o => {
          const cliCad = o.clienteId ? clientes.find(c => c.id === o.clienteId) : null, cpfDoc = o.cliente?.cpfCnpj || cliCad?.cpfCnpj || '';
          const cpfHtml = cpfDoc ? `<div style="font-size:0.78rem; color:var(--muted); cursor:pointer; margin-top:2px;" onclick="copiarCpfOs('${o.id}')" title="Toque para copiar CPF/CNPJ">📋 ${escapeHtml(cpfDoc)}</div>` : '';
          return `<tr><td><strong>${escapeHtml(o.numero)}</strong></td><td>${formatDateBr(o.data)}</td><td><div>${escapeHtml(o.cliente?.nome) || '<span style="color:#94a3b8">(Não informado)</span>'}</div>${cpfHtml}</td><td>${(o.itens && o.itens.length) ? o.itens.map(i => `${i.qtd}x ${escapeHtml(i.produto)}`).join(', ') : '—'}</td><td>${badgeStatus(o.status)}</td><td style="text-align:right;"><strong>${formatMoney(o.total)}</strong></td></tr>`;
        }).join('');
  } else diaCard.style.display = 'none';

  const erroCard = document.getElementById('rel-erro-doc-card');
  if (d.erroDocOrdens.length) {
    erroCard.style.display = 'block';
    const totalPreso = d.erroDocOrdens.reduce((s, o) => s + (Number(o.total) || 0), 0);
    document.getElementById('rel-erro-doc-sub').textContent = `${d.erroDocOrdens.length} ordem(ns) com CPF/CNPJ errado em ${d.periodoTexto} (Total: ${formatMoney(totalPreso)})`;
    document.getElementById('rel-erro-doc-tbody').innerHTML = d.erroDocOrdens.map(o => {
      const cliCad = o.clienteId ? clientes.find(c => c.id === o.clienteId) : null, cpfDoc = o.cliente?.cpfCnpj || cliCad?.cpfCnpj || '(Sem documento)';
      return `<tr><td><strong>${escapeHtml(o.numero)}</strong></td><td>${formatDateBr(o.data)}</td><td><div><strong>${escapeHtml(o.cliente?.nome) || '(Não informado)'}</strong></div><div style="font-size:0.78rem; color:var(--danger); cursor:pointer;" onclick="copiarCpfOs('${o.id}')" title="Toque para copiar">⚠️ ${escapeHtml(cpfDoc)}</div></td><td><strong>${formatMoney(o.total)}</strong></td><td style="text-align:right; white-space:nowrap;"><button type="button" class="btn btn-outline btn-sm" onclick="pedirCpfWhatsApp('${o.id}')">💬 Pedir CPF</button> <button type="button" class="btn btn-success btn-sm" onclick="toggleStatusConcluida('${o.id}')">✅ NF</button></td></tr>`;
    }).join('');
  } else erroCard.style.display = 'none';

  if (relModo === 'mes') {
    document.getElementById('chart-diario-sub').textContent = `${d.mesNome} de ${d.anoSel} (toque na barra para filtrar)`;
    document.getElementById('chart-semanal-sub').textContent = `Semanas de ${d.mesNome} de ${d.anoSel}`;
    const ymChart = `${d.anoSel}-${document.getElementById('rel-mes').value}`;
    const diarioColors = d.diario.labels.map(lbl => !d.range.ativo ? colFat : (`${ymChart}-${lbl}` >= d.range.ini && `${ymChart}-${lbl}` <= d.range.fim ? colLuc : 'rgba(128,128,128,0.35)'));
    createOrUpdateChart('diario','chart-diario',{
      type:'bar',
      data:{ labels:d.diario.labels, datasets:[
        { label:'Faturamento', data:d.diario.valores, backgroundColor:diarioColors, borderColor: borderBar, borderWidth:1, borderRadius:0 },
        { label:'Gastos', data:d.diario.gastos, backgroundColor:colGas, borderColor: borderBar, borderWidth:1, borderRadius:0 }
      ] },
      options:tooltipMoneyOptions({ onClick: (evt, els) => { if (els && els.length > 0) { const diaStr = d.diario.labels[els[0].index]; document.getElementById('rel-dia-ini').value = `${d.anoSel}-${document.getElementById('rel-mes').value}-${diaStr}`; document.getElementById('rel-dia-fim').value = ''; onRelDiaChange(); } } }, true)
    });
    createOrUpdateChart('semanal','chart-semanal',{
      type:'bar',
      data:{ labels:d.semanal.labels, datasets:[
        { label:'Faturamento', data:d.semanal.valores, backgroundColor: dark ? '#c084fc' : '#4b0082', borderColor: borderBar, borderWidth:1, borderRadius:0 },
        { label:'Gastos', data:d.semanal.gastos, backgroundColor: colGas, borderColor: borderBar, borderWidth:1, borderRadius:0 }
      ] },
      options:tooltipMoneyOptions({}, true)
    });
  } else if (relModo === 'ano') {
    document.getElementById('chart-mensal-sub').textContent = `Janeiro a Dezembro de ${d.anoSel}`;
    createOrUpdateChart('mensal','chart-mensal',{
      type:'bar',
      data:{ labels:d.mensal.labels, datasets:[
        { label:'Faturamento', data:d.mensal.valores, backgroundColor: colFat, borderColor: borderBar, borderWidth:1 },
        { label:'Gastos', data:d.mensal.gastos, backgroundColor: colGas, borderColor: borderBar, borderWidth:1 },
        { label:'Lucro', data:d.mensal.lucro, backgroundColor: colLuc, borderColor: borderBar, borderWidth:1 }
      ] },
      options:tooltipMoneyOptions({}, true)
    });
  } else {
    createOrUpdateChart('anual','chart-anual',{
      type:'bar',
      data:{ labels:d.anual.labels, datasets:[
        { label:'Faturamento', data:d.anual.valores, backgroundColor: dark ? '#ffbb33' : '#804000', borderColor: borderBar, borderWidth:1 },
        { label:'Gastos', data:d.anual.gastos, backgroundColor: colGas, borderColor: borderBar, borderWidth:1 },
        { label:'Lucro', data:d.anual.lucro, backgroundColor: colLuc, borderColor: borderBar, borderWidth:1 }
      ] },
      options:tooltipMoneyOptions({}, true)
    });
  }

  createOrUpdateChart('status','chart-status',{
    type:'doughnut',
    data:{ labels:['Concluída','Concluída - NF não emitida','Erro CPF/CNPJ (NF)'], datasets:[{ data:[d.statusContagem['Concluída'], d.statusContagem['Concluída - NF não emitida'], d.statusContagem['Concluída - Erro CPF/CNPJ']], backgroundColor: dark ? ['#39ff78','#ffbb33','#ff6666'] : ['#008000','#804000','#800000'], borderWidth:1, borderColor: borderBar }] },
    options:{ responsive:true, maintainAspectRatio:false, plugins:{ legend:{ position:'bottom', labels:{ color: dark ? '#d6f5dc' : '#000' } } } }
  });

  document.getElementById('rel-top-produtos-tbody').innerHTML = !d.topProdutos.length ? `<tr><td colspan="3" class="empty-state">Nenhum item faturado neste período.</td></tr>`
    : d.topProdutos.map(p => `<tr><td><strong>${escapeHtml(p.nome)}</strong></td><td style="text-align:center;">${p.qtd}</td><td style="text-align:right;"><strong>${formatMoney(p.total)}</strong></td></tr>`).join('');

  const cidTbody = document.getElementById('rel-top-cidades-tbody');
  if (cidTbody) {
    cidTbody.innerHTML = !d.topCidades.length ? `<tr><td colspan="3" class="empty-state">Nenhuma ordem faturada neste período.</td></tr>`
      : d.topCidades.slice(0, 30).map(c => {
          const pct = d.kpis.totalPeriodo > 0 ? Math.round((c.total / d.kpis.totalPeriodo) * 100) : 0;
          return `<tr><td><strong>${escapeHtml(c.nome)}</strong></td><td style="text-align:center;">${c.qtd}</td><td style="text-align:right;"><strong>${formatMoney(c.total)}</strong> <span style="font-size:11px; color:var(--muted);">(${pct}%)</span></td></tr>`;
        }).join('');
  }

  const catTbody = document.getElementById('rel-gastos-cat-tbody');
  if (catTbody) {
    const somaTodosGastos = d.gastosPorCat.reduce((s, x) => s + x.total, 0);
    catTbody.innerHTML = !d.gastosPorCat.length ? `<tr><td colspan="3" class="empty-state">Nenhum gasto lançado neste período.</td></tr>`
      : d.gastosPorCat.map(cat => {
          const pct = somaTodosGastos > 0 ? Math.round((cat.total / somaTodosGastos) * 100) : 0;
          const tagFora = !cat.ativo ? ` <span class="badge badge-sem-nf" title="Desmarcado acima — não está sendo descontado do lucro">fora do lucro</span>` : '';
          return `<tr style="${!cat.ativo ? 'opacity:0.72;' : ''}"><td><strong>${escapeHtml(cat.nome)}</strong>${tagFora}</td><td style="text-align:center;">${cat.qtd}</td><td style="text-align:right;"><strong style="color:var(--danger);">${formatMoney(cat.total)}</strong> <span style="font-size:11px; color:var(--muted);">(${pct}%)</span></td></tr>`;
        }).join('');
  }
}

function exportarRelatorioExcel() {
  if (!checkXlsxLoaded()) return;
  const d = calcularDadosRelatorio(), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet([{
    'Período': d.periodoTexto,
    'Faturamento Bruto (R$)': d.kpis.totalPeriodo,
    'Gastos Considerados (R$)': d.kpis.totalGastos,
    'Lucro Líquido (R$)': d.kpis.lucroPeriodo,
    'Honorário Contábil (R$)': d.kpis.totalContabilPeriodo,
    'INSS (R$)': d.kpis.totalInssPeriodo,
    'Impostos (R$)': d.kpis.totalImpostosPeriodo,
    'Pró-labore Sócios (R$)': d.kpis.totalProlaborePeriodo,
    'Qtd OS': d.kpis.qtdPeriodo
  }]), 'Resumo');
  if (d.topCidades.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.topCidades.map(c=>({'Cidade':c.nome,'Qtd OS':c.qtd,'Total Faturado (R$)':c.total}))), 'Por Cidade');
  if (d.gastosPorCat.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.gastosPorCat.map(c=>({'Categoria':c.nome,'Lançamentos':c.qtd,'Total (R$)':c.total,'Incluído no Lucro':c.ativo?'Sim':'Não'}))), 'Gastos por Categoria');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.diario.labels.map((dia,i)=>({'Dia':`${dia}/${document.getElementById('rel-mes').value}/${d.anoSel}`,'Faturamento (R$)':d.diario.valores[i],'Gastos (R$)':d.diario.gastos[i],'Lucro (R$)':d.diario.valores[i]-d.diario.gastos[i]}))), 'Diario');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.semanal.labels.map((s,i)=>({'Semana':s,'Faturamento (R$)':d.semanal.valores[i],'Gastos (R$)':d.semanal.gastos[i],'Lucro (R$)':d.semanal.valores[i]-d.semanal.gastos[i]}))), 'Semanal');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.mensal.labels.map((m,i)=>({'Mês':`${m}/${d.anoSel}`,'Faturamento (R$)':d.mensal.valores[i],'Gastos (R$)':d.mensal.gastos[i],'Lucro (R$)':d.mensal.lucro[i]}))), 'Mensal');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.anual.labels.map((a,i)=>({'Ano':a,'Faturamento (R$)':d.anual.valores[i],'Gastos (R$)':d.anual.gastos[i],'Lucro (R$)':d.anual.lucro[i]}))), 'Anual');
  if (d.gastosPeriodoTodos.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(d.gastosPeriodoTodos.map(g=>({'Data':formatDateBr(g.data),'Categoria':g.categoria,'Descrição':g.descricao||'','Valor (R$)':Number(g.valor)||0}))), 'Gastos');
  XLSX.writeFile(wb, `relatorio_faturamento_${todayIso()}.xlsx`); showToast('Relatório exportado!');
}

// ================= ASSISTENTE GEMINI =================
function toggleGeminiKeyVis() { const inp = document.getElementById('emp-gemini-key'), btn = document.getElementById('toggle-gem-key-btn'); if (inp.type === 'password') { inp.type = 'text'; btn.textContent = '🙈'; } else { inp.type = 'password'; btn.textContent = '👁️'; } }
function handleSaveGeminiKey(e) {
  e.preventDefault(); if (!currentUser) return;
  const key = document.getElementById('emp-gemini-key').value.trim(), dados = { ...empresa, geminiKey: key }; empresa = dados;
  userRef().collection('config').doc('empresa').set(dados).catch(() => showToast('Erro ao salvar chave.', 'error'));
  document.getElementById('gem-test-status').textContent = '';
  showToast(key ? (navigator.onLine ? 'Chave Gemini salva na sua conta!' : 'Chave salva no aparelho!') : 'Chave Gemini removida.', navigator.onLine ? 'success' : 'warn');
}
function isRateLimitError(status, msg) { return status === 429 || /quota|rate.?limit|resource.?exhausted|too many requests/i.test(msg || ''); }
async function testarConexaoGemini() {
  const key = document.getElementById('emp-gemini-key').value.trim() || empresa.geminiKey || '', statusEl = document.getElementById('gem-test-status');
  if (!key) { showToast('Cole sua chave do Gemini acima primeiro.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Sem internet para testar.', 'error'); return; }
  const btn = document.getElementById('btn-test-gemini'); btn.disabled = true; btn.textContent = '⏳ Testando...';
  statusEl.style.color = 'var(--muted)'; statusEl.textContent = '⏳ Testando conexão com raciocínio HIGH ativo...';
  try {
    const resp = await chamarApiGemini(key, 'Responda apenas: OK, conectado!', false, true);
    statusEl.style.color = 'var(--success)'; statusEl.innerHTML = `✅ <strong>Conectado e funcionando com HIGH!</strong> Resposta: "${escapeHtml(resp.texto)}"`;
    showToast('✅ Conexão com Gemini funcionando!');
  } catch (err) {
    statusEl.style.color = 'var(--danger)'; statusEl.innerHTML = `❌ <strong>Falha na conexão:</strong> ${escapeHtml(err.message || 'Erro ao conectar com o Gemini.')}`;
    showToast('Falha ao conectar com o Gemini.', 'error');
  } finally { btn.disabled = false; btn.textContent = '🧪 Testar Conexão'; }
}
function abrirGeminiModal(atalhoAuto = '') {
  const temChave = !!(empresa.geminiKey && empresa.geminiKey.trim());
  document.getElementById('gem-no-key-box').style.display = temChave ? 'none' : 'block';
  document.getElementById('gem-ready-box').style.display = temChave ? 'flex' : 'none';
  document.getElementById('gemini-modal').classList.add('open');
  if (temChave && atalhoAuto) executarAtalhoGemini(atalhoAuto);
}
function fecharGeminiModal() { document.getElementById('gemini-modal').classList.remove('open'); }
function irParaConfigGemini() { fecharGeminiModal(); switchTab('config'); document.getElementById('emp-gemini-key').focus(); }
function limparChatGemini() { gemHistorico = []; gemRespostasTexto = {}; document.getElementById('gem-messages').innerHTML = `<div class="gem-msg ai">Conversa limpa! Escolha um atalho acima ou faça uma pergunta sobre sua agenda, espera, clientes ou finanças.</div>`; }
function formatGeminiMarkdown(raw) {
  let html = escapeHtml(raw || '');
  html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*/g, '$1<em>$2</em>');
  html = html.replace(/`([^`\n]+?)`/g, '<code>$1</code>');
  return html.replace(/\n/g, '<br>');
}
function copiarRespostaGemini(msgId) { const txt = gemRespostasTexto[msgId]; if (!txt) return; navigator.clipboard.writeText(txt).then(() => showToast('Resposta copiada!')).catch(() => showToast('Não foi possível copiar.', 'error')); }
function montarContextoNegocioResumo() {
  const hoje = todayIso(), dHoje = new Date(), dLim = new Date(dHoje); dLim.setDate(dLim.getDate() + 7); const limIso = toIsoDate(dLim);
  const agProx = agenda.filter(a => a.status !== 'Cancelado' && (a.data === agDiaSel || (a.data >= hoje && a.data <= limIso))).slice(0, 35)
    .map(a => `${formatDateBr(a.data)} ${a.hora} | ${a.clienteNome} | ${a.servico} | Local: ${a.endereco || 'não informado'} | Status: ${a.status}${a.observacao ? ` | Obs: ${a.observacao}` : ''}`);
  const espLista = espera.filter(x => x.status === 'Aguardando').slice(0, 30)
    .map(x => `${x.cidade}${x.estado ? `-${x.estado}` : ''} | ${x.clienteNome} | ${x.servico} | Prioridade: ${x.prioridade} | Desde: ${formatDateBr(x.data)}${x.observacao ? ` | Obs: ${x.observacao}` : ''}`);
  const mesAtual = hoje.slice(0, 7), dtAnt = new Date(dHoje.getFullYear(), dHoje.getMonth() - 1, 1), mesAnt = `${dtAnt.getFullYear()}-${String(dtAnt.getMonth() + 1).padStart(2, '0')}`;
  const resumoMes = (ym) => {
    const osM = ordens.filter(o => (o.data || '').startsWith(ym)), gaM = gastos.filter(g => (g.data || '').startsWith(ym));
    const fat = osM.reduce((s, o) => s + (Number(o.total) || 0), 0), gas = gaM.reduce((s, g) => s + (Number(g.valor) || 0), 0);
    const semNf = osM.filter(o => o.status === 'Concluída - NF não emitida').length, erroCpf = osM.filter(o => o.status === 'Concluída - Erro CPF/CNPJ').length;
    const cats = {}; gaM.forEach(g => { cats[g.categoria] = (cats[g.categoria] || 0) + (Number(g.valor) || 0); });
    let qAfi = 0, qVen = 0; osM.forEach(o => (o.itens || []).forEach(i => { if (i.produto === 'Afiação de Tesouras') qAfi += Number(i.qtd) || 0; if (i.produto === 'Vendas de Tesouras') qVen += Number(i.qtd) || 0; }));
    return { mes: ym, qtdOS: osM.length, semNF: semNf, erroCPF: erroCpf, faturamento: fat.toFixed(2), gastosTotal: gas.toFixed(2), lucro: (fat - gas).toFixed(2), afiacoesQtd: qAfi, vendasQtd: qVen, gastosPorCategoria: cats };
  };
  const porDiaSem = DIAS_SEMANA.map((nome) => ({ dia: nome, total: 0, qtd: 0 }));
  ordens.forEach(o => { if (!o.data) return; const [y, m, d] = o.data.split('-').map(Number), dw = new Date(y, m - 1, d).getDay(); if (!isNaN(dw)) { porDiaSem[dw].total += Number(o.total) || 0; porDiaSem[dw].qtd++; } });
  const { mapId, mapCpf, mapTel, mapNome } = calcularResumoClientes();
  const listaStats = clientes.map(c => {
    const st = mapId[c.id] || mapCpf[normalizarCpfCnpjChave(c.cpfCnpj)] || mapTel[normalizarTelefoneChave(c.telefone)] || mapNome[normText(c.nome)]; if (!st) return null;
    return { nome: (c.nome || 'Cliente').slice(0, 45), cidade: [c.cidade, c.estado].filter(Boolean).join('-'), qtdOS: st.qtd, totalGasto: Number(st.total.toFixed(2)), ultimaVisita: formatDateBr(st.ultima), diasSemRetorno: diasDesde(st.ultima) };
  }).filter(Boolean);
  const reativar = listaStats.filter(x => x.diasSemRetorno >= 60).sort((a, b) => b.totalGasto - a.totalGasto).slice(0, 12);
  const topCli = [...listaStats].sort((a, b) => b.totalGasto - a.totalGasto).slice(0, 8);
  const ultimosGastos = gastos.slice(0, 15).map(g => `${formatDateBr(g.data)} | ${g.categoria} | ${g.descricao || '-'} | R$ ${Number(g.valor || 0).toFixed(2)}`);
  return [
    `Data de hoje: ${formatDateBr(hoje)} (${DIAS_SEMANA[dHoje.getDay()]})`, `Dia aberto na Agenda: ${formatDateBr(agDiaSel)}`,
    `Resumo Financeiro Mês Atual: ${JSON.stringify(resumoMes(mesAtual))}`, `Resumo Financeiro Mês Anterior: ${JSON.stringify(resumoMes(mesAnt))}`,
    `Faturamento histórico por dia da semana: ${JSON.stringify(porDiaSem)}`,
    `Agenda selecionada e próximos 7 dias:\n${agProx.length ? agProx.join('\n') : 'Nenhum agendamento próximo.'}`,
    `Clientes na Lista de Espera (sem rota agendada ainda):\n${espLista.length ? espLista.join('\n') : 'Nenhum na espera.'}`,
    `Clientes há +60 dias sem retorno (top por valor):\n${reativar.length ? JSON.stringify(reativar) : 'Nenhum.'}`,
    `Top clientes gerais:\n${topCli.length ? JSON.stringify(topCli) : 'Sem histórico ainda.'}`,
    `Últimos gastos lançados:\n${ultimosGastos.length ? ultimosGastos.join('\n') : 'Nenhum gasto lançado.'}`
  ].join('\n\n');
}
async function chamarApiGemini(apiKey, promptUsuario, usarHistorico = false, modoTeste = false) {
  const contents = usarHistorico ? [...gemHistorico.slice(-6), { role: 'user', parts: [{ text: promptUsuario }] }] : [{ role: 'user', parts: [{ text: promptUsuario }] }];
  const payload = { contents, generationConfig: { temperature: 0.6, thinkingConfig: { thinkingLevel: 'HIGH' } } };
  if (!modoTeste) payload.systemInstruction = { parts: [{ text: `Você é um assistente prático e direto para um profissional brasileiro de Afiação de Tesouras e Venda de Tesouras que atende barbearias, salões e pet shops. Responda em português do Brasil, de forma objetiva, clara e amigável (fácil de ler no celular). Use os dados reais abaixo como base:\n\n${montarContextoNegocioResumo()}` }] };
  const body = JSON.stringify(payload);
  let ultimoErro = 'Não foi possível conectar ao Gemini.';
  for (const model of GEMINI_CADEIA_MODELOS) {
    try {
      const res = await fetchComTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }, 35000);
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const texto = data?.candidates?.[0]?.content?.parts?.filter(p => !p.thought && p.text).map(p => p.text).join('').trim() || data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
        if (texto) return { texto, modelo: model };
        ultimoErro = 'Resposta vazia recebida.'; continue;
      }
      const msgApi = data?.error?.message || `Erro ${res.status}`;
      if ((res.status === 400 && /api key/i.test(msgApi)) || res.status === 401 || res.status === 403) throw new Error('Chave da API Gemini inválida ou sem permissão. Confira na aba Config.');
      if (isRateLimitError(res.status, msgApi)) { ultimoErro = `Limite atingido no modelo ${model}.`; continue; }
      ultimoErro = msgApi;
    } catch (err) {
      if (err.message && (err.message.includes('Chave da API') || err.message.includes('API key'))) throw err;
      ultimoErro = err.message || ultimoErro;
    }
  }
  throw new Error(ultimoErro);
}
function executarAtalhoGemini(tipo) {
  const prompts = {
    rota: `Analise minha Agenda do dia ${formatDateBr(agDiaSel)} (e também hoje ${formatDateBr(todayIso())} se for diferente) e veja se há clientes na Lista de Espera. Sugira a melhor ordem de visita pelos endereços/cidades para economizar gasolina, aponte horários livres disponíveis (entre 08h e 19h) e dê uma dica rápida para aproveitar o dia.`,
    reativar: `Olhe os clientes que estão há mais de 60 dias sem retorno (priorizando quem já gastou mais). Liste até 5 nomes prioritários e escreva 3 modelos curtos e naturais de mensagem de WhatsApp para eu copiar e mandar para eles.`,
    financeiro: `Faça um Raio-X direto do meu mês atual comparado ao anterior: faturamento, afiações vs vendas, gastos por categoria, lucro líquido e pendências de NF/erro de CPF. Dê 3 sugestões práticas para melhorar meu lucro.`
  };
  if (prompts[tipo]) enviarPerguntaGemini(prompts[tipo]);
}
function handleEnviarGemini(e) { e.preventDefault(); const inp = document.getElementById('gem-prompt'), txt = inp.value.trim(); if (!txt) return; inp.value = ''; enviarPerguntaGemini(txt); }
async function enviarPerguntaGemini(pergunta) {
  if (gemOcupado) return;
  const key = (empresa.geminiKey || '').trim(); if (!key) { abrirGeminiModal(); return; }
  if (!navigator.onLine) { showToast('Você está offline. Conecte-se à internet para falar com o Gemini.', 'error'); return; }
  const box = document.getElementById('gem-messages'), btn = document.getElementById('gem-send-btn');
  const userDiv = document.createElement('div'); userDiv.className = 'gem-msg user'; userDiv.textContent = pergunta; box.appendChild(userDiv);
  const loadDiv = document.createElement('div'); loadDiv.className = 'gem-msg ai ai-loading'; loadDiv.textContent = '✨ Pensando...'; box.appendChild(loadDiv);
  box.scrollTop = box.scrollHeight; gemOcupado = true; btn.disabled = true;
  try {
    const resp = await chamarApiGemini(key, pergunta, true, false);
    gemHistorico.push({ role: 'user', parts: [{ text: pergunta }] }); gemHistorico.push({ role: 'model', parts: [{ text: resp.texto }] });
    const msgId = uid(); gemRespostasTexto[msgId] = resp.texto; loadDiv.className = 'gem-msg ai';
    loadDiv.innerHTML = `${formatGeminiMarkdown(resp.texto)}<div class="gem-copy-row"><button type="button" class="btn btn-outline btn-sm" style="font-size:0.75rem; padding:0.22rem 0.55rem;" onclick="copiarRespostaGemini('${msgId}')">📋 Copiar</button></div>`;
  } catch (err) {
    loadDiv.className = 'gem-msg ai'; loadDiv.style.borderColor = '#fca5a5'; loadDiv.style.color = '#991b1b';
    loadDiv.textContent = `⚠️ ${err.message || 'Erro ao consultar o Gemini.'}`;
  } finally { gemOcupado = false; btn.disabled = false; box.scrollTop = box.scrollHeight; }
}

// ================= CENTRAL DE CAMPANHAS WHATSAPP =================
function extrairPrimeiroNome(nomeCompleto) {
  const limpo = String(nomeCompleto || '').trim().replace(/^barbearia\s+/i, '').replace(/^sal[aã]o\s+/i, '');
  const p = limpo.split(/[\s\-\–\/]+/)[0];
  return p ? (p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()) : 'amigo';
}
function abrirModalCampanha() {
  carregarCidadesFiltroCampanha(); atualizarListaClientesCampanha();
  document.getElementById('camp-etapa-config').style.display = 'flex';
  document.getElementById('camp-etapa-esteira').style.display = 'none';
  document.getElementById('campanha-modal').classList.add('open');
}
function fecharModalCampanha() { document.getElementById('campanha-modal').classList.remove('open'); }
function carregarCidadesFiltroCampanha() {
  const sel = document.getElementById('camp-filtro-cidade'), cidadesMap = new Map();
  clientes.forEach(c => {
    const raw = String(c.cidade || '').trim(); if (!raw) return;
    const norm = normText(raw);
    if (!cidadesMap.has(norm)) cidadesMap.set(norm, { label: titleCaseBr(raw), norm, count: 0 });
    if (onlyDigits(c.telefone).length >= 10) cidadesMap.get(norm).count++;
  });
  const lista = Array.from(cidadesMap.values()).sort((a,b) => a.label.localeCompare(b.label));
  sel.innerHTML = `<option value="">Todas as Cidades (${lista.length} regiões)</option>` + lista.map(item => `<option value="${escapeHtml(item.norm)}">${escapeHtml(item.label)} (${item.count} com Whats)</option>`).join('');
}
function obterClientesElegiveisCampanha() {
  const cidadeNorm = document.getElementById('camp-filtro-cidade').value;
  return clientes.filter(c => onlyDigits(c.telefone).length >= 10 && (!cidadeNorm || normText(c.cidade) === cidadeNorm));
}
function atualizarListaClientesCampanha() {
  const elegiveis = obterClientesElegiveisCampanha(), box = document.getElementById('camp-clientes-lista');
  document.getElementById('camp-contagem-badge').textContent = `${elegiveis.length} cliente(s) com WhatsApp válido`;
  if (!elegiveis.length) { box.innerHTML = `<div style="color:var(--muted); text-align:center; padding:1rem;">Nenhum cliente com WhatsApp encontrado para essa região.</div>`; return; }
  box.innerHTML = elegiveis.map(c => {
    const loc = [c.cidade, c.endereco].filter(Boolean).join(' • ');
    return `<label class="camp-cli-row"><div style="display:flex; align-items:center; gap:0.45rem; overflow:hidden;"><input type="checkbox" class="camp-cli-check" value="${c.id}" checked /><span style="font-weight:600; white-space:nowrap; text-overflow:ellipsis; overflow:hidden;">${escapeHtml(c.nome || 'Cliente')}</span>${loc ? `<span style="font-size:0.75rem; color:var(--muted); white-space:nowrap;">(${escapeHtml(loc)})</span>` : ''}</div><span style="font-size:0.75rem; color:var(--muted); white-space:nowrap;">${escapeHtml(c.telefone)}</span></label>`;
  }).join('');
}
function toggleTodosClientesCampanha() {
  const checks = document.querySelectorAll('.camp-cli-check'); if (!checks.length) return;
  const todosMarcados = Array.from(checks).every(ch => ch.checked); checks.forEach(ch => ch.checked = !todosMarcados);
}
function gerarVariacaoFallbackLocal(primeiroNome, msgBase, index) {
  const saud = [`Fala ${primeiroNome}, beleza?`, `Opa ${primeiroNome}, tudo bem contigo?`, `Olá ${primeiroNome}, como vão as coisas por aí?`, `E aí ${primeiroNome}, tudo certo?`, `Fala meu parceiro ${primeiroNome}, tudo jóia?`, `Opa mestre ${primeiroNome}, beleza pura?`, `Olá ${primeiroNome}, passando rapidinho!`][index % 7];
  const trans = [`Dando uma passada aqui pra te avisar que`, `Tô montando minha rota e passando pra te falar que`, `Queria te dar um toque rápido:`, `Passando pra deixar avisado que`, `Escrevendo pra te adiantar que`][(index * 2) % 5];
  const fech = [`Se for precisar, me dá um toque aqui pra eu garantir seu horário!`, `Me avisa por aqui pra eu já reservar um espaço pra você na rota.`, `Qualquer coisa me dá um retorno pra gente já combinar direitinho, beleza?`, `Se tiver precisando de afiação ou quiser ver ferramentas novas, me avisa!`, `Fico no aguardo se quiser agendar!`][(index * 3) % 5];
  const limpo = msgBase.trim().replace(/^(olá|ola|fala|opa|bom dia|boa tarde|e aí)\b/i, '').replace(/^[\s,!.-]+/i, '');
  return `${saud}\n\n${trans} ${limpo}\n\n${fech}`;
}
async function gerarMensagensCampanha() {
  const msgBase = document.getElementById('camp-msg-base').value.trim();
  if (!msgBase) { showToast('Digite a mensagem base da campanha primeiro.', 'warn'); return; }
  const marcadosIds = Array.from(document.querySelectorAll('.camp-cli-check:checked')).map(ch => ch.value);
  if (!marcadosIds.length) { showToast('Selecione pelo menos um cliente para a campanha.', 'warn'); return; }
  const selecionados = clientes.filter(c => marcadosIds.includes(c.id)), btnGerar = document.getElementById('camp-btn-gerar');
  btnGerar.disabled = true; btnGerar.textContent = '✨ Gerando mensagens com IA...';
  campanhaFila = selecionados.map((c, i) => ({ id: c.id, nome: c.nome || 'Cliente', primeiroNome: extrairPrimeiroNome(c.nome), telefone: c.telefone, cidade: c.cidade || '', endereco: c.endereco || '', msg: gerarVariacaoFallbackLocal(extrairPrimeiroNome(c.nome), msgBase, i), status: 'pendente' }));
  const key = (empresa.geminiKey || '').trim();
  if (key && navigator.onLine) {
    for (let i = 0; i < campanhaFila.length; i += 15) {
      const fatia = campanhaFila.slice(i, i + 15);
      const promptLote = `Tenho uma campanha para clientes que já conhecem meu trabalho de Afiação e Venda de Tesouras.\nGere uma variação ÚNICA, natural e brasileira para CADA cliente abaixo.\nREGRAS:\n1. Inicie com saudação natural com o primeiro nome.\n2. Transmita o mesmo objetivo da mensagem base, mas mude sinônimos, ordem das frases e palavras para que NENHUMA mensagem fique igual.\n3. Seja direto, amigável e parceiro de barbearia/salão.\n4. Retorne ESTRITAMENTE um array JSON puro:\n[{"id":"id_do_cliente","msg":"texto completo"}]\nMENSAGEM BASE: "${msgBase}"\nCLIENTES: ${JSON.stringify(fatia.map(c => ({ id: c.id, primeiroNome: c.primeiroNome, nome: c.nome, cidade: c.cidade })))}`;
      try {
        const resp = await chamarApiGemini(key, promptLote, false, false);
        const matchJson = resp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim().match(/\[[\s\S]*\]/);
        if (matchJson) JSON.parse(matchJson[0]).forEach(item => { const t = campanhaFila.find(x => x.id === item.id); if (t && item.msg && item.msg.trim().length > 15) t.msg = item.msg.trim(); });
      } catch (err) { console.warn('Fallback local usado para o lote:', err); }
    }
  }
  campanhaIndex = 0; campanhaContadorEnvios = 0; btnGerar.disabled = false; btnGerar.textContent = '✨ Gerar Variações e Iniciar Esteira';
  document.getElementById('camp-etapa-config').style.display = 'none'; document.getElementById('camp-etapa-esteira').style.display = 'flex';
  renderEsteiraAtual();
}
function voltarParaConfigCampanha() { document.getElementById('camp-etapa-esteira').style.display = 'none'; document.getElementById('camp-etapa-config').style.display = 'flex'; }
function renderEsteiraAtual() {
  if (!campanhaFila.length) return;
  if (campanhaIndex < 0) campanhaIndex = 0; if (campanhaIndex >= campanhaFila.length) campanhaIndex = campanhaFila.length - 1;
  const total = campanhaFila.length, item = campanhaFila[campanhaIndex], pct = Math.round(((campanhaIndex + 1) / total) * 100);
  document.getElementById('camp-progresso-texto').textContent = `Cliente ${campanhaIndex + 1} de ${total}`;
  document.getElementById('camp-progresso-pct').textContent = `${pct}%`; document.getElementById('camp-progress-bar').style.width = `${pct}%`;
  document.getElementById('camp-card-nome').textContent = item.nome;
  const loc = [item.cidade, item.endereco].filter(Boolean).join(' • ');
  document.getElementById('camp-card-cidade').textContent = `${loc ? `${loc} • ` : ''}${formatarTelefoneBr(item.telefone)}`;
  const sb = document.getElementById('camp-card-status');
  if (item.status === 'enviado') { sb.className = 'badge badge-concluida'; sb.textContent = '✓ Enviado'; }
  else if (item.status === 'pulado') { sb.className = 'badge badge-cancelado'; sb.textContent = 'Pulado'; }
  else { sb.className = 'badge badge-sem-nf'; sb.textContent = 'Pendente'; }
  document.getElementById('camp-card-msg').value = item.msg;
}
function enviarWhatsClienteAtual() {
  if (!campanhaFila.length) return;
  const item = campanhaFila[campanhaIndex]; item.msg = document.getElementById('camp-card-msg').value.trim() || item.msg;
  abrirWhatsApp(item.telefone, item.msg);
  if (item.status !== 'enviado') { item.status = 'enviado'; campanhaContadorEnvios++; }
  if (campanhaContadorEnvios > 0 && campanhaContadorEnvios % 20 === 0) document.getElementById('camp-pause-box').style.display = 'flex';
  if (campanhaIndex < campanhaFila.length - 1) campanhaIndex++;
  renderEsteiraAtual();
}
function pularClienteAtual() { if (!campanhaFila.length) return; campanhaFila[campanhaIndex].status = 'pulado'; if (campanhaIndex < campanhaFila.length - 1) campanhaIndex++; renderEsteiraAtual(); }
function navegarEsteira(delta) { if (!campanhaFila.length) return; campanhaIndex += delta; renderEsteiraAtual(); }
function fecharPausaCampanha() { document.getElementById('camp-pause-box').style.display = 'none'; }

// ================= ATUALIZAÇÃO DE CADASTROS COM IA (BULK + NOVOS) =================
function encontrarClientePorInstaPessoalBulk(igPessoalRaw) {
  const handlesNovo = extrairListaInstagram('', igPessoalRaw).map(x => x.handle.toLowerCase());
  if (!handlesNovo.length) return null;
  for (const c of clientes) {
    const handlesCliPessoal = extrairListaInstagram('', c.instagramPessoal).map(x => x.handle.toLowerCase());
    if (handlesCliPessoal.some(h => handlesNovo.includes(h))) {
      return { cliente: c, motivo: 'Insta Pessoal' };
    }
  }
  return null;
}

function encontrarClientePorNomeBulk(nomeRaw, cpfDig, cnpjDig) {
  const nomeN = normText(nomeRaw);
  if (nomeN.length < 3) return null;

  const exatos = clientes.filter(c => normText(c.nome) === nomeN);
  if (exatos.length) {
    const semConflito = exatos.find(c => {
      const cCpf = normalizarCpfCnpjChave(getClienteCpf(c));
      const cCnpj = normalizarCpfCnpjChave(getClienteCnpj(c));
      if (cpfDig && cCpf && cCpf !== cpfDig) return false;
      if (cnpjDig && cCnpj && cCnpj !== cnpjDig) return false;
      return true;
    });
    return { cliente: semConflito || exatos[0], motivo: 'Nome exato' };
  }

  const tokensExt = Array.from(new Set(extrairTokensSignificativos(nomeRaw)));
  if (tokensExt.length < 2) return null;

  let melhor = null;
  clientes.forEach(c => {
    const tokensCli = Array.from(new Set(extrairTokensSignificativos(c.nome)));
    if (tokensCli.length < 2) return;
    let matches = 0;
    tokensExt.forEach(w1 => {
      if (tokensCli.some(w2 => w1 === w2 || (w1.length >= 4 && w2.startsWith(w1)) || (w2.length >= 4 && w1.startsWith(w2)))) {
        matches++;
      }
    });
    const minReq = Math.min(2, tokensExt.length, tokensCli.length);
    if (matches < 2 || matches < minReq) return;

    const cCpf = normalizarCpfCnpjChave(getClienteCpf(c));
    const cCnpj = normalizarCpfCnpjChave(getClienteCnpj(c));
    const conflitoDoc = (cpfDig && cCpf && cCpf !== cpfDig) || (cnpjDig && cCnpj && cCnpj !== cnpjDig);

    let score = matches * 20 - Math.abs(tokensCli.length - tokensExt.length) * 2;
    if (!conflitoDoc) score += 30;
    if (c.telefone) score += 4;
    if (c.cidade) score += 3;
    if (!melhor || score > melhor.score) melhor = { cliente: c, score };
  });

  return melhor ? { cliente: melhor.cliente, motivo: 'Nome parecido' } : null;
}

function abrirModalBulkIa() {
  document.getElementById('bulk-texto-anotacoes').value = '';
  const selModo = document.getElementById('bulk-modo-analise');
  if (selModo) selModo.value = 'auto';
  document.getElementById('bulk-etapa-input').style.display = 'flex';
  document.getElementById('bulk-etapa-revisao').style.display = 'none';
  bulkIaAlteracoes = []; document.getElementById('bulk-ia-modal').classList.add('open');
}
function fecharModalBulkIa() { document.getElementById('bulk-ia-modal').classList.remove('open'); }
function voltarParaInputBulkIa() { document.getElementById('bulk-etapa-revisao').style.display = 'none'; document.getElementById('bulk-etapa-input').style.display = 'flex'; }

function toggleTodosBulkIa(checked) {
  bulkIaAlteracoes.forEach(item => {
    if (item.modo === 'novo' || (item.encontrado && item.mudancas.length > 0)) {
      item.checked = !!checked;
    }
  });
  document.querySelectorAll('.bulk-item-check').forEach(ch => {
    if (!ch.disabled) ch.checked = !!checked;
  });
}

function onBulkItemCheckChange(idx, checked) {
  if (bulkIaAlteracoes[idx]) bulkIaAlteracoes[idx].checked = !!checked;
}

function toggleModoBulkIa(idx) {
  const item = bulkIaAlteracoes[idx];
  if (!item || !item.encontrado) return;
  item.modo = item.modo === 'novo' ? 'atualizar' : 'novo';
  item.checked = item.modo === 'novo' ? true : (!item.conflito && item.mudancas.length > 0);
  renderTabelaRevisaoBulkIa();
}

async function processarAnotacoesBulkIa() {
  const texto = document.getElementById('bulk-texto-anotacoes').value.trim();
  if (!texto) { showToast('Cole o texto das anotações primeiro.', 'warn'); return; }
  const key = (empresa.geminiKey || '').trim();
  if (!key) { showToast('Configure sua chave Gemini na aba Config para usar a IA.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Sem internet para processar com a IA.', 'error'); return; }

  const modoAnalise = document.getElementById('bulk-modo-analise')?.value || 'auto';
  const btn = document.getElementById('bulk-btn-processar');
  btn.disabled = true; btn.textContent = '✨ Extraindo dados com IA...';

  const promptIa = `Você é um extrator de dados cadastrais para uma empresa de Afiação de Tesouras (atende barbearias, salões e pet shops no Brasil).
Recebi anotações brutas, mensagens do WhatsApp, tabelas ou linhas de extrato bancário PIX contendo até dezenas de clientes.
Extraia CADA cliente em um objeto separado do array JSON.
REGRAS:
1. Separe cada pessoa/empresa corretamente (linhas em branco ou novos CPFs indicam novo cliente). NUNCA junte dois CPFs diferentes no mesmo objeto!
2. Se houver um cabeçalho compartilhado no topo de uma lista (ex: "Barbearia West - Av. 20 de Setembro, 1516 - @barbearia.west:" seguido de "1. Mateus...", "2. Maicon..."), repita o endereço, cidade, UF e o @ da empresa (em "instagram") para cada profissional listado abaixo, mantendo nome, CPF, telefone e @ pessoal ("instagramPessoal") individuais.
3. Separe documentos pelo tamanho: 11 dígitos vai em "cpf"; 14 dígitos vai em "cnpj". Se a mesma pessoa citar os dois, preencha ambos.
4. Extraia: "nome", "cpf", "cnpj", "telefone", "instagram" (perfil de trabalho/salão; se houver só 1 sem especificar, use este), "instagramPessoal" (perfil pessoal da pessoa, se houver), "endereco", "cidade" (em Title Case), "estado" (UF maiúscula).
5. Se o texto for tabela ou extrato bancário, IGNORE textos explicativos ou operacionais como "Cadastrado só com o CNPJ...", "sem CPF", "RECEBIMENTO PIX", "PIX_CRED", datas de pagamento e valores em R$.
6. Se um campo não foi citado, deixe "". NÃO invente dados.
7. Retorne ESTRITAMENTE um array JSON puro (sem markdown):
[{"nome":"","cpf":"","cnpj":"","instagram":"","instagramPessoal":"","telefone":"","endereco":"","cidade":"","estado":""}]

TEXTO:
${texto}`;
  try {
    const resp = typeof chamarApiGeminiComPdf === 'function'
      ? await chamarApiGeminiComPdf(key, promptIa, '')
      : await chamarApiGemini(key, promptIa, false, false);
    const matchJson = resp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim().match(/\[[\s\S]*\]/);
    if (!matchJson) throw new Error('A IA não conseguiu identificar dados de clientes no texto informado.');
    const extraidos = JSON.parse(matchJson[0]);
    if (!Array.isArray(extraidos) || !extraidos.length) throw new Error('Nenhum dado válido foi extraído.');

    bulkIaAlteracoes = [];
    const camposLista = ['nome', 'cpf', 'cnpj', 'telefone', 'instagram', 'instagramPessoal', 'endereco', 'cidade', 'estado'];

    extraidos.forEach(item => {
      let cpfRaw = String(item.cpf || item.cpfCnpj || '').trim();
      let cnpjRaw = String(item.cnpj || '').trim();
      if (onlyDigits(cpfRaw).length === 14 && !cnpjRaw) { cnpjRaw = cpfRaw; cpfRaw = ''; }
      if (onlyDigits(cnpjRaw).length === 11 && !cpfRaw) { cpfRaw = cnpjRaw; cnpjRaw = ''; }
      if (onlyDigits(cpfRaw).length === 11) cpfRaw = formatarCpf(cpfRaw);
      if (onlyDigits(cnpjRaw).length === 14) cnpjRaw = formatarCnpj(cnpjRaw);

      item.cpf = cpfRaw;
      item.cnpj = cnpjRaw;

      const cpfDig = normalizarCpfCnpjChave(cpfRaw);
      const cnpjDig = normalizarCpfCnpjChave(cnpjRaw);
      const telStr = String(item.telefone || '').trim();
      const nomeStr = String(item.nome || '').trim();
      if (!cpfDig && !cnpjDig && !normalizarTelefoneChave(telStr) && nomeStr.length < 3) return;

      const camposNovos = [];
      camposLista.forEach(campo => {
        let val = String(item[campo] || '').trim(); if (!val) return;
        if (campo === 'cidade') val = titleCaseBr(val);
        if (campo === 'estado') val = val.toUpperCase();
        camposNovos.push({ campo, para: val });
      });

      let matchObj = encontrarClienteCorrespondenteDetalhado('', cpfRaw, telStr, false, cnpjRaw);
      if (!matchObj && modoAnalise !== 'todos_novos') {
        if (item.instagramPessoal) {
          matchObj = encontrarClientePorInstaPessoalBulk(item.instagramPessoal);
        }
        if (!matchObj && nomeStr.length >= 3) {
          matchObj = encontrarClientePorNomeBulk(nomeStr, cpfDig, cnpjDig);
        }
      }

      if (matchObj?.cliente) {
        const cli = matchObj.cliente;
        const cliCpf = getClienteCpf(cli), cliCnpj = getClienteCnpj(cli);
        const cCpfDig = normalizarCpfCnpjChave(cliCpf), cCnpjDig = normalizarCpfCnpjChave(cliCnpj);
        const porNome = matchObj.motivo.startsWith('Nome');
        const conflito = porNome && ((cpfDig && cCpfDig && cpfDig !== cCpfDig) || (cnpjDig && cCnpjDig && cCnpjDig !== cnpjDig));

        const mudancas = [];
        camposLista.forEach(campo => {
          let valNovo = String(item[campo] || '').trim();
          if (!valNovo) return;
          if (campo === 'cidade') valNovo = titleCaseBr(valNovo);
          if (campo === 'estado') valNovo = valNovo.toUpperCase();

          const valAntigo = campo === 'cpf' ? cliCpf : (campo === 'cnpj' ? cliCnpj : String(cli[campo] || '').trim());
          if (campo === 'nome' && valAntigo && normText(valAntigo).includes(normText(valNovo))) return;

          let igual = false;
          if (campo === 'cpf' || campo === 'cnpj') {
            igual = normalizarCpfCnpjChave(valNovo) === normalizarCpfCnpjChave(valAntigo) && valAntigo !== '';
          } else if (campo === 'telefone') {
            igual = telefonesIguais(valNovo, valAntigo, false) || normText(valNovo) === normText(valAntigo);
          } else if (campo === 'estado') {
            igual = valNovo.toUpperCase() === valAntigo.toUpperCase();
          } else {
            igual = normText(valNovo) === normText(valAntigo);
          }
          if (!igual) mudancas.push({ campo, de: valAntigo, para: valNovo });
        });

        const modoInicial = (conflito || modoAnalise === 'todos_novos') ? 'novo' : 'atualizar';
        bulkIaAlteracoes.push({
          encontrado: true,
          modo: modoInicial,
          matchVia: matchObj.motivo,
          conflito,
          checked: modoInicial === 'novo' ? true : (mudancas.length > 0),
          cliente: cli,
          cpf: cpfRaw,
          cnpj: cnpjRaw,
          mudancas,
          camposNovos,
          dadosNovos: item
        });
      } else {
        bulkIaAlteracoes.push({
          encontrado: false,
          modo: 'novo',
          matchVia: 'Novo',
          conflito: false,
          checked: true,
          cpf: cpfRaw,
          cnpj: cnpjRaw,
          mudancas: [],
          camposNovos,
          dadosNovos: item
        });
      }
    });

    renderTabelaRevisaoBulkIa();
    document.getElementById('bulk-etapa-input').style.display = 'none';
    document.getElementById('bulk-etapa-revisao').style.display = 'flex';
  } catch (err) { showToast(err.message || 'Erro ao processar anotações com IA.', 'error'); }
  finally { btn.disabled = false; btn.textContent = '✨ Analisar com IA e Ver Conferência'; }
}

function renderTabelaRevisaoBulkIa() {
  const tbody = document.getElementById('bulk-tabela-tbody');
  const aptos = bulkIaAlteracoes.filter(a => a.checked && (a.modo === 'novo' || (a.encontrado && a.mudancas.length > 0))).length;
  document.getElementById('bulk-resumo-contagem').textContent = `${aptos} cliente(s) marcado(s) para gravação`;
  const checkAll = document.getElementById('bulk-check-all');
  if (checkAll) checkAll.checked = bulkIaAlteracoes.some(a => a.checked);

  if (!bulkIaAlteracoes.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-state">Nenhum dado identificado nas anotações.</td></tr>`;
    return;
  }

  const labels = { nome:'Nome', cpf:'CPF', cnpj:'CNPJ', telefone:'Telefone', instagram:'Insta Trabalho', instagramPessoal:'Insta Pessoal', endereco:'Endereço', cidade:'Cidade', estado:'UF' };
  tbody.innerHTML = bulkIaAlteracoes.map((item, idx) => {
    const docsHtml = [
      item.cpf ? `<div>CPF: <code>${escapeHtml(item.cpf)}</code></div>` : '',
      item.cnpj ? `<div>CNPJ: <code>${escapeHtml(item.cnpj)}</code></div>` : ''
    ].filter(Boolean).join('') || '<span style="color:var(--muted);">—</span>';

    if (item.modo === 'novo') {
      const dadosHtml = item.camposNovos.map(m => `<div class="bulk-diff-item"><strong>${labels[m.campo]||m.campo}:</strong> <span class="novo">${escapeHtml(m.para)}</span></div>`).join('');
      const avisoHomonimo = item.encontrado
        ? `<div style="margin-top:3px; font-size:11px; color:var(--warning);">⚠️ Já existe "${escapeHtml(item.cliente.nome)}" (${escapeHtml(item.matchVia)}${item.conflito ? ' — outro CPF/CNPJ' : ''})</div>`
        : '';
      const btnTrocar = item.encontrado
        ? `<div style="margin-top:4px;"><button type="button" class="btn btn-outline btn-sm" style="font-size:10px; padding:2px 5px;" onclick="toggleModoBulkIa(${idx})" title="Trocar para atualizar o cadastro já existente">🔄 Atualizar existente</button></div>`
        : '';
      return `<tr style="background:var(--rec-bg);">
        <td style="text-align:center;"><input type="checkbox" class="bulk-item-check" data-idx="${idx}" ${item.checked ? 'checked' : ''} onchange="onBulkItemCheckChange(${idx}, this.checked)" /></td>
        <td>
          <strong>${item.dadosNovos.nome ? escapeHtml(item.dadosNovos.nome) : '<span style="color:var(--muted);">(Sem nome)</span>'}</strong>
          <span class="badge badge-concluida" style="font-size:0.7rem; margin-left:4px;">Novo</span>
          ${avisoHomonimo}
        </td>
        <td>${docsHtml}</td>
        <td>${dadosHtml || '<span style="color:var(--muted); font-size:0.82rem;">(Sem outros dados)</span>'}</td>
        <td style="text-align:right; white-space:nowrap;">
          <span class="badge badge-concluida">+ Cadastrar</span>
          ${btnTrocar}
        </td>
      </tr>`;
    }

    if (!item.mudancas.length) {
      const cliDocs = [getClienteCpf(item.cliente) ? `CPF: <code>${escapeHtml(getClienteCpf(item.cliente))}</code>` : '', getClienteCnpj(item.cliente) ? `CNPJ: <code>${escapeHtml(getClienteCnpj(item.cliente))}</code>` : ''].filter(Boolean).join('') || docsHtml;
      return `<tr style="opacity:0.65;">
        <td style="text-align:center;"><input type="checkbox" disabled /></td>
        <td><strong>${escapeHtml(item.cliente.nome)}</strong><div><span class="badge badge-agendado" style="font-size:10px;">via ${escapeHtml(item.matchVia)}</span></div></td>
        <td>${cliDocs}</td>
        <td style="font-size:0.82rem; color:var(--muted);">Dados já são idênticos ao cadastro atual.</td>
        <td style="text-align:right; white-space:nowrap;">
          <span class="badge badge-sem-nf">Sem alteração</span>
          <div style="margin-top:4px;"><button type="button" class="btn btn-outline btn-sm" style="font-size:10px; padding:2px 5px;" onclick="toggleModoBulkIa(${idx})">🆕 Criar Novo</button></div>
        </td>
      </tr>`;
    }

    const diffsHtml = item.mudancas.map(m => `<div class="bulk-diff-item"><strong>${labels[m.campo]||m.campo}:</strong> ${m.de ? `<em>${escapeHtml(m.de)}</em>` : '<em>(vazio)</em>'} ➔ <span class="novo">${escapeHtml(m.para)}</span></div>`).join('');
    const cliDocsEx = [getClienteCpf(item.cliente) ? `CPF: <code>${escapeHtml(getClienteCpf(item.cliente))}</code>` : '', getClienteCnpj(item.cliente) ? `CNPJ: <code>${escapeHtml(getClienteCnpj(item.cliente))}</code>` : ''].filter(Boolean).join('');
    return `<tr class="${item.conflito ? 'bulk-row-warn' : ''}">
      <td style="text-align:center;"><input type="checkbox" class="bulk-item-check" data-idx="${idx}" ${item.checked ? 'checked' : ''} onchange="onBulkItemCheckChange(${idx}, this.checked)" /></td>
      <td>
        <strong>${escapeHtml(item.cliente.nome)}</strong>
        <div style="margin-top:2px;">
          <span class="badge badge-agendado" style="font-size:10px;">via ${escapeHtml(item.matchVia)}</span>
          ${item.conflito ? `<span class="badge badge-cancelado" style="font-size:10px;">⚠️ Conferir doc</span>` : ''}
        </div>
      </td>
      <td>${cliDocsEx || docsHtml}</td>
      <td>${diffsHtml}</td>
      <td style="text-align:right; white-space:nowrap;">
        <span class="badge ${item.conflito ? 'badge-sem-nf' : 'badge-agendado'}">Atualizar</span>
        <div style="margin-top:4px;"><button type="button" class="btn btn-outline btn-sm" style="font-size:10px; padding:2px 5px;" onclick="toggleModoBulkIa(${idx})" title="Não é essa pessoa — criar cadastro novo separado">🆕 Criar Novo</button></div>
      </td>
    </tr>`;
  }).join('');
}

async function confirmarGravacaoBulkIa() {
  const checkedIdxs = new Set(Array.from(document.querySelectorAll('.bulk-item-check:checked')).map(ch => parseInt(ch.dataset.idx, 10)));
  const paraProcessar = bulkIaAlteracoes.filter((a, idx) => checkedIdxs.has(idx) && (a.modo === 'novo' || (a.encontrado && a.mudancas.length > 0)));
  if (!paraProcessar.length) { showToast('Nenhum item selecionado para gravar.', 'warn'); return; }
  const btn = document.getElementById('bulk-btn-gravar'); btn.disabled = true; btn.textContent = '💾 Gravando no banco...';
  const clientesParaSalvar = []; let novosCount = 0, atualizadosCount = 0;
  paraProcessar.forEach((alt, idxOffset) => {
    if (alt.modo === 'novo') {
      const cpf = alt.dadosNovos.cpf || '';
      const cnpj = alt.dadosNovos.cnpj || '';
      const novoCli = {
        id: uid() + idxOffset,
        nome: alt.dadosNovos.nome || '',
        cpf,
        cnpj,
        cpfCnpj: cnpj || cpf,
        telefone: alt.dadosNovos.telefone || '',
        instagram: alt.dadosNovos.instagram || '',
        instagramPessoal: alt.dadosNovos.instagramPessoal || '',
        endereco: alt.dadosNovos.endereco || '',
        cidade: alt.dadosNovos.cidade ? titleCaseBr(alt.dadosNovos.cidade) : '',
        estado: alt.dadosNovos.estado ? alt.dadosNovos.estado.toUpperCase() : '',
        criadoEm: Date.now() + idxOffset
      };
      clientesParaSalvar.push(novoCli); clientes.unshift(novoCli); novosCount++;
    } else {
      const cliAtual = { ...alt.cliente, cpf: getClienteCpf(alt.cliente), cnpj: getClienteCnpj(alt.cliente) };
      alt.mudancas.forEach(m => { cliAtual[m.campo] = m.para; });
      if (cliAtual.cidade) cliAtual.cidade = titleCaseBr(cliAtual.cidade);
      if (cliAtual.estado) cliAtual.estado = cliAtual.estado.toUpperCase();
      cliAtual.cpfCnpj = cliAtual.cnpj || cliAtual.cpf;
      if (alt.mudancas.some(m => m.campo === 'endereco' || m.campo === 'cidade')) { delete cliAtual.lat; delete cliAtual.lng; }
      clientesParaSalvar.push(cliAtual);
      const idx = clientes.findIndex(c => c.id === cliAtual.id); if (idx !== -1) clientes[idx] = cliAtual;
      atualizadosCount++;
    }
  });
  try {
    await salvarEmLotesFirestore('clientes', clientesParaSalvar);
    showToast(`Pronto! ${novosCount} cadastrado(s) e ${atualizadosCount} atualizado(s).`);
    fecharModalBulkIa(); renderClientes(); verificarClienteExistenteOs();
  } catch { showToast('Erro ao salvar no banco de dados.', 'error'); }
  finally { btn.disabled = false; btn.textContent = '💾 Confirmar e Gravar Selecionados'; }
}

// ================= CONFIG & BACKUP =================
function loadEmpresaForm() { document.getElementById('emp-nome').value = empresa.nome || ''; document.getElementById('emp-gemini-key').value = empresa.geminiKey || ''; }
function handleSaveEmpresa(e) {
  e.preventDefault(); if (!currentUser) return;
  const dados = { ...empresa, nome: document.getElementById('emp-nome').value.trim() };
  userRef().collection('config').doc('empresa').set(dados).catch(() => {});
  showToast(navigator.onLine ? 'Assinatura salva!' : 'Salvo no aparelho!', navigator.onLine ? 'success' : 'warn');
}
function fazerBackupJson() {
  const blob = new Blob([JSON.stringify({ clientes, ordens, agenda, gastos, espera, empresa, exportadoEm:new Date().toISOString() }, null, 2)], { type:'application/json' });
  const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = `backup_sistema_os_${todayIso()}.json`; a.click(); URL.revokeObjectURL(url); showToast('Backup baixado!');
}
function restaurarBackupJson(event) {
  const file = event.target.files[0]; if (!file || !currentUser) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const d = JSON.parse(e.target.result);
      if (Array.isArray(d.clientes) && d.clientes.length) await salvarEmLotesFirestore('clientes', d.clientes.map((c,i)=>({...c, id:c.id||uid()+i})));
      if (Array.isArray(d.ordens) && d.ordens.length) await salvarEmLotesFirestore('ordens', d.ordens.map((o,i)=>({...o, id:o.id||uid()+i})));
      if (Array.isArray(d.agenda) && d.agenda.length) await salvarEmLotesFirestore('agenda', d.agenda.map((a,i)=>({...a, id:a.id||uid()+i})));
      if (Array.isArray(d.gastos) && d.gastos.length) await salvarEmLotesFirestore('gastos', d.gastos.map((g,i)=>({...g, id:g.id||uid()+i})));
      if (Array.isArray(d.espera) && d.espera.length) await salvarEmLotesFirestore('espera', d.espera.map((x,i)=>({...x, id:x.id||uid()+i})));
      if (d.empresa && Object.keys(d.empresa).length) { const p = userRef().collection('config').doc('empresa').set(d.empresa); if (navigator.onLine) await p; }
      showToast(navigator.onLine ? 'Backup enviado para a nuvem!' : 'Backup carregado no aparelho!', navigator.onLine ? 'success' : 'warn');
    } catch { showToast('Erro ao restaurar backup.', 'error'); }
    event.target.value = '';
  };
  reader.readAsText(file);
}
// ================= NOTAS FISCAIS (GAVETA SEPARADA + XML + CONFIRMAÇÃO OBRIGATÓRIA) =================
let fichaNotasFiscais = [], fichaNfCarregando = false, fichaNfArquivoTemp = null;
let cnfXmlTemp = null, cnfArqTemp = null, cnfChaveAcesso = '', cnfLinkExterno = '';
const NF_MAX_BASE64_CHARS = 950000; // ~700 KB bruto (seguro abaixo do limite de 1 MB do Firestore)

function formatarTamanhoArquivo(bytes) {
  const b = Number(bytes) || 0;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} B`;
}

function lerArquivoComoDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Erro ao ler o arquivo.'));
    r.readAsDataURL(file);
  });
}

function dataUrlParaBlob(dataUrl) {
  const [meta, b64] = String(dataUrl || '').split(',');
  const mimeMatch = (meta || '').match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function comprimirImagemParaNf(file, maxChars = NF_MAX_BASE64_CHARS) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const tentativas = [
        { maxDim: 1600, q: 0.78 },
        { maxDim: 1280, q: 0.68 },
        { maxDim: 1000, q: 0.56 }
      ];
      for (const { maxDim, q } of tentativas) {
        let w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) { h = Math.round(h * (maxDim / w)); w = maxDim; }
          else { w = Math.round(w * (maxDim / h)); h = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', q);
        if (dataUrl.length <= maxChars) {
          const nomeJpg = (file.name || 'nota.jpg').replace(/\.[^.]+$/, '') + '.jpg';
          resolve({
            nome: nomeJpg,
            tipo: 'image/jpeg',
            tamanho: Math.round((dataUrl.length * 3) / 4),
            dataUrl
          });
          return;
        }
      }
      reject(new Error('Foto ficou grande demais mesmo comprimida. Tente usar um link do Drive.'));
    };
    img.onerror = () => { URL.revokeObjectURL(objUrl); reject(new Error('Não foi possível abrir esta imagem.')); };
    img.src = objUrl;
  });
}

function xmlPrimeiroEl(parent, tagName) {
  if (!parent) return null;
  const els = parent.getElementsByTagName('*');
  for (let i = 0; i < els.length; i++) {
    if (els[i].localName === tagName) return els[i];
  }
  return null;
}

function xmlPrimeiroTexto(parent, tagName) {
  const el = xmlPrimeiroEl(parent, tagName);
  return el ? String(el.textContent || '').trim() : '';
}

function parsearXmlNfse(textoXml) {
  const limpo = String(textoXml || '').replace(/^\uFEFF/, '').trim();
  if (!limpo) throw new Error('Arquivo XML vazio.');
  const doc = new DOMParser().parseFromString(limpo, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('XML inválido ou corrompido.');
  }

  const infNFSe = xmlPrimeiroEl(doc, 'infNFSe');
  const idAttr = infNFSe?.getAttribute('Id') || '';
  const matchChave = idAttr.match(/NFS(\d{44,54})/i);
  const chaveAcesso = matchChave ? matchChave[1] : onlyDigits(xmlPrimeiroTexto(doc, 'chNFSe'));
  const linkExterno = chaveAcesso
    ? `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chaveAcesso}`
    : '';

  const numero = xmlPrimeiroTexto(doc, 'nNFSe') || xmlPrimeiroTexto(doc, 'nNF') || xmlPrimeiroTexto(doc, 'Numero') || '';
  const dataRaw = xmlPrimeiroTexto(doc, 'dhEmi') || xmlPrimeiroTexto(doc, 'dhProc') || xmlPrimeiroTexto(doc, 'dCompet') || xmlPrimeiroTexto(doc, 'DataEmissao') || '';
  const dataMatch = dataRaw.match(/^(\d{4}-\d{2}-\d{2})/);
  const data = dataMatch ? dataMatch[1] : '';

  const valorStr = xmlPrimeiroTexto(doc, 'vLiq') || xmlPrimeiroTexto(doc, 'vServ') || xmlPrimeiroTexto(doc, 'ValorServicos') || '';
  const valorNum = parseFloat(String(valorStr).replace(',', '.'));
  const valor = isNaN(valorNum) ? 0 : valorNum;

  const tomaEl = xmlPrimeiroEl(doc, 'toma') || xmlPrimeiroEl(doc, 'Tomador') || xmlPrimeiroEl(doc, 'dest');
  const tomadorNome = tomaEl ? (xmlPrimeiroTexto(tomaEl, 'xNome') || xmlPrimeiroTexto(tomaEl, 'RazaoSocial')) : '';
  const tomadorDoc = tomaEl ? onlyDigits(xmlPrimeiroTexto(tomaEl, 'CPF') || xmlPrimeiroTexto(tomaEl, 'CNPJ') || xmlPrimeiroTexto(tomaEl, 'Cpf') || xmlPrimeiroTexto(tomaEl, 'Cnpj')) : '';
  const descricao = xmlPrimeiroTexto(doc, 'xDescServ') || xmlPrimeiroTexto(doc, 'Discriminacao') || '';

  return { numero, data, valor, tomadorNome, tomadorDoc, descricao, chaveAcesso, linkExterno };
}

function popularSelectOsNotaFiscal(cliId) {
  const sel = document.getElementById('ficha-nf-os');
  if (!sel) return;
  const c = clientes.find(x => x.id === cliId);
  if (!c) { sel.innerHTML = `<option value="">Sem OS vinculada</option>`; return; }
  const st = obterHistoricoCliente(c);
  sel.innerHTML = `<option value="">Sem OS vinculada</option>` +
    st.osList.map(o => `<option value="${escapeHtml(o.numero)}">${escapeHtml(o.numero)} (${formatDateBr(o.data)} - ${formatMoney(o.total)})</option>`).join('');
}

async function carregarNotasFiscaisFicha(cliId) {
  if (!currentUser || !cliId) return;
  fichaNfCarregando = true;
  fichaNotasFiscais = [];
  popularSelectOsNotaFiscal(cliId);
  renderNotasFiscaisFicha();
  try {
    const snap = await userRef().collection('notas_fiscais').where('clienteId', '==', cliId).get();
    if (fichaClienteAtualId !== cliId) return;
    fichaNotasFiscais = snap.docs
      .map(d => ({ ...d.data(), id: d.id }))
      .sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));
  } catch (err) {
    if (fichaClienteAtualId !== cliId) return;
    console.warn('Erro ao carregar NFs:', err);
    showToast('Erro ao carregar Notas Fiscais (verifique sua conexão).', 'warn');
  } finally {
    if (fichaClienteAtualId === cliId) {
      fichaNfCarregando = false;
      renderNotasFiscaisFicha();
    }
  }
}

function renderNotasFiscaisFicha() {
  const listaEl = document.getElementById('ficha-nf-lista');
  const subEl = document.getElementById('ficha-nf-sub');
  if (!listaEl) return;

  if (fichaNfCarregando) {
    if (subEl) subEl.textContent = 'Carregando Notas Fiscais deste cliente...';
    listaEl.innerHTML = `<div class="empty-state" style="padding:1rem;">⏳ Buscando notas fiscais...</div>`;
    return;
  }

  const totalBytes = fichaNotasFiscais.reduce((s, n) => s + (Number(n.arquivoTamanho) || 0) + (Number(n.xmlTamanho) || 0), 0);
  if (subEl) {
    subEl.textContent = fichaNotasFiscais.length
      ? `${fichaNotasFiscais.length} nota(s) anexada(s)${totalBytes ? ` • ${formatarTamanhoArquivo(totalBytes)}` : ''} — gaveta separada`
      : 'Salvas em gaveta separada — só carrega ao abrir este cliente (até 700 KB por arquivo)';
  }

  if (!fichaNotasFiscais.length) {
    listaEl.innerHTML = `<div class="empty-state" style="padding:1rem;">Nenhuma Nota Fiscal anexada para este cliente ainda.</div>`;
    return;
  }

  listaEl.innerHTML = `<div class="ficha-nf-list">` + fichaNotasFiscais.map(nf => {
    const temArq = !!nf.arquivoBase64;
    const temXmlSep = !!nf.xmlBase64;
    const arqEhXml = nf.arquivoTipo === 'application/xml' || /\.xml$/i.test(nf.arquivoNome || '');
    const linkDriveStr = String(nf.linkDrive || '').trim();
    const linkExtStr = String(nf.linkExterno || '').trim();
    const temDrive = /^https?:\/\//i.test(linkDriveStr);
    const temLink = /^https?:\/\//i.test(linkExtStr) && linkExtStr !== linkDriveStr;
    const temQualquerLink = temDrive || temLink;

    const metaPartes = [];
    if (nf.arquivoNome) metaPartes.push(`📎 ${nf.arquivoNome}${nf.arquivoTamanho ? ` (${formatarTamanhoArquivo(nf.arquivoTamanho)})` : ''}`);
    if (temXmlSep && nf.xmlNome) metaPartes.push(`</> ${nf.xmlNome}${nf.xmlTamanho ? ` (${formatarTamanhoArquivo(nf.xmlTamanho)})` : ''}`);
    if (nf.obs) metaPartes.push(`📝 ${nf.obs}`);
    if (temDrive && !temArq && !temXmlSep) metaPartes.push(`📁 Salva no Drive`);
    else if (temLink && !temArq && !temXmlSep) metaPartes.push(`🔗 Link externo`);

    return `<div class="ficha-nf-item ${temQualquerLink && !temArq && !temXmlSep ? 'com-link' : ''}">
      <div class="ficha-nf-body">
        <div class="ficha-nf-head">
          <strong>${escapeHtml(nf.numero || 'Nota Fiscal')}</strong>
          <span class="badge badge-agendado">${formatDateBr(nf.data)}</span>
          ${nf.valor > 0 ? `<span class="badge badge-concluida">${formatMoney(nf.valor)}</span>` : ''}
          ${nf.osNumero ? `<span class="badge badge-sem-nf">${escapeHtml(nf.osNumero)}</span>` : ''}
        </div>
        ${metaPartes.length ? `<div class="ficha-nf-meta">${escapeHtml(metaPartes.join(' • '))}</div>` : ''}
      </div>
      <div class="btn-group">
        ${temArq && !arqEhXml ? `<button type="button" class="btn btn-primary btn-sm" onclick="abrirNotaFiscalFicha('${nf.id}')">📄 Abrir</button>` : ''}
        ${temArq ? `<button type="button" class="btn btn-outline btn-sm" onclick="baixarNotaFiscalFicha('${nf.id}')" title="${arqEhXml ? 'Baixar XML' : 'Baixar arquivo'}">${arqEhXml ? '&lt;/&gt; XML' : '⬇️'}</button>` : ''}
        ${temXmlSep ? `<button type="button" class="btn btn-outline btn-sm" onclick="baixarXmlNotaFiscalFicha('${nf.id}')" title="Baixar XML oficial">&lt;/&gt; XML</button>` : ''}
        ${temDrive ? `<a href="${escapeHtml(linkDriveStr)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" title="Abrir arquivo no Google Drive">📁 Drive</a>` : ''}
        ${temLink ? `<a href="${escapeHtml(linkExtStr)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" title="Abrir consulta pública / link">🔗 Link</a>` : ''}
        <button type="button" class="btn btn-danger btn-sm" onclick="excluirNotaFiscalFicha('${nf.id}')" title="Excluir NF">🗑️</button>
      </div>
    </div>`;
  }).join('') + `</div>`;
}

function toggleFormNotaFiscalFicha() {
  const form = document.getElementById('ficha-nf-form');
  if (!form) return;
  if (form.style.display === 'block') { fecharFormNotaFiscalFicha(); return; }
  popularSelectOsNotaFiscal(fichaClienteAtualId);
  fichaNfArquivoTemp = null;
  form.reset();
  document.getElementById('ficha-nf-data').value = todayIso();
  document.getElementById('ficha-nf-arquivo-info').textContent = 'Fotos grandes são comprimidas automaticamente.';
  document.getElementById('ficha-nf-arquivo-info').style.color = 'var(--muted)';
  form.style.display = 'block';
  document.getElementById('ficha-nf-numero').focus();
}

function fecharFormNotaFiscalFicha() {
  const form = document.getElementById('ficha-nf-form');
  if (form) { form.style.display = 'none'; form.reset(); }
  const info = document.getElementById('ficha-nf-arquivo-info');
  if (info) { info.textContent = 'Fotos grandes são comprimidas automaticamente.'; info.style.color = 'var(--muted)'; }
  fichaNfArquivoTemp = null;
}

async function onNotaFiscalFileChange(event) {
  const file = event.target.files?.[0];
  const info = document.getElementById('ficha-nf-arquivo-info');
  fichaNfArquivoTemp = null;
  if (!file) {
    if (info) { info.textContent = 'Fotos grandes são comprimidas automaticamente.'; info.style.color = 'var(--muted)'; }
    return;
  }

  const isImg = /^image\//i.test(file.type || '');
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  const isXml = /xml/i.test(file.type || '') || /\.xml$/i.test(file.name || '');
  if (!isImg && !isPdf && !isXml) {
    event.target.value = '';
    if (info) { info.textContent = '❌ Envie apenas XML, PDF ou imagem (JPG/PNG).'; info.style.color = 'var(--danger)'; }
    return;
  }

  try {
    if (info) { info.textContent = '⏳ Preparando arquivo...'; info.style.color = 'var(--muted)'; }
    if (isXml) {
      const texto = await file.text();
      const parsed = parsearXmlNfse(texto);
      const dataUrl = await lerArquivoComoDataUrl(file);
      if (parsed.numero && !document.getElementById('ficha-nf-numero').value.trim()) {
        document.getElementById('ficha-nf-numero').value = `NF ${parsed.numero}`;
      }
      if (parsed.data) document.getElementById('ficha-nf-data').value = parsed.data;
      if (parsed.valor > 0 && !parseMoney(document.getElementById('ficha-nf-valor').value)) {
        document.getElementById('ficha-nf-valor').value = parsed.valor.toFixed(2).replace('.', ',');
      }
      if (parsed.linkExterno && !document.getElementById('ficha-nf-link').value.trim()) {
        document.getElementById('ficha-nf-link').value = parsed.linkExterno;
      }
      fichaNfArquivoTemp = {
        nome: file.name || `NF_${parsed.numero || 'nota'}.xml`,
        tipo: 'application/xml',
        tamanho: file.size || Math.round((dataUrl.length * 3) / 4),
        dataUrl
      };
      if (info) {
        info.textContent = `✅ XML lido (${formatarTamanhoArquivo(fichaNfArquivoTemp.tamanho)}) — dados preenchidos!`;
        info.style.color = 'var(--success)';
      }
      return;
    }

    if (isImg && file.size > 600 * 1024) {
      fichaNfArquivoTemp = await comprimirImagemParaNf(file);
      if (info) {
        info.textContent = `✅ Foto comprimida e pronta (${formatarTamanhoArquivo(fichaNfArquivoTemp.tamanho)}).`;
        info.style.color = 'var(--success)';
      }
      return;
    }

    const dataUrl = await lerArquivoComoDataUrl(file);
    if (dataUrl.length > NF_MAX_BASE64_CHARS) {
      if (isImg) {
        fichaNfArquivoTemp = await comprimirImagemParaNf(file);
        if (info) {
          info.textContent = `✅ Foto comprimida e pronta (${formatarTamanhoArquivo(fichaNfArquivoTemp.tamanho)}).`;
          info.style.color = 'var(--success)';
        }
        return;
      }
      event.target.value = '';
      if (info) {
        info.textContent = `❌ Este PDF tem ${formatarTamanhoArquivo(file.size)} (limite: ~700 KB). Use o campo de Link (Google Drive) ao lado.`;
        info.style.color = 'var(--danger)';
      }
      return;
    }

    fichaNfArquivoTemp = {
      nome: file.name || (isPdf ? 'nota.pdf' : 'nota.jpg'),
      tipo: isPdf ? 'application/pdf' : (file.type || 'image/jpeg'),
      tamanho: file.size || Math.round((dataUrl.length * 3) / 4),
      dataUrl
    };
    if (info) {
      info.textContent = `✅ Pronto para salvar: ${fichaNfArquivoTemp.nome} (${formatarTamanhoArquivo(fichaNfArquivoTemp.tamanho)}).`;
      info.style.color = 'var(--success)';
    }
  } catch (err) {
    event.target.value = '';
    fichaNfArquivoTemp = null;
    if (info) { info.textContent = `❌ ${err.message || 'Erro ao preparar arquivo.'}`; info.style.color = 'var(--danger)'; }
  }
}

async function handleSaveNotaFiscalFicha(e) {
  e.preventDefault();
  if (!currentUser || !fichaClienteAtualId) return;

  const numero = document.getElementById('ficha-nf-numero').value.trim();
  const data = document.getElementById('ficha-nf-data').value || todayIso();
  const valor = parseMoney(document.getElementById('ficha-nf-valor').value);
  const osNumero = document.getElementById('ficha-nf-os').value;
  const linkExterno = document.getElementById('ficha-nf-link').value.trim();
  const obs = document.getElementById('ficha-nf-obs').value.trim();

  if (!fichaNfArquivoTemp && !linkExterno) {
    showToast('Anexe um XML/PDF/foto ou cole um link do Google Drive.', 'warn');
    return;
  }
  if (linkExterno && !/^https?:\/\//i.test(linkExterno)) {
    showToast('O link precisa começar com http:// ou https://', 'warn');
    return;
  }

  const btn = document.getElementById('ficha-nf-submit-btn');
  btn.disabled = true; btn.textContent = '⏳ Salvando...';

  const id = uid();
  const docData = {
    id,
    clienteId: fichaClienteAtualId,
    numero: numero || (fichaNfArquivoTemp ? fichaNfArquivoTemp.nome.replace(/\.[^.]+$/, '') : 'Nota Fiscal'),
    data,
    valor,
    osNumero,
    obs,
    linkExterno,
    arquivoNome: fichaNfArquivoTemp?.nome || '',
    arquivoTipo: fichaNfArquivoTemp?.tipo || '',
    arquivoTamanho: fichaNfArquivoTemp?.tamanho || 0,
    arquivoBase64: fichaNfArquivoTemp?.dataUrl || '',
    criadoEm: Date.now()
  };

  try {
    const prom = userRef().collection('notas_fiscais').doc(id).set(docData);
    if (navigator.onLine) await prom;
    else prom.catch(() => {});

    fichaNotasFiscais.unshift(docData);
    fichaNotasFiscais.sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));
    fecharFormNotaFiscalFicha();
    renderNotasFiscaisFicha();
    showToast(navigator.onLine ? '📄 Nota Fiscal salva com sucesso!' : '📄 Nota Fiscal salva na fila offline!', navigator.onLine ? 'success' : 'warn');
  } catch (err) {
    console.warn('Erro ao salvar NF:', err);
    showToast('Erro ao salvar NF. Se o arquivo for grande, use o link do Drive.', 'error');
  } finally {
    btn.disabled = false; btn.textContent = '💾 Salvar NF';
  }
}

function abrirNotaFiscalFicha(nfId) {
  const nf = fichaNotasFiscais.find(x => x.id === nfId);
  if (!nf || !nf.arquivoBase64) return;
  try {
    const blob = dataUrlParaBlob(nf.arquivoBase64);
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch {
    showToast('Não foi possível abrir o arquivo. Tente baixar.', 'error');
  }
}

function baixarNotaFiscalFicha(nfId) {
  const nf = fichaNotasFiscais.find(x => x.id === nfId);
  if (!nf || !nf.arquivoBase64) return;
  try {
    const blob = dataUrlParaBlob(nf.arquivoBase64);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nf.arquivoNome || `${nf.numero || 'nota-fiscal'}.pdf`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch {
    showToast('Erro ao baixar o arquivo.', 'error');
  }
}

function baixarXmlNotaFiscalFicha(nfId) {
  const nf = fichaNotasFiscais.find(x => x.id === nfId);
  if (!nf || !nf.xmlBase64) return;
  try {
    const blob = dataUrlParaBlob(nf.xmlBase64);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nf.xmlNome || `${nf.numero || 'nota-fiscal'}.xml`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch {
    showToast('Erro ao baixar o XML.', 'error');
  }
}

function excluirNotaFiscalFicha(nfId) {
  if (!confirm('Excluir esta Nota Fiscal do cliente?')) return;
  fichaNotasFiscais = fichaNotasFiscais.filter(x => x.id !== nfId);
  renderNotasFiscaisFicha();
  userRef().collection('notas_fiscais').doc(nfId).delete().catch(() => showToast('Erro ao excluir NF.', 'error'));
  showToast('Nota Fiscal removida.');
}

// -------- Modal Confirmar NF (Obrigatório anexar ao clicar em ✅ NF) --------
function abrirModalConfirmarNf(osId) {
  const o = ordens.find(x => x.id === osId);
  if (!o) return;
  cnfXmlTemp = null; cnfArqTemp = null; cnfChaveAcesso = ''; cnfLinkExterno = '';

  const form = document.getElementById('cnf-form');
  if (form) form.reset();
  document.getElementById('cnf-os-id').value = o.id;
  document.getElementById('cnf-sub').textContent = `${o.numero} — ${o.cliente?.nome || 'Cliente sem nome'}`;
  document.getElementById('cnf-os-resumo').innerHTML = `
    <strong>${escapeHtml(o.numero)}</strong> • ${formatDateBr(o.data)} • <strong>${formatMoney(o.total)}</strong><br>
    <span style="color:var(--muted); font-size:11px;">${escapeHtml(o.cliente?.nome || '(Sem nome)')}${o.cliente?.cpfCnpj ? ` • ${escapeHtml(o.cliente.cpfCnpj)}` : ' • (Sem CPF/CNPJ na OS)'}</span>
  `;

  document.getElementById('cnf-data').value = o.data || todayIso();
  document.getElementById('cnf-valor').value = Number(o.total || 0).toFixed(2).replace('.', ',');
  document.getElementById('cnf-xml-info').textContent = 'Baixe o XML no Emissor Nacional — ele pesa ~5 KB e valida CPF/CNPJ e valor.';
  document.getElementById('cnf-xml-info').style.color = 'var(--muted)';
  document.getElementById('cnf-pdf-info').textContent = 'Você pode enviar só o XML, só o PDF/foto, ou os dois juntos.';
  document.getElementById('cnf-pdf-info').style.color = 'var(--muted)';
  const alerta = document.getElementById('cnf-alerta-box');
  alerta.className = 'cnf-alerta';
  alerta.innerHTML = '';

  document.getElementById('confirmar-nf-modal').classList.add('open');
}

function fecharModalConfirmarNf() {
  document.getElementById('confirmar-nf-modal').classList.remove('open');
  cnfXmlTemp = null; cnfArqTemp = null; cnfChaveAcesso = ''; cnfLinkExterno = '';
}

function atualizarAlertasConfirmarNf() {
  const alerta = document.getElementById('cnf-alerta-box');
  const osId = document.getElementById('cnf-os-id').value;
  const o = ordens.find(x => x.id === osId);
  if (!o || !cnfXmlTemp?.parsed) {
    alerta.className = 'cnf-alerta';
    alerta.innerHTML = '';
    return;
  }

  const p = cnfXmlTemp.parsed;
  const cliCad = (o.clienteId ? clientes.find(c => c.id === o.clienteId) : null) || encontrarClienteCorrespondente(o.cliente?.nome, getClienteCpf(o.cliente), o.cliente?.telefone, getClienteCnpj(o.cliente));
  const cpfOs = onlyDigits(getClienteCpf(o.cliente) || getClienteCpf(cliCad));
  const cnpjOs = onlyDigits(getClienteCnpj(o.cliente) || getClienteCnpj(cliCad));
  const docsValidos = [cpfOs, cnpjOs].filter(Boolean);
  const osVal = Number(o.total) || 0;
  const avisos = [];

  if (p.tomadorDoc && docsValidos.length && !docsValidos.includes(p.tomadorDoc)) {
    avisos.push(`• CPF/CNPJ no XML (<strong>${escapeHtml(p.tomadorDoc)}</strong>) é diferente da OS (<strong>${escapeHtml(docsValidos.join(' / '))}</strong>).`);
  }
  if (p.valor > 0 && osVal > 0 && Math.abs(p.valor - osVal) > 0.05) {
    avisos.push(`• Valor na NF (<strong>${formatMoney(p.valor)}</strong>) é diferente da OS (<strong>${formatMoney(osVal)}</strong>).`);
  }

  if (avisos.length) {
    alerta.className = 'cnf-alerta warn';
    alerta.innerHTML = `<strong>⚠️ Atenção — confira antes de confirmar:</strong><br>${avisos.join('<br>')}`;
  } else {
    alerta.className = 'cnf-alerta ok';
    alerta.innerHTML = `✅ <strong>Tudo conferido!</strong>${p.tomadorNome ? ` Tomador: ${escapeHtml(p.tomadorNome)}` : ''}${p.linkExterno ? ' • Link oficial da Consulta Pública pronto.' : ''}`;
  }
}

async function onConfirmarNfXmlChange(event) {
  const file = event.target.files?.[0];
  const info = document.getElementById('cnf-xml-info');
  cnfXmlTemp = null; cnfChaveAcesso = ''; cnfLinkExterno = '';
  if (!file) {
    info.textContent = 'Baixe o XML no Emissor Nacional — ele pesa ~5 KB e valida CPF/CNPJ e valor.';
    info.style.color = 'var(--muted)';
    atualizarAlertasConfirmarNf();
    return;
  }

  const isXml = /xml/i.test(file.type || '') || /\.xml$/i.test(file.name || '');
  if (!isXml) {
    event.target.value = '';
    info.textContent = '❌ Selecione um arquivo .xml válido.';
    info.style.color = 'var(--danger)';
    return;
  }

  try {
    info.textContent = '⏳ Lendo XML...';
    info.style.color = 'var(--muted)';
    const texto = await file.text();
    const parsed = parsearXmlNfse(texto);
    const dataUrl = await lerArquivoComoDataUrl(file);
    if (dataUrl.length > NF_MAX_BASE64_CHARS) {
      throw new Error('XML grande demais.');
    }

    cnfXmlTemp = {
      nome: file.name || `NF_${parsed.numero || 'nota'}.xml`,
      tipo: 'application/xml',
      tamanho: file.size || Math.round((dataUrl.length * 3) / 4),
      dataUrl,
      parsed
    };
    cnfChaveAcesso = parsed.chaveAcesso || '';
    cnfLinkExterno = parsed.linkExterno || '';

    if (parsed.numero) document.getElementById('cnf-numero').value = `NF ${parsed.numero}`;
    if (parsed.data) document.getElementById('cnf-data').value = parsed.data;
    if (parsed.valor > 0) document.getElementById('cnf-valor').value = parsed.valor.toFixed(2).replace('.', ',');

    info.textContent = `✅ XML lido (${formatarTamanhoArquivo(cnfXmlTemp.tamanho)})!${parsed.numero ? ` NF ${parsed.numero}` : ''}${parsed.valor > 0 ? ` • ${formatMoney(parsed.valor)}` : ''}${cnfLinkExterno ? ' • Link oficial gerado' : ''}`;
    info.style.color = 'var(--success)';
    atualizarAlertasConfirmarNf();
  } catch (err) {
    event.target.value = '';
    cnfXmlTemp = null; cnfChaveAcesso = ''; cnfLinkExterno = '';
    info.textContent = `❌ ${err.message || 'Erro ao ler o XML.'}`;
    info.style.color = 'var(--danger)';
    atualizarAlertasConfirmarNf();
  }
}

async function onConfirmarNfPdfChange(event) {
  const file = event.target.files?.[0];
  const info = document.getElementById('cnf-pdf-info');
  cnfArqTemp = null;
  if (!file) {
    info.textContent = 'Você pode enviar só o XML, só o PDF/foto, ou os dois juntos.';
    info.style.color = 'var(--muted)';
    return;
  }

  const isImg = /^image\//i.test(file.type || '');
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if (!isImg && !isPdf) {
    event.target.value = '';
    info.textContent = '❌ Envie apenas PDF ou imagem (JPG/PNG).';
    info.style.color = 'var(--danger)';
    return;
  }

  try {
    info.textContent = '⏳ Preparando arquivo...';
    info.style.color = 'var(--muted)';
    const espacoRestante = Math.max(100000, NF_MAX_BASE64_CHARS - (cnfXmlTemp?.dataUrl?.length || 0));

    if (isImg && file.size > 600 * 1024) {
      cnfArqTemp = await comprimirImagemParaNf(file, espacoRestante);
      info.textContent = `✅ Foto comprimida (${formatarTamanhoArquivo(cnfArqTemp.tamanho)}).`;
      info.style.color = 'var(--success)';
      return;
    }

    const dataUrl = await lerArquivoComoDataUrl(file);
    if (dataUrl.length > espacoRestante) {
      if (isImg) {
        cnfArqTemp = await comprimirImagemParaNf(file, espacoRestante);
        info.textContent = `✅ Foto comprimida (${formatarTamanhoArquivo(cnfArqTemp.tamanho)}).`;
        info.style.color = 'var(--success)';
        return;
      }
      event.target.value = '';
      info.textContent = `❌ Este PDF tem ${formatarTamanhoArquivo(file.size)} (limite combinado: ~700 KB).`;
      info.style.color = 'var(--danger)';
      return;
    }

    cnfArqTemp = {
      nome: file.name || (isPdf ? 'nota.pdf' : 'nota.jpg'),
      tipo: isPdf ? 'application/pdf' : (file.type || 'image/jpeg'),
      tamanho: file.size || Math.round((dataUrl.length * 3) / 4),
      dataUrl
    };
    info.textContent = `✅ Pronto: ${cnfArqTemp.nome} (${formatarTamanhoArquivo(cnfArqTemp.tamanho)}).`;
    info.style.color = 'var(--success)';
  } catch (err) {
    event.target.value = '';
    cnfArqTemp = null;
    info.textContent = `❌ ${err.message || 'Erro ao preparar arquivo.'}`;
    info.style.color = 'var(--danger)';
  }
}

async function handleConfirmarNfModal(e) {
  e.preventDefault();
  if (!currentUser) return;

  const osId = document.getElementById('cnf-os-id').value;
  const o = ordens.find(x => x.id === osId);
  if (!o) { showToast('Ordem de Serviço não encontrada.', 'error'); return; }

  const linkDrive = (document.getElementById('cnf-link')?.value || '').trim();
  if (linkDrive && !/^https?:\/\//i.test(linkDrive)) {
    showToast('O link do Google Drive precisa começar com http:// ou https://', 'warn');
    return;
  }

  if (!cnfXmlTemp && !cnfArqTemp && !linkDrive) {
    showToast('⚠️ Anexe o XML, o PDF/foto ou cole o link do Google Drive!', 'error');
    return;
  }

  const totalChars = (cnfXmlTemp?.dataUrl?.length || 0) + (cnfArqTemp?.dataUrl?.length || 0);
  if (totalChars > NF_MAX_BASE64_CHARS) {
    showToast('Arquivos juntos ultrapassaram ~700 KB. Envie só o XML ou use o link do Drive.', 'error');
    return;
  }

  const numero = document.getElementById('cnf-numero').value.trim() ||
    (cnfXmlTemp?.parsed?.numero ? `NF ${cnfXmlTemp.parsed.numero}` : (cnfArqTemp?.nome || cnfXmlTemp?.nome || 'Nota Fiscal').replace(/\.[^.]+$/, ''));
  const data = document.getElementById('cnf-data').value || o.data || todayIso();
  const valor = parseMoney(document.getElementById('cnf-valor').value);
  const obs = document.getElementById('cnf-obs').value.trim();

  const cliCad = (o.clienteId ? clientes.find(c => c.id === o.clienteId) : null) || encontrarClienteCorrespondente(o.cliente?.nome, getClienteCpf(o.cliente), o.cliente?.telefone, getClienteCnpj(o.cliente));
  const clienteId = cliCad?.id || o.clienteId || '';

  const btn = document.getElementById('cnf-submit-btn');
  btn.disabled = true; btn.textContent = '⏳ Salvando...';

  const nfId = uid();
  const arqPrincipal = cnfArqTemp || cnfXmlTemp;
  const nfData = {
    id: nfId,
    clienteId,
    osId: o.id,
    osNumero: o.numero || '',
    numero,
    data,
    valor,
    obs,
    chaveAcesso: cnfChaveAcesso || '',
    linkDrive,
    linkExterno: cnfLinkExterno || linkDrive || '',
    arquivoNome: arqPrincipal?.nome || '',
    arquivoTipo: arqPrincipal?.tipo || '',
    arquivoTamanho: arqPrincipal?.tamanho || 0,
    arquivoBase64: arqPrincipal?.dataUrl || '',
    xmlNome: (cnfArqTemp && cnfXmlTemp) ? cnfXmlTemp.nome : '',
    xmlTamanho: (cnfArqTemp && cnfXmlTemp) ? cnfXmlTemp.tamanho : 0,
    xmlBase64: (cnfArqTemp && cnfXmlTemp) ? cnfXmlTemp.dataUrl : '',
    criadoEm: Date.now()
  };

  const osAtualizada = { ...o, status: 'Concluída', nfId, nfNumero: numero };

  try {
    const batch = db.batch();
    batch.set(userRef().collection('notas_fiscais').doc(nfId), nfData);
    batch.set(userRef().collection('ordens').doc(o.id), osAtualizada);
    if (navigator.onLine) await batch.commit();
    else batch.commit().catch(() => {});

    const posOs = ordens.findIndex(x => x.id === o.id);
    if (posOs !== -1) ordens[posOs] = osAtualizada;
    fecharModalConfirmarNf();
    renderOsList();
    if (document.getElementById('tab-relatorios').classList.contains('active')) renderRelatorios();
    if (fichaClienteAtualId && fichaClienteAtualId === clienteId && document.getElementById('cliente-ficha-modal').classList.contains('open')) {
      carregarNotasFiscaisFicha(clienteId);
    }
    showToast(`✅ ${o.numero} concluída e ${numero} salva na ficha do cliente!`);
  } catch (err) {
    console.warn('Erro ao confirmar NF:', err);
    showToast('Erro ao salvar a NF e concluir a OS.', 'error');
  } finally {
    btn.disabled = false; btn.textContent = '✅ Confirmar e Salvar NF';
  }
}
// ================= LANÇAR EXTRATO PDF & ANOTAÇÕES (IA) =================
let extModo = 'extrato', extratoPdfBase64 = '', extratoPdfNome = '', extratoIaItens = [];
const EXTRATO_DOCS_INTERNOS = new Set(['56384271000142', '00489809006', '56539533004', '03926655062']);

function abrirModalExtratoPdf(modo = 'extrato') {
  extModo = modo === 'anotacoes' ? 'anotacoes' : 'extrato';
  const ehNotas = extModo === 'anotacoes';
  extratoPdfBase64 = ''; extratoPdfNome = ''; extratoIaItens = [];

  const inp = document.getElementById('ext-pdf-file');
  if (inp) inp.value = '';
  document.getElementById('ext-texto').value = '';
  document.getElementById('ext-file-info').textContent = 'Selecione o extrato mensal em PDF.';
  document.getElementById('ext-file-info').style.color = 'var(--muted)';
  document.getElementById('ext-data-padrao').value = todayIso();

  document.getElementById('ext-titulo').textContent = ehNotas ? '📝 Lançar Anotações (IA)' : '📥 Lançar Extrato PDF (IA)';
  document.getElementById('ext-sub').textContent = ehNotas
    ? 'Cole seus blocos do WhatsApp (com @insta, CPF, tesouras e Pix/dinheiro/cartão)'
    : 'Lê o PDF do extrato PIX, puxa o cadastro do cliente e trava OS já lançadas';
  document.getElementById('ext-dica-box').innerHTML = ehNotas
    ? '<strong>Como funciona:</strong> cole suas anotações da rota. A IA lê os dois <code>@instagram</code>, CPF/CNPJ, quantidade de tesouras, soma pagamentos divididos (ex: dinheiro + Pix) e anota a forma de pagamento na OS.'
    : '<strong>Como funciona:</strong> envie o PDF do extrato do banco (ex: Sicredi). A IA lê os recebimentos PIX, ignora saídas/sócios/depósitos e confere contra todas as suas OS para não lançar em duplicidade.';

  document.getElementById('ext-pdf-group').style.display = ehNotas ? 'none' : 'flex';
  document.getElementById('ext-ignorar-wrap').style.display = ehNotas ? 'none' : 'inline-flex';
  document.getElementById('ext-data-group').style.display = ehNotas ? 'flex' : 'none';

  document.getElementById('ext-texto-lbl').textContent = ehNotas
    ? 'Cole as anotações dos atendimentos aqui:'
    : 'Ou cole o texto do extrato (Opcional se já enviou o PDF):';
  document.getElementById('ext-texto').placeholder = ehNotas
    ? '@texasrangerbarbershop\n@cleversonlima\nCPF 601.795.690-66\n1 tesoura\n70,00 Pix\n\n@cardosobarbearia\nCPF 851.849.340-49\n1 tesoura\n50,00 dinheiro\n20,00 Pix'
    : 'Se preferir, cole as linhas de RECEBIMENTO PIX aqui em vez de enviar o PDF...';
  document.getElementById('ext-btn-analisar').textContent = ehNotas ? '✨ Ler Anotações com IA' : '✨ Analisar Extrato com IA';

  document.getElementById('ext-etapa-input').style.display = 'flex';
  document.getElementById('ext-etapa-revisao').style.display = 'none';
  document.getElementById('extrato-pdf-modal').classList.add('open');
}

function fecharModalExtratoPdf() {
  document.getElementById('extrato-pdf-modal').classList.remove('open');
  extratoPdfBase64 = ''; extratoPdfNome = '';
}

function voltarInputExtratoPdf() {
  document.getElementById('ext-etapa-revisao').style.display = 'none';
  document.getElementById('ext-etapa-input').style.display = 'flex';
}

async function onExtratoPdfFileChange(event) {
  const file = event.target.files?.[0];
  const info = document.getElementById('ext-file-info');
  extratoPdfBase64 = ''; extratoPdfNome = '';
  if (!file) {
    info.textContent = 'Selecione o extrato mensal em PDF.';
    info.style.color = 'var(--muted)';
    return;
  }
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '');
  if (!isPdf) {
    event.target.value = '';
    info.textContent = '❌ Envie um arquivo .pdf válido.';
    info.style.color = 'var(--danger)';
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    event.target.value = '';
    info.textContent = '❌ Arquivo muito grande (máx. 15 MB).';
    info.style.color = 'var(--danger)';
    return;
  }
  try {
    info.textContent = '⏳ Carregando PDF...';
    info.style.color = 'var(--muted)';
    const dataUrl = await lerArquivoComoDataUrl(file);
    extratoPdfBase64 = String(dataUrl || '').split(',')[1] || '';
    extratoPdfNome = file.name || 'extrato.pdf';
    info.textContent = `✅ PDF pronto: ${extratoPdfNome} (${formatarTamanhoArquivo(file.size)}).`;
    info.style.color = 'var(--success)';
  } catch {
    event.target.value = '';
    info.textContent = '❌ Erro ao ler o PDF.';
    info.style.color = 'var(--danger)';
  }
}

async function chamarApiGeminiComPdf(apiKey, promptTexto, pdfBase64 = '') {
  const parts = [{ text: promptTexto }];
  if (pdfBase64) {
    parts.push({ inlineData: { mimeType: 'application/pdf', data: pdfBase64 } });
  }
  const body = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: 'HIGH' } }
  });
  let ultimoErro = 'Não foi possível conectar ao Gemini.';
  for (const model of GEMINI_CADEIA_MODELOS) {
    try {
      const res = await fetchComTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body },
        65000
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const texto = data?.candidates?.[0]?.content?.parts?.filter(p => !p.thought && p.text).map(p => p.text).join('').trim() ||
          data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
        if (texto) return { texto, modelo: model };
        ultimoErro = 'Resposta vazia recebida.'; continue;
      }
      const msgApi = data?.error?.message || `Erro ${res.status}`;
      if ((res.status === 400 && /api key/i.test(msgApi)) || res.status === 401 || res.status === 403) {
        throw new Error('Chave da API Gemini inválida ou sem permissão. Confira na aba Config.');
      }
      if (isRateLimitError(res.status, msgApi)) { ultimoErro = `Limite atingido no modelo ${model}.`; continue; }
      ultimoErro = msgApi;
    } catch (err) {
      if (err.message && (err.message.includes('Chave da API') || err.message.includes('API key'))) throw err;
      ultimoErro = err.message || ultimoErro;
    }
  }
  throw new Error(ultimoErro);
}

function diferencaDiasIso(isoA, isoB) {
  if (!isoA || !isoB) return 9999;
  const [y1, m1, d1] = isoA.split('-').map(Number);
  const [y2, m2, d2] = isoB.split('-').map(Number);
  if (!y1 || !y2) return 9999;
  return Math.round((new Date(y1, m1 - 1, d1) - new Date(y2, m2 - 1, d2)) / 86400000);
}

function encontrarClienteParaLoteOs(nomeStr, cpfRaw, cnpjRaw, igTrab, igPess) {
  const cpfDig = normalizarCpfCnpjChave(cpfRaw);
  const cnpjDig = normalizarCpfCnpjChave(cnpjRaw);

  let matchObj = encontrarClienteCorrespondenteDetalhado('', cpfRaw, '', true, cnpjRaw);
  if (matchObj) return matchObj;

  if (igPess) {
    const mPess = encontrarClientePorInstaPessoalBulk(igPess);
    if (mPess) {
      const cCpf = normalizarCpfCnpjChave(getClienteCpf(mPess.cliente));
      const cCnpj = normalizarCpfCnpjChave(getClienteCnpj(mPess.cliente));
      if (!(cpfDig && cCpf && cpfDig !== cCpf) && !(cnpjDig && cCnpj && cnpjDig !== cCnpj)) {
        return mPess;
      }
    }
  }

  if (igTrab) {
    const handlesNovo = extrairListaInstagram(igTrab, '').map(x => x.handle.toLowerCase());
    if (handlesNovo.length) {
      const candIg = clientes.filter(c => {
        const hs = extrairListaInstagram(c.instagram, c.instagramPessoal).map(x => x.handle.toLowerCase());
        if (!hs.some(h => handlesNovo.includes(h))) return false;
        const cCpf = normalizarCpfCnpjChave(getClienteCpf(c));
        const cCnpj = normalizarCpfCnpjChave(getClienteCnpj(c));
        if (cpfDig && cCpf && cpfDig !== cCpf) return false;
        if (cnpjDig && cCnpj && cnpjDig !== cCnpj) return false;
        return true;
      });
      if (candIg.length === 1) return { cliente: candIg[0], motivo: 'Instagram' };
    }
  }

  if (nomeStr.length >= 3) {
    const mNome = encontrarClientePorNomeBulk(nomeStr, cpfDig, cnpjDig);
    if (mNome) {
      const cCpf = normalizarCpfCnpjChave(getClienteCpf(mNome.cliente));
      const cCnpj = normalizarCpfCnpjChave(getClienteCnpj(mNome.cliente));
      if (!(cpfDig && cCpf && cpfDig !== cCpf) && !(cnpjDig && cCnpj && cnpjDig !== cCnpj)) {
        return mNome;
      }
    }
  }
  return null;
}

function verificarDuplicataOsExtrato(dataIso, valor, nome, cpfDig, cnpjDig, cliMatch) {
  const nomeN = normText(nome);
  const tokensNome = extrairTokensSignificativos(nome);
  const cCpfDig = cliMatch ? normalizarCpfCnpjChave(getClienteCpf(cliMatch)) : '';
  const cCnpjDig = cliMatch ? normalizarCpfCnpjChave(getClienteCnpj(cliMatch)) : '';

  let melhorExata = null;
  let melhorOutraData = null;

  ordens.forEach(o => {
    if (Math.abs((Number(o.total) || 0) - valor) > 0.05) return;

    const oCpf = normalizarCpfCnpjChave(getClienteCpf(o.cliente));
    const oCnpj = normalizarCpfCnpjChave(getClienteCnpj(o.cliente));
    const oNomeN = normText(o.cliente?.nome);

    let mesmoCliente = false;
    if (cliMatch && o.clienteId && o.clienteId === cliMatch.id) mesmoCliente = true;
    else if (cnpjDig && (oCnpj === cnpjDig || oCpf === cnpjDig)) mesmoCliente = true;
    else if (cpfDig && (oCpf === cpfDig || oCnpj === cpfDig)) mesmoCliente = true;
    else if (cCnpjDig && (oCnpj === cCnpjDig || oCpf === cCnpjDig)) mesmoCliente = true;
    else if (cCpfDig && (oCpf === cCpfDig || oCnpj === cCpfDig)) mesmoCliente = true;
    else if (nomeN.length >= 4 && oNomeN === nomeN) mesmoCliente = true;
    else if (tokensNome.length >= 2) {
      const oTokens = extrairTokensSignificativos(o.cliente?.nome);
      let hits = 0;
      tokensNome.forEach(w1 => {
        if (oTokens.some(w2 => w1 === w2 || (w1.length >= 4 && w2.startsWith(w1)) || (w2.length >= 4 && w1.startsWith(w2)))) hits++;
      });
      if (hits >= 2) mesmoCliente = true;
    }

    if (!mesmoCliente) return;

    const diff = Math.abs(diferencaDiasIso(o.data, dataIso));
    if (diff <= 5) {
      if (!melhorExata || diff < melhorExata.diff) melhorExata = { os: o, diff };
    } else if (diff <= 65) {
      if (!melhorOutraData || diff < melhorOutraData.diff) melhorOutraData = { os: o, diff };
    }
  });

  if (melhorExata) {
    return { status: 'exata', os: melhorExata.os, msg: `⛔ Já lançada: ${melhorExata.os.numero} (${formatDateBr(melhorExata.os.data)})` };
  }
  if (melhorOutraData) {
    return { status: 'outra_data', os: melhorOutraData.os, msg: `⚠️ OS igual em outra data: ${melhorOutraData.os.numero} (${formatDateBr(melhorOutraData.os.data)})` };
  }
  return { status: 'nova', os: null, msg: '✅ Nova (não lançada)' };
}

async function analisarExtratoPdfIa() {
  const key = (empresa.geminiKey || '').trim();
  if (!key) { showToast('Configure sua chave Gemini na aba Config para usar a IA.', 'warn'); return; }
  if (!navigator.onLine) { showToast('Sem internet para processar com a IA.', 'error'); return; }

  const ehNotas = extModo === 'anotacoes';
  const textoColado = document.getElementById('ext-texto').value.trim();

  if (ehNotas && !textoColado) {
    showToast('Cole as anotações dos atendimentos primeiro.', 'warn');
    return;
  }
  if (!ehNotas && !extratoPdfBase64 && !textoColado) {
    showToast('Selecione o arquivo PDF do extrato (ou cole o texto abaixo).', 'warn');
    return;
  }

  const ignorarSocios = document.getElementById('ext-ignorar-socios').checked;
  const servicoPadrao = document.getElementById('ext-servico-padrao').value;
  const dataPadraoNotas = document.getElementById('ext-data-padrao').value || todayIso();
  const btn = document.getElementById('ext-btn-analisar');
  btn.disabled = true; btn.textContent = ehNotas ? '✨ Lendo anotações...' : '✨ Lendo extrato com IA...';

  const promptIa = ehNotas ? `Você é um extrator de Ordens de Serviço a partir de anotações de campo (afiação e venda de tesouras).
Recebi blocos de atendimentos contendo @instagram, CPF/CNPJ, quantidade de tesouras e pagamentos (Pix, dinheiro, cartão — inclusive pagamento dividido em mais de uma linha!).
REGRAS:
1. Cada bloco separado representa UM cliente/atendimento (nunca misture dois CPFs diferentes no mesmo item).
2. Para cada bloco:
   - "data": formato "YYYY-MM-DD" se citada no texto; se não houver data, deixe "".
   - "nome": nome da pessoa/empresa se houver escrito fora do @ (se só houver @, deixe "").
   - "instagram": o @ do salão/barbearia/trabalho (se houver apenas um @ no bloco, coloque aqui).
   - "instagramPessoal": se houver um 2º @ no bloco (pessoal do barbeiro), coloque aqui (senão "").
   - "cpf": documento de 11 dígitos (senão "").
   - "cnpj": documento de 14 dígitos (senão "").
   - "servico": use "${servicoPadrao}", a menos que o texto diga claramente "venda"/"comprou"/"tesoura nova" (nesse caso use "Vendas de Tesouras").
   - "qtd": número inteiro de tesouras (ex: "2 tesouras" -> 2). Se não citado, use 1.
   - "valor": SOMA TOTAL em reais paga pelo cliente naquele bloco (ex: "50,00 dinheiro" + "20,00 Pix" -> 70.00).
   - "pagamento": resumo curto da forma de pagamento (ex: "Pix", "R$ 50,00 dinheiro + R$ 20,00 Pix", "cartão").
3. Retorne ESTRITAMENTE um array JSON puro (sem markdown):
[{"data":"","nome":"","instagram":"","instagramPessoal":"","cpf":"","cnpj":"","servico":"${servicoPadrao}","qtd":1,"valor":0,"pagamento":""}]

ANOTAÇÕES:
${textoColado}` : `Extraia TODOS os recebimentos de clientes (RECEBIMENTO PIX) deste extrato bancário brasileiro para gerar Ordens de Serviço.
REGRAS:
1. Inclua APENAS entradas positivas de PIX de clientes ("RECEBIMENTO PIX", "PIX_CRED", "PIX_CRE").
2. IGNORE completamente:
   - Saídas/pagamentos/compras/tarifas/boletos/pedágios/faturas ("PAGAMENTO PIX", "PIX_DEB", "COMPRAS NACIONAIS", "DEB", "DEBITO", "TAR", "LIQUIDACAO").
   - Depósitos em dinheiro ("DEP DINHEIRO", "SAQUE PAGUE").
   - Transferências entre contas ("TRANSF ENTRE CONTAS") e devoluções ("DEVOLUCAO PIX", "AIRBNB").
   ${ignorarSocios ? '- Transferências ou recebimentos de sócios/empresa própria: "AFIACAO POLIFIO" (CNPJ 56384271000142), "FERNANDA LUCELI" (CPF 00489809006), "ARI RENATO PAZ" (CPF 56539533004), "JOAO ANTONIO LATORRE" (CPF 03926655062).' : ''}
3. Para cada recebimento:
   - "data": formato "YYYY-MM-DD".
   - "cpf": se o documento tiver 11 dígitos, coloque aqui (senão "").
   - "cnpj": se o documento tiver 14 dígitos, coloque aqui (senão "").
   - "nome": nome do pagador/empresa limpo (sem repetir o número do CNPJ na frente do nome e sem palavras como "RECEBIMENTO PIX" ou "PIX_CRED").
   - "valor": número decimal (ex: 135.00).
4. Retorne ESTRITAMENTE um array JSON puro (sem markdown):
[{"data":"YYYY-MM-DD","nome":"","cpf":"","cnpj":"","valor":0}]
${textoColado ? `\nTEXTO COMPLEMENTAR:\n${textoColado}` : ''}`;

  try {
    const resp = await chamarApiGeminiComPdf(key, promptIa, ehNotas ? '' : extratoPdfBase64);
    const matchJson = resp.texto.replace(/^```json\s*/i, '').replace(/```$/i, '').trim().match(/\[[\s\S]*\]/);
    if (!matchJson) throw new Error('A IA não conseguiu identificar lançamentos válidos nesse texto/PDF.');
    const arr = JSON.parse(matchJson[0]);
    if (!Array.isArray(arr) || !arr.length) throw new Error('Nenhum lançamento encontrado.');

    extratoIaItens = [];
    arr.forEach((it, idx) => {
      const valor = parseFloat(it.valor);
      if (isNaN(valor) || valor <= 0) return;

      let cpfRaw = String(it.cpf || '').trim();
      let cnpjRaw = String(it.cnpj || '').trim();
      if (onlyDigits(cpfRaw).length === 14 && !cnpjRaw) { cnpjRaw = cpfRaw; cpfRaw = ''; }
      if (onlyDigits(cnpjRaw).length === 11 && !cpfRaw) { cpfRaw = cnpjRaw; cnpjRaw = ''; }
      if (onlyDigits(cpfRaw).length === 11) cpfRaw = formatarCpf(cpfRaw);
      if (onlyDigits(cnpjRaw).length === 14) cnpjRaw = formatarCnpj(cnpjRaw);

      const cpfDig = normalizarCpfCnpjChave(cpfRaw);
      const cnpjDig = normalizarCpfCnpjChave(cnpjRaw);
      const nomeRaw = String(it.nome || '').trim().replace(/^[\d.\-\/]+\s+/, '').trim();
      const igTrab = String(it.instagram || '').trim();
      const igPess = String(it.instagramPessoal || '').trim();
      const nomeN = normText(nomeRaw);

      if (!ehNotas && ignorarSocios) {
        if (EXTRATO_DOCS_INTERNOS.has(cpfDig) || EXTRATO_DOCS_INTERNOS.has(cnpjDig)) return;
        if (nomeN.includes('afiacao polifio') || nomeN.includes('fernanda luceli') || nomeN.includes('ari renato') || nomeN.includes('airbnb')) return;
      }

      const nomeExibir = nomeRaw || ((igPess && igTrab) ? `${igPess} (${igTrab})` : (igTrab || igPess || 'Cliente'));
      const dataIso = (it.data && /^\d{4}-\d{2}-\d{2}$/.test(it.data)) ? it.data : (ehNotas ? dataPadraoNotas : todayIso());

      const matchObj = encontrarClienteParaLoteOs(nomeRaw, cpfRaw, cnpjRaw, igTrab, igPess);
      const cliMatch = matchObj?.cliente || null;
      const dup = verificarDuplicataOsExtrato(dataIso, valor, nomeExibir, cpfDig, cnpjDig, cliMatch);

      const extrasCli = [];
      if (cliMatch) {
        if (cpfDig && !normalizarCpfCnpjChave(getClienteCpf(cliMatch))) extrasCli.push(`CPF ${cpfRaw}`);
        if (cnpjDig && !normalizarCpfCnpjChave(getClienteCnpj(cliMatch))) extrasCli.push(`CNPJ ${cnpjRaw}`);
        if (igTrab && !String(cliMatch.instagram || '').trim()) extrasCli.push(igTrab);
        if (igPess && !String(cliMatch.instagramPessoal || '').trim()) extrasCli.push(igPess);
      }

      const pgtoStr = String(it.pagamento || '').trim();
      const obsOs = ehNotas ? (pgtoStr ? `Pgto: ${pgtoStr}` : 'Lançada via Anotações') : 'Lançada via Extrato PIX';
      const servicoItem = OPCOES_SERVICO.includes(it.servico) ? it.servico : servicoPadrao;
      const qtdItem = Math.max(1, parseInt(it.qtd, 10) || 1);

      extratoIaItens.push({
        idx: uid() + idx,
        data: dataIso,
        nomePix: nomeExibir,
        cpfPix: cpfRaw,
        cnpjPix: cnpjRaw,
        igTrab,
        igPess,
        valor,
        servico: servicoItem,
        qtd: qtdItem,
        obsOs,
        cliMatch,
        matchVia: matchObj?.motivo || '',
        completaDoc: extrasCli.join(' • '),
        dupStatus: dup.status,
        dupMsg: dup.msg,
        checked: dup.status === 'nova'
      });
    });

    if (!extratoIaItens.length) {
      throw new Error(ehNotas ? 'Nenhum atendimento válido encontrado nas anotações.' : 'Todos os itens do extrato eram saídas, sócios ou depósitos (nenhum PIX de cliente).');
    }

    renderTabelaExtratoPdf();
    document.getElementById('ext-etapa-input').style.display = 'none';
    document.getElementById('ext-etapa-revisao').style.display = 'flex';
  } catch (err) {
    showToast(err.message || 'Erro ao analisar.', 'error');
  } finally {
    btn.disabled = false; btn.textContent = ehNotas ? '✨ Ler Anotações com IA' : '✨ Analisar Extrato com IA';
  }
}

function updateExtratoItemCampo(idx, campo, val) {
  const it = extratoIaItens[idx];
  if (!it) return;
  if (campo === 'checked') it.checked = !!val;
  else if (campo === 'servico') it.servico = val;
  else if (campo === 'qtd') it.qtd = Math.max(1, parseFloat(val) || 1);
  atualizarResumoExtratoPdf();
}

function toggleTodosExtratoPdf() {
  const marcaveis = extratoIaItens.filter(x => x.dupStatus === 'nova');
  const alvos = marcaveis.length ? marcaveis : extratoIaItens;
  const todosMarcados = alvos.every(x => x.checked);
  alvos.forEach(x => { x.checked = !todosMarcados; });
  renderTabelaExtratoPdf();
}

function atualizarResumoExtratoPdf() {
  const novas = extratoIaItens.filter(x => x.dupStatus === 'nova').length;
  const dups = extratoIaItens.filter(x => x.dupStatus === 'exata').length;
  const alertas = extratoIaItens.filter(x => x.dupStatus === 'outra_data').length;
  const sel = extratoIaItens.filter(x => x.checked);
  const totSel = sel.reduce((s, x) => s + x.valor, 0);

  document.getElementById('ext-resumo-txt').textContent = `${sel.length} selecionada(s) (${formatMoney(totSel)}) de ${extratoIaItens.length} item(ns)`;
  document.getElementById('ext-resumo-sub').textContent = `${novas} nova(s) • ${dups} já lançada(s) • ${alertas} em outra data (conferir)`;
}

function renderTabelaExtratoPdf() {
  atualizarResumoExtratoPdf();
  const tbody = document.getElementById('ext-tabela-tbody');
  if (!extratoIaItens.length) {
    tbody.innerHTML = `<tr><td colspan="5" class="empty-state">Nenhum lançamento encontrado.</td></tr>`;
    return;
  }

  tbody.innerHTML = extratoIaItens.map((it, idx) => {
    const rowCls = it.dupStatus === 'exata' ? 'ext-row-dup' : (it.dupStatus === 'outra_data' ? 'ext-row-warn' : '');
    const docsPix = [it.cpfPix ? `CPF: ${it.cpfPix}` : '', it.cnpjPix ? `CNPJ: ${it.cnpjPix}` : ''].filter(Boolean).join(' • ');
    const igHtml = (it.igTrab || it.igPess) ? renderInstagramBadge(it.igTrab, it.igPess) : '';

    let cliHtml = '';
    if (it.cliMatch) {
      const cidade = [it.cliMatch.cidade, it.cliMatch.estado].filter(Boolean).join(' - ');
      cliHtml = `
        <div><strong>${escapeHtml(it.nomePix)}</strong></div>
        <div style="font-size:11px; color:var(--success); margin-top:2px;">
          👤 <strong>${escapeHtml(it.cliMatch.nome)}</strong>${cidade ? ` (${escapeHtml(cidade)})` : ''}
          <span class="badge badge-agendado" style="font-size:10px;">via ${escapeHtml(it.matchVia)}</span>
          ${it.completaDoc ? `<span class="badge badge-concluida" style="font-size:10px;">+ ${escapeHtml(it.completaDoc)}</span>` : ''}
        </div>
        ${igHtml}
        ${docsPix ? `<div style="font-size:10.5px; color:var(--muted);">${escapeHtml(docsPix)}</div>` : ''}
      `;
    } else {
      cliHtml = `
        <div><strong>${escapeHtml(it.nomePix)}</strong> <span class="badge badge-sem-nf" style="font-size:10px;">🆕 Sem cadastro</span></div>
        ${igHtml}
        ${docsPix ? `<div style="font-size:11px; color:var(--muted); margin-top:2px;">${escapeHtml(docsPix)}</div>` : ''}
      `;
    }

    const badgeDupCls = it.dupStatus === 'exata' ? 'badge-cancelado' : (it.dupStatus === 'outra_data' ? 'badge-sem-nf' : 'badge-concluida');

    return `<tr class="${rowCls}">
      <td style="text-align:center;"><input type="checkbox" ${it.checked ? 'checked' : ''} onchange="updateExtratoItemCampo(${idx},'checked',this.checked)" /></td>
      <td><strong>${formatDateBr(it.data)}</strong></td>
      <td>${cliHtml}</td>
      <td>
        <div style="display:flex; align-items:center; gap:4px; flex-wrap:wrap;">
          <select class="ext-srv-sel" onchange="updateExtratoItemCampo(${idx},'servico',this.value)">
            ${OPCOES_SERVICO.map(op => `<option value="${escapeHtml(op)}" ${it.servico===op?'selected':''}>${escapeHtml(op)}</option>`).join('')}
          </select>
          <input type="number" class="ext-qtd-inp" min="1" step="1" value="${it.qtd}" title="Quantidade" onchange="updateExtratoItemCampo(${idx},'qtd',this.value)" />
          <strong>${formatMoney(it.valor)}</strong>
        </div>
        ${it.obsOs ? `<div style="font-size:11px; color:var(--muted); margin-top:2px;">📝 ${escapeHtml(it.obsOs)}</div>` : ''}
      </td>
      <td><span class="badge ${badgeDupCls}" style="white-space:normal;">${escapeHtml(it.dupMsg)}</span></td>
    </tr>`;
  }).join('');
}

async function confirmarSalvarExtratoPdf() {
  if (!currentUser) return;
  const selecionados = extratoIaItens.filter(x => x.checked);
  if (!selecionados.length) { showToast('Selecione pelo menos 1 lançamento para gerar OS.', 'warn'); return; }

  const btn = document.getElementById('ext-btn-salvar');
  btn.disabled = true; btn.textContent = '💾 Gerando OS...';

  const autoCad = document.getElementById('ext-auto-cad').checked;
  const statusPadrao = document.getElementById('ext-status-padrao').value || 'Concluída - NF não emitida';

  let maxNum = 0;
  ordens.forEach(o => {
    const m = String(o.numero || '').match(/\d+/);
    if (m) { const n = parseInt(m[0], 10); if (n > maxNum) maxNum = n; }
  });

  const novasOs = [];
  const clientesSalvarMap = new Map();
  const clientesCriadosSessao = [];
  const baseTime = Date.now();

  selecionados.forEach((it, i) => {
    maxNum++;
    const numOs = `OS-${String(maxNum).padStart(4, '0')}`;
    let cli = it.cliMatch;

    if (!cli && autoCad) {
      cli = clientesCriadosSessao.find(nc =>
        (it.cnpjPix && normalizarCpfCnpjChave(nc.cnpj) === normalizarCpfCnpjChave(it.cnpjPix)) ||
        (it.cpfPix && normalizarCpfCnpjChave(nc.cpf) === normalizarCpfCnpjChave(it.cpfPix))
      ) || null;
      if (!cli) {
        const novoId = uid() + i;
        cli = {
          id: novoId,
          nome: it.nomePix,
          cpf: it.cpfPix || '',
          cnpj: it.cnpjPix || '',
          cpfCnpj: it.cnpjPix || it.cpfPix || '',
          telefone: '',
          instagram: it.igTrab || '',
          instagramPessoal: it.igPess || '',
          endereco: '',
          cidade: '',
          estado: '',
          criadoEm: baseTime + i
        };
        clientesCriadosSessao.push(cli);
        clientesSalvarMap.set(novoId, cli);
      }
    } else if (cli && autoCad) {
      const cliBase = clientesSalvarMap.get(cli.id) || { ...cli, cpf: getClienteCpf(cli), cnpj: getClienteCnpj(cli) };
      let mudouCli = false;
      const cCpfDig = normalizarCpfCnpjChave(cliBase.cpf);
      const cCnpjDig = normalizarCpfCnpjChave(cliBase.cnpj);
      if (it.cpfPix && !cCpfDig) { cliBase.cpf = it.cpfPix; mudouCli = true; }
      if (it.cnpjPix && !cCnpjDig) { cliBase.cnpj = it.cnpjPix; mudouCli = true; }
      if (it.igTrab && !String(cliBase.instagram || '').trim()) { cliBase.instagram = it.igTrab; mudouCli = true; }
      if (it.igPess && !String(cliBase.instagramPessoal || '').trim()) { cliBase.instagramPessoal = it.igPess; mudouCli = true; }
      if (mudouCli) {
        cliBase.cpfCnpj = cliBase.cnpj || cliBase.cpf;
        clientesSalvarMap.set(cliBase.id, cliBase);
        cli = cliBase;
      }
    }

    const cliFinal = cli ? (clientesSalvarMap.get(cli.id) || cli) : null;
    const cpfOs = cliFinal ? (getClienteCpf(cliFinal) || it.cpfPix) : it.cpfPix;
    const cnpjOs = cliFinal ? (getClienteCnpj(cliFinal) || it.cnpjPix) : it.cnpjPix;
    const qtd = Math.max(1, Number(it.qtd) || 1);
    const valorUnit = Number((it.valor / qtd).toFixed(2));

    const osObj = {
      id: uid() + 'e' + i,
      numero: numOs,
      data: it.data,
      status: statusPadrao,
      clienteId: cliFinal ? cliFinal.id : '',
      cliente: {
        nome: cliFinal ? (cliFinal.nome || it.nomePix) : it.nomePix,
        cpf: cpfOs,
        cnpj: cnpjOs,
        cpfCnpj: cnpjOs || cpfOs,
        telefone: cliFinal?.telefone || '',
        instagram: cliFinal?.instagram || it.igTrab || '',
        instagramPessoal: cliFinal?.instagramPessoal || it.igPess || '',
        endereco: cliFinal?.endereco || '',
        cidade: cliFinal?.cidade || '',
        estado: cliFinal?.estado || ''
      },
      itens: [{ produto: it.servico, qtd, valorUnit }],
      subtotal: it.valor,
      desconto: 0,
      total: it.valor,
      observacoes: it.obsOs || 'Lançada em Lote (IA)',
      criadoEm: baseTime + i
    };
    novasOs.push(osObj);
  });

  try {
    const listaCli = Array.from(clientesSalvarMap.values());
    if (listaCli.length) await salvarEmLotesFirestore('clientes', listaCli);
    await salvarEmLotesFirestore('ordens', novasOs);

    fecharModalExtratoPdf();
    renderOsList();
    renderClientes();
    if (document.getElementById('tab-relatorios').classList.contains('active')) {
      popularAnosRelatorio();
      renderRelatorios();
    }
    showToast(`✅ ${novasOs.length} OS lançada(s)${listaCli.length ? ` e ${listaCli.length} cadastro(s) atualizado(s)` : ''}!`);
  } catch {
    showToast('Erro ao salvar as OS no banco.', 'error');
  } finally {
    btn.disabled = false; btn.textContent = '💾 Lançar OS Selecionadas';
  }
}
function init() {
  aplicarTema(localStorage.getItem(DARK_MODE_KEY) === '1');
  carregarIgnoradosDuplicados();
  try { mapaCidadesCache = JSON.parse(localStorage.getItem(MAPA_CACHE_KEY) || '{}'); } catch { mapaCidadesCache = {}; }
  const savedEmail = localStorage.getItem(SAVED_EMAIL_KEY); if (savedEmail) document.getElementById('auth-email').value = savedEmail;
  document.getElementById('rel-mes').value = String(new Date().getMonth() + 1).padStart(2, '0');
  popularAnosRelatorio(); resetOsForm(); resetGastoForm(); resetEsperaForm();
}
init();
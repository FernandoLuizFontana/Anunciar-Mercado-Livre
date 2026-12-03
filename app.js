// ============================================
// IMPORTAÇÕES
// ============================================
const fs = require('fs');
const path = require('path');
const axios = require('axios');
const express = require('express');
const multer = require('multer');
const FormData = require('form-data');
const { Jimp } = require('jimp');
const { spawn } = require('child_process');
const TOKEN_FILE = './ml_tokens.json';

// ============================================
// INICIALIZAÇÃO DO EXPRESS
// ============================================
const app = express();
const upload = multer({ storage: multer.memoryStorage() });

// ============================================
// CONFIGURAÇÕES DO MERCADO LIVRE
// ============================================
// Os dados ficam no config.json, na mesma pasta do app.js
function carregarConfig() {
    const arquivo = path.join(__dirname, 'config.json');
    let config;
    try {
        // O replace remove o BOM que alguns editores do Windows adicionam
        config = JSON.parse(fs.readFileSync(arquivo, 'utf-8').replace(/^\uFEFF/, ''));
    } catch (error) {
        console.error(`❌ Não foi possível ler o config.json: ${error.message}`);
        process.exit(1);
    }

    for (const campo of ['app_id', 'client_secret', 'redirect_uri']) {
        if (!config[campo]) {
            console.error(`❌ Falta o campo "${campo}" no config.json`);
            process.exit(1);
        }
    }
    return config;
}

const config = carregarConfig();
const MERCADO_LIVRE = {
    APP_ID: config.app_id,
    CLIENT_SECRET: config.client_secret,
    REDIRECT_URI: config.redirect_uri
};

function salvarTokens(tokens) {
    const dados = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        user_id: tokens.user_id,
        expires_in: tokens.expires_in, // segundos (geralmente 21600)
        obtained_at: Date.now(),       // timestamp de quando foi gerado
        expires_at: Date.now() + (tokens.expires_in * 1000)
    };
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(dados, null, 2));
    return dados;
}

function carregarTokens() {
    if (!fs.existsSync(TOKEN_FILE)) return null;
    return JSON.parse(fs.readFileSync(TOKEN_FILE, 'utf-8'));
}

// Placas do seletor: editáveis no config.json (campo "identificadores")
const IDENTIFICADORES = config.identificadores || [
    { codigo: 'MLB264689', nome: 'Placa Principal (Main)' },
    { codigo: 'MLB118023', nome: 'Placa Fonte', atributo_codigo: 'BOARD_CODE' }
];
if (!Array.isArray(IDENTIFICADORES) || !IDENTIFICADORES.length || IDENTIFICADORES.some(i => !i?.codigo || !i?.nome)) {
    console.error('❌ No config.json, "identificadores" precisa ser uma lista com "codigo" e "nome" em cada item');
    process.exit(1);
}

// Confere o tamanho e o dígito verificador do GTIN (EAN/UPC)
function gtinValido(gtin) {
    if (!/^(\d{8}|\d{12,14})$/.test(gtin)) return false;
    const soma = [...gtin].reverse().reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0);
    return soma % 10 === 0;
}

// ============================================
// CONFIGURAÇÕES DO EXPRESS
// ============================================
app.set('view engine', 'ejs');

// ============================================
// MIDDLEWARE - SEGURANÇA
// ============================================
app.use((req, res, next) => {
    // Verifica se o hostname é o domínio permitido
    if (req.headers.host/*  && req.headers.host.includes('fenixsteve.com.br')  */) {
        next();
    } else {
        res.status(403).send('Acesso direto por IP não permitido.');
    }
});

// GET: A raiz leva direto para a página de publicação
app.get('/', (req, res) => {
    res.redirect('/publicar');
});

// ============================================
// ROTAS - MERCADO LIVRE OAUTH2
// ============================================

// GET: Redireciona para authorization do Mercado Livre
app.get('/login-ml', (req, res) => {
    const authUrl = `https://auth.mercadolivre.com.br/authorization?response_type=code&client_id=${MERCADO_LIVRE.APP_ID}&redirect_uri=${MERCADO_LIVRE.REDIRECT_URI}`;
    res.redirect(authUrl);
});

// GET: Callback após autorização do Mercado Livre
app.get('/callback', async (req, res) => {
    const code = req.query.code;

    if (!code) {
        return res.status(400).send('Código de autorização não encontrado.');
    }

    try {
        // Troca o código de autorização por tokens
        const url = "https://api.mercadolibre.com/oauth/token";
        const payload = new URLSearchParams({
            grant_type: 'authorization_code',
            client_id: MERCADO_LIVRE.APP_ID,
            client_secret: MERCADO_LIVRE.CLIENT_SECRET,
            code: code,
            redirect_uri: MERCADO_LIVRE.REDIRECT_URI
        });

        const response = await axios.post(url, payload.toString(), {
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });

        const tokens = response.data;

        console.log("✅ SUCESSO! TOKENS GERADOS:");
        console.log(tokens);

        salvarTokens(tokens);

        // Página de confirmação (sem mostrar os tokens na tela)
        res.send(`<!DOCTYPE html>
<html lang="pt-br">
<head>
    <meta charset="UTF-8">
    <title>Login concluído</title>
</head>
<body style="font-family:'Segoe UI',sans-serif; background:#ebebeb; text-align:center; padding:40px;">
    <h2>✅ Login realizado com sucesso!</h2>
    <p>Os tokens foram salvos no servidor.</p>
    <a href="/publicar" style="display:inline-block; background:#3483fa; color:white; padding:15px 25px; border-radius:6px; text-decoration:none;">Voltar ao site</a>
</body>
</html>`);

    } catch (error) {
        console.error("❌ ERRO AO GERAR TOKEN:");
        console.error(error.response ? error.response.data : error.message);
        res.status(500).json(error.response ? error.response.data : { error: "Erro interno" });
    }
});

app.get('/token-status', (req, res) => {
    const dados = carregarTokens();

    if (!dados) {
        return res.json({ valido: false, motivo: 'Nenhum token gerado ainda' });
    }

    const agora = Date.now();
    const restanteMs = dados.expires_at - agora;
    const restanteSeg = Math.floor(restanteMs / 1000);

    res.json({
        valido: restanteMs > 0,
        expira_em_segundos: restanteSeg > 0 ? restanteSeg : 0,
        expira_em_minutos: restanteSeg > 0 ? Math.floor(restanteSeg / 60) : 0,
        expirado: restanteMs <= 0
    });
});

app.get('/refresh-token', async (req, res) => {
    const dados = carregarTokens();

    if (!dados || !dados.refresh_token) {
        return res.status(400).json({ error: 'Nenhum refresh_token disponível. Faça login novamente.' });
    }

    try {
        const url = "https://api.mercadolibre.com/oauth/token";
        const payload = new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: MERCADO_LIVRE.APP_ID,
            client_secret: MERCADO_LIVRE.CLIENT_SECRET,
            refresh_token: dados.refresh_token
        });

        const response = await axios.post(url, payload.toString(), {
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });

        const novosTokens = salvarTokens(response.data);

        console.log("🔄 Token renovado com sucesso!");
        res.json({ message: 'Token renovado!', ...novosTokens });

    } catch (error) {
        console.error("❌ ERRO AO RENOVAR TOKEN:", error.response ? error.response.data : error.message);
        res.status(500).json(error.response ? error.response.data : { error: "Erro ao renovar" });
    }
});

// ============================================
// ROTAS - PROCESSAMENTO DE IMAGENS E PUBLICAÇÃO
// ============================================

// Python da venv e o script que carrega o CUDA antes de chamar o rembg
const pythonPath = path.join(__dirname, 'venv', 'Scripts', 'python.exe');
const rembgScript = path.join(__dirname, 'rembg_gpu.py');

// Pode ser trocado no config.json: "rembg_model": "birefnet-general-lite"
const REMBG_MODEL = config.rembg_model || 'birefnet-general-lite';
const USE_GPU = config.use_gpu || false;

// GET: Página de publicação
app.get('/publicar', (req, res) => {
    res.render('publicar', { identificadores: IDENTIFICADORES });
});

// POST: Remover fundo da imagem
app.post('/remover-fundo', upload.single('foto'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, error: "Nenhuma foto enviada." });
        }

        console.log(`🤖 Processando imagem: ${req.file.originalname}...`);

        // Redimensiona a imagem se necessário
        const image = await Jimp.read(req.file.buffer);
        if (image.bitmap.width > 1280) {
            image.resize({ w: 1280 });
        }
        const inputBuffer = await image.getBuffer(Jimp.MIME_PNG || 'image/png');

        // Executa rembg via stream (stdin/stdout)
        const child = spawn(pythonPath, [rembgScript, 'i', '-m', REMBG_MODEL, '-', '-'], { 
            shell: false,
            env: { 
                ...process.env, 
                CUDA_VISIBLE_DEVICES: USE_GPU ? '0' : '-1' // -1 -> Usa o CPU | 0 -> Usa a GPU
            }
        });

        let chunks = [];
        let errorMsg = '';

        // Tratamento de erros no stdin
        child.stdin.on('error', (err) => {
            console.error("⚠️ Erro no STDIN:", err.message);
        });

        // Coleta dados do stdout
        child.stdout.on('data', (chunk) => chunks.push(chunk));
        
        // Coleta mensagens de erro
        child.stderr.on('data', (data) => errorMsg += data.toString());

        // Processa resultado quando rembg termina
        child.on('close', (code) => {
            if (code !== 0) {
                console.error("❌ Erro do rembg:", errorMsg);
                if (!res.headersSent) {
                    res.status(500).json({ success: false, error: "Falha no processamento" });
                }
                return;
            }

            // O onnxruntime cai para o processador sem dar erro, então avisa no console
            if (errorMsg.includes('running on CPU') && USE_GPU) {
                console.warn("⚠️ A GPU não foi usada:", errorMsg);
            }

            const finalBuffer = Buffer.concat(chunks);
            res.json({
                success: true,
                base64: `data:image/png;base64,${finalBuffer.toString('base64')}`
            });
            console.log("✅ Imagem processada com sucesso!");
        });

        // Envia a imagem para o rembg processar
        child.stdin.write(inputBuffer);
        child.stdin.end();

    } catch (error) {
        console.error("❌ Erro Geral:", error);
        if (!res.headersSent) {
            res.status(500).json({ success: false, error: error.message });
        }
    }
});

// POST: Publicar produto no Mercado Livre
app.post('/publicar', upload.array('fotos', 10), async (req, res) => {
    try {
        const dadosFormulario = req.body;
        const arquivos = req.files;

        if (!arquivos || arquivos.length === 0) {
            return res.status(400).json({ success: false, error: "Selecione ao menos uma foto." });
        }

        const novo = dadosFormulario.condicao === 'new';
        const gtin = (dadosFormulario.gtin || '').trim();
        if (novo && !gtinValido(gtin)) {
            return res.status(400).json({ success: false, error: "Produto novo exige um GTIN (código de barras) válido." });
        }

        const identificador = IDENTIFICADORES.find(i => i.codigo === dadosFormulario.categoria);
        if (!identificador) {
            return res.status(400).json({ success: false, error: "Categoria não encontrada no config.json." });
        }

        // Usa o token salvo pelo login/renovação
        const tokens = carregarTokens();
        if (!tokens || Date.now() >= tokens.expires_at) {
            return res.status(401).json({ success: false, error: "Token ausente ou expirado. Faça login ou renove o token." });
        }

        // Medidas da embalagem (obrigatórias): cm e gramas, números inteiros
        const medidas = {
            SELLER_PACKAGE_HEIGHT: [dadosFormulario.altura, 'cm'],
            SELLER_PACKAGE_WIDTH: [dadosFormulario.largura, 'cm'],
            SELLER_PACKAGE_LENGTH: [dadosFormulario.comprimento, 'cm'],
            SELLER_PACKAGE_WEIGHT: [dadosFormulario.peso, 'g']
        };
        if (Object.values(medidas).some(([valor]) => !/^[1-9]\d*$/.test(valor || ''))) {
            return res.status(400).json({ success: false, error: "Preencha altura, largura, comprimento (cm) e peso (g) da embalagem com números inteiros." });
        }
        const atributosEmbalagem = Object.entries(medidas)
            .map(([id, [valor, unidade]]) => ({ id, value_name: `${valor} ${unidade}` }));

        // PASSO 1: Upload das fotos para o Mercado Livre
        console.log("📸 Iniciando upload de imagens...");
        const fotosIds = [];

        for (const file of arquivos) {
            console.log(`📸 Enviando: ${file.originalname}`);

            const form = new FormData();
            form.append('file', file.buffer, {
                filename: file.originalname,
                contentType: file.mimetype,
            });

            const uploadRes = await axios.post('https://api.mercadolibre.com/pictures', form, {
                headers: {
                    ...form.getHeaders(),
                    'Authorization': `Bearer ${tokens.access_token}`
                }
            });

            fotosIds.push({ id: uploadRes.data.id });
        }

        console.log(`✅ ${fotosIds.length} foto(s) enviada(s)`);

        // PASSO 2: Criar anúncio no Mercado Livre
        console.log("📤 Criando anúncio...");
        
        const payload = {
            family_name: dadosFormulario.titulo,
            category_id: dadosFormulario.categoria,
            price: parseFloat(dadosFormulario.preco),
            currency_id: "BRL",
            available_quantity: 1,
            buying_mode: "buy_it_now",
            listing_type_id: dadosFormulario.tipo || "gold_pro",
            condition: novo ? "new" : "used",
            pictures: fotosIds,
            seller_custom_field: dadosFormulario.sku || dadosFormulario.codigo,
            attributes: [
                { id: "BRAND", value_name: dadosFormulario.marca },
                { id: "MODEL", value_name: dadosFormulario.modelo },
                { 
                    id: identificador.atributo_codigo || "DEVICE_PART_NUMBER",
                    value_name: dadosFormulario.codigo 
                },
                // Condição do item: 2230284 = "Novo", 2230581 = "Usado"
                { id: "ITEM_CONDITION", value_id: novo ? "2230284" : "2230581" },
                // Novo envia o GTIN; usado informa o motivo (17055160 = sem código cadastrado)
                novo
                    ? { id: "GTIN", value_name: gtin }
                    : { id: "EMPTY_GTIN_REASON", value_id: "17055160" },
                ...atributosEmbalagem
            ],
            shipping: {
                mode: "me2",
                local_pick_up: false,
                free_shipping: dadosFormulario.frete === 'true'
            },
            sale_terms: [
                {"id": "WARRANTY_TYPE", "value_name": "Garantia do vendedor"},
                {"id": "WARRANTY_TIME", "value_name": dadosFormulario.garantia ? `${dadosFormulario.garantia} dias` : "Sem garantia"}
            ]
        };

        console.log("Atributos enviados:", JSON.stringify(payload.attributes));
        const { data } = await axios.post('https://api.mercadolibre.com/items', payload, {
            headers: { 'Authorization': `Bearer ${tokens.access_token}` }
        });

        // O anúncio já existe: daqui em diante, uma falha vira aviso (para não publicar duplicado)
        const avisos = [];
        const auth = { headers: { 'Authorization': `Bearer ${tokens.access_token}` } };

        // PASSO 3: Pausar anúncio se solicitado (antes da descrição, para não ficar ativo se ela falhar)
        if (dadosFormulario.pausar === 'true') {
            try {
                await axios.put(`https://api.mercadolibre.com/items/${data.id}`, { status: "paused" }, auth);
            } catch (error) {
                console.error("❌ Erro ao pausar:", error.response?.data || error.message);
                avisos.push("NÃO foi possível pausar, o anúncio pode estar ativo.");
            }
        }

        // PASSO 4: Adicionar descrição (o Mercado Livre só aceita texto puro)
        const descricao = (dadosFormulario.descricao || '')
            .replace(/\r\n/g, '\n')
            .replace(/(?![©®™])\p{Extended_Pictographic}|[\u200D\uFE0F]/gu, '')
            .replace(/\*\*/g, '')
            .trim();

        if (descricao) {
            try {
                await axios.post(`https://api.mercadolibre.com/items/${data.id}/description`, { plain_text: descricao }, auth);
            } catch (error) {
                console.error("❌ Erro na descrição:", error.response?.data || error.message);
                avisos.push("A descrição não foi salva, adicione pelo Mercado Livre.");
            }
        }

        console.log("✅ Anúncio publicado com sucesso!");
        res.json({ 
            success: true, 
            avisos,
            link: `https://produto.mercadolivre.com.br/${data.id.replace('MLB', 'MLB-')}` 
        });

    } catch (error) {
        console.error("❌ Erro ao publicar:", error.response?.data || error.message);
        res.status(500).json({ success: false, error: error.response?.data || error.message });
    }
});

// ============================================
// INICIALIZAÇÃO DOS SERVIDORES
// ============================================

// Só em 127.0.0.1: o acesso de fora passa pelo Cloudflare Tunnel (que cuida do HTTPS)
app.listen(5000, '127.0.0.1', () => {
    console.log('✅ Servidor rodando em http://127.0.0.1:5000 (https://anunciosml.fenixsteve.com/)');
});

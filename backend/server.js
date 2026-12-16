const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { Op } = require('sequelize');
const { sequelize, User, Flower, Bouquet, Purchase, Draft, RevokedToken } = require('./models');
const seed = require('./seed/seed');

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'tp3-bouquets-jwt-secret-change-this-in-production';
const JWT_EXPIRES_IN = '1h';
const AUTH_COOKIE = 'fleurco_token';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const COOKIE_OPTIONS = { httpOnly: true, secure: IS_PRODUCTION, sameSite: IS_PRODUCTION ? 'none' : 'lax', maxAge: 60 * 60 * 1000, path: '/' };
const CLEAR_COOKIE_OPTIONS = { httpOnly: true, secure: IS_PRODUCTION, sameSite: IS_PRODUCTION ? 'none' : 'lax', path: '/' };
const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname).toLowerCase()}`),
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  if (/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) cb(null, true);
  else cb(new Error('Format accepté : JPG, PNG, WEBP ou GIF.'));
} });

const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((origin) => origin.trim());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use('/uploads', express.static(uploadDir));

const safeUser = (user) => ({ id: user.id, login: user.login, fullName: user.fullName, role: user.role });
function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  const entry = raw.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}
function getRequestToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7);
  return getCookie(req, AUTH_COOKIE);
}
function setAuthCookie(res, token) { res.cookie(AUTH_COOKIE, token, COOKIE_OPTIONS); }
function clearAuthCookie(res) { res.clearCookie(AUTH_COOKIE, CLEAR_COOKIE_OPTIONS); }
const signToken = (user) => jwt.sign({ id: user.id, login: user.login, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
async function optionalAuth(req, _res, next) {
  const token = getRequestToken(req);
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      const revoked = await RevokedToken.findByPk(token);
      if (!revoked) { req.auth = payload; req.jwtToken = token; }
    } catch { req.auth = null; }
  }
  next();
}
async function requireAuth(req, res, next) {
  const token = getRequestToken(req);
  if (!token) return res.status(401).json({ message: 'Authentification requise. Connectez-vous.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (await RevokedToken.findByPk(token)) return res.status(401).json({ message: 'Ce token a été révoqué. Reconnectez-vous.' });
    req.auth = payload; req.jwtToken = token; next();
  } catch { return res.status(401).json({ message: 'Session expirée ou token invalide. Reconnectez-vous.' }); }
}
function requireRole(requiredRole) {
  return async (req, res, next) => {
    try {
      const user = await User.findByPk(req.auth.id);
      if (!user) return res.status(401).json({ message: 'Utilisateur non authentifié.' });
      if (user.role !== requiredRole) return res.status(403).json({ message: `Accès interdit : rôle « ${requiredRole} » requis.` });
      req.currentUser = user;
      next();
    } catch (error) { next(error); }
  };
}
const flowerInclude = { model: Flower, as: 'flowers', through: { attributes: ['quantity'] } };
async function bouquetPayload(bouquet, userId, authenticated) {
  const json = bouquet.toJSON();
  const payload = { ...json, flowers: (json.flowers || []).map((f) => ({ id: f.id, name: f.name, description: f.description, ...(authenticated ? { unitPrice: f.unitPrice } : {}), quantity: f.BouquetFlower?.quantity || 1 })) };
  if (authenticated) {
    payload.price = json.price;
    payload.likes = await bouquet.countLikedBy();
    payload.liked = userId ? Boolean(await bouquet.hasLikedBy(userId)) : false;
  } else {
    delete payload.price; delete payload.likes; delete payload.liked;
  }
  return payload;
}

app.get('/', (_req, res) => res.send('Fleur&co. API — Sequelize, SQLite et JWT opérationnels.'));
app.get('/api/auth/me', optionalAuth, async (req, res) => {
  if (!req.auth?.id) return res.json({ user: null });
  const user = await User.findByPk(req.auth.id);
  res.json({ user: user ? safeUser(user) : null });
});
app.get('/api/user/me', optionalAuth, async (req, res) => {
  if (!req.auth?.id) return res.json({ user: null });
  const user = await User.findByPk(req.auth.id);
  res.json({ user: user ? safeUser(user) : null });
});
async function loginHandler(req, res) {
  try {
    const { login, password } = req.body;
    const user = await User.findOne({ where: { login: String(login || '').trim() } });
    if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) return res.status(401).json({ authenticated: false, message: 'Login ou mot de passe incorrect.' });
    const token = signToken(user);
    setAuthCookie(res, token);
    res.json({ authenticated: true, user: safeUser(user), role: user.role });
  } catch (error) { res.status(500).json({ message: error.message }); }
}
app.post('/api/user', loginHandler);
app.post('/api/auth/login', loginHandler);
app.post('/api/auth/register', async (req, res) => {
  try {
    const { login, password, fullName } = req.body;
    if (!login?.trim() || !password || password.length < 6 || !fullName?.trim()) return res.status(400).json({ message: 'Nom complet, login et mot de passe (6 caractères minimum) obligatoires.' });
    if (await User.findOne({ where: { login: login.trim() } })) return res.status(409).json({ message: 'Ce login est déjà utilisé.' });
    const user = await User.create({ login: login.trim(), fullName: fullName.trim(), passwordHash: await bcrypt.hash(password, 10), role: 'client' });
    const token = signToken(user);
    setAuthCookie(res, token);
    res.status(201).json({ authenticated: true, user: safeUser(user), role: user.role });
  } catch (error) { res.status(500).json({ message: error.message }); }
});
app.post('/api/auth/logout', requireAuth, async (req, res) => {
  const decoded = jwt.decode(req.jwtToken);
  await RevokedToken.findOrCreate({ where: { token: req.jwtToken }, defaults: { token: req.jwtToken, expiresAt: new Date(decoded.exp * 1000) } });
  clearAuthCookie(res);
  res.json({ message: 'Déconnexion réussie.' });
});

app.get('/api/flowers', optionalAuth, async (req, res) => {
  const rows = await Flower.findAll({ order: [['name', 'ASC']] });
  res.json(rows.map((f) => ({ id: f.id, name: f.name, description: f.description, ...(req.auth ? { unitPrice: f.unitPrice } : {}) })));
});
app.get('/fleurs', optionalAuth, async (req, res) => {
  const rows = await Flower.findAll({ order: [['name', 'ASC']] });
  res.json(rows.map((f) => ({ id: f.id, name: f.name, description: f.description, ...(req.auth ? { unitPrice: f.unitPrice } : {}) })));
});

// Contrôleur Bouquet : liste, détail, création, modification, suppression et likes.
app.get('/api/bouquets', optionalAuth, async (req, res) => {
  const rows = await Bouquet.findAll({ where: { status: 'published' }, include: [flowerInclude], order: [['createdAt', 'DESC']] });
  res.json(await Promise.all(rows.map((b) => bouquetPayload(b, req.auth?.id, Boolean(req.auth)))));
});
app.get('/api/bouquets/:id/likes', requireAuth, requireRole('client'), async (req, res) => {
  const bouquet = await Bouquet.findByPk(req.params.id);
  if (!bouquet) return res.status(404).json({ message: 'Bouquet introuvable.' });
  const users = await bouquet.getLikedBy({ attributes: ['id', 'fullName'] });
  res.json({ count: users.length, users: users.map((u) => ({ id: u.id, fullName: u.fullName })) });
});
app.post('/api/bouquets', requireAuth, requireRole('employé'), upload.single('image'), async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { name, description, price, flowers } = req.body;
    if (!name?.trim() || !description?.trim() || !(Number(price) > 0)) throw new Error('Nom, description et prix valide sont obligatoires.');
    const parsed = JSON.parse(flowers || '[]');
    if (!parsed.length) throw new Error('Ajoutez au moins un type de fleur.');
    const bouquet = await Bouquet.create({ name: name.trim(), description: description.trim(), price: Number(price), image: req.file ? `/uploads/${req.file.filename}` : req.body.imageUrl || null, status: 'published' }, { transaction });
    for (const item of parsed) {
      const flower = await Flower.findByPk(Number(item.flowerId), { transaction });
      if (!flower || !(Number(item.quantity) > 0)) throw new Error('Type de fleur ou quantité invalide.');
      await bouquet.addFlower(flower, { through: { quantity: Number(item.quantity) }, transaction });
    }
    await transaction.commit();
    const created = await Bouquet.findByPk(bouquet.id, { include: [flowerInclude] });
    res.status(201).json(await bouquetPayload(created, req.auth.id, true));
  } catch (error) { if (!transaction.finished) await transaction.rollback(); res.status(400).json({ message: error.message }); }
});
app.put('/api/bouquets/:id', requireAuth, requireRole('employé'), upload.single('image'), async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const bouquet = await Bouquet.findByPk(req.params.id, { transaction });
    if (!bouquet) throw new Error('Bouquet introuvable.');
    const { name, description, price, flowers } = req.body;
    await bouquet.update({ name: name ?? bouquet.name, description: description ?? bouquet.description, price: price ? Number(price) : bouquet.price, image: req.file ? `/uploads/${req.file.filename}` : (req.body.imageUrl || bouquet.image) }, { transaction });
    if (flowers) {
      await bouquet.setFlowers([], { transaction });
      for (const item of JSON.parse(flowers)) {
        const flower = await Flower.findByPk(Number(item.flowerId), { transaction });
        if (!flower || !(Number(item.quantity) > 0)) throw new Error('Composition florale invalide.');
        await bouquet.addFlower(flower, { through: { quantity: Number(item.quantity) }, transaction });
      }
    }
    await transaction.commit();
    const updated = await Bouquet.findByPk(bouquet.id, { include: [flowerInclude] });
    res.json(await bouquetPayload(updated, req.auth.id, true));
  } catch (error) { if (!transaction.finished) await transaction.rollback(); res.status(400).json({ message: error.message }); }
});
app.delete('/api/bouquets/:id', requireAuth, requireRole('employé'), async (req, res) => {
  const bouquet = await Bouquet.findByPk(req.params.id);
  if (!bouquet) return res.status(404).json({ message: 'Bouquet introuvable.' });
  await bouquet.destroy(); res.json({ deleted: true });
});
app.post('/api/bouquets/:id/like', requireAuth, requireRole('client'), async (req, res) => {
  const bouquet = await Bouquet.findByPk(req.params.id);
  if (!bouquet) return res.status(404).json({ message: 'Bouquet introuvable.' });
  const already = await bouquet.hasLikedBy(req.auth.id);
  if (already) await bouquet.removeLikedBy(req.auth.id); else await bouquet.addLikedBy(req.auth.id);
  res.json({ liked: !already, likes: await bouquet.countLikedBy() });
});
app.get('/like', requireAuth, requireRole('client'), async (req, res) => {
  const bouquet = await Bouquet.findByPk(Number(req.query.id));
  if (!bouquet) return res.status(404).send('Bouquet introuvable.');
  const already = await bouquet.hasLikedBy(req.auth.id);
  if (already) await bouquet.removeLikedBy(req.auth.id); else await bouquet.addLikedBy(req.auth.id);
  res.send(`Like ${already ? 'retiré' : 'enregistré'} pour le bouquet ${bouquet.id}`);
});

app.get('/api/drafts', requireAuth, async (req, res) => res.json(await Draft.findAll({ where: { UserId: req.auth.id }, order: [['updatedAt', 'DESC']] })));
app.post('/api/drafts', requireAuth, upload.single('image'), async (req, res) => {
  try {
    const { id, title, data } = req.body;
    const values = { title: title || 'Mon bouquet en préparation', data: typeof data === 'string' ? data : JSON.stringify(data || {}), UserId: req.auth.id };
    if (req.file) values.image = `/uploads/${req.file.filename}`;
    let draft;
    if (id) { draft = await Draft.findOne({ where: { id, UserId: req.auth.id } }); if (!draft) return res.status(404).json({ message: 'Brouillon introuvable.' }); await draft.update(values); }
    else draft = await Draft.create(values);
    res.status(201).json(draft);
  } catch (error) { res.status(400).json({ message: error.message }); }
});
app.delete('/api/drafts/:id', requireAuth, async (req, res) => res.json({ deleted: (await Draft.destroy({ where: { id: req.params.id, UserId: req.auth.id } })) > 0 }));

app.post('/api/purchases', requireAuth, async (req, res) => {
  const purchasingUser = await User.findByPk(req.auth.id);
  if (!purchasingUser || purchasingUser.role !== 'client') return res.status(403).json({ message: 'Seuls les clients peuvent passer une commande.' });
  const rawItems = Array.isArray(req.body.items) ? req.body.items : (req.body.bouquetIds || []).map((id) => ({ id, quantity: 1 }));
  const items = rawItems.map((item) => ({ id: Number(item.id), quantity: Math.floor(Number(item.quantity || 1)) }));
  if (!items.length || items.some((item) => !Number.isInteger(item.id) || item.id <= 0 || !Number.isInteger(item.quantity) || item.quantity <= 0)) return res.status(400).json({ message: 'Le panier est vide ou contient une quantité invalide.' });
  const quantities = new Map();
  for (const item of items) quantities.set(item.id, (quantities.get(item.id) || 0) + item.quantity);
  const ids = [...quantities.keys()];
  const bouquets = await Bouquet.findAll({ where: { id: { [Op.in]: ids }, status: 'published' } });
  if (bouquets.length !== ids.length) return res.status(400).json({ message: 'Un bouquet sélectionné est indisponible.' });
  const total = bouquets.reduce((sum, bouquet) => sum + bouquet.price * quantities.get(bouquet.id), 0);
  const purchase = await Purchase.create({ UserId: req.auth.id, total, transactionDate: new Date() });
  for (const bouquet of bouquets) await purchase.addBouquet(bouquet, { through: { quantity: quantities.get(bouquet.id), unitPrice: bouquet.price } });
  res.status(201).json({ id: purchase.id, total, transactionDate: purchase.transactionDate, bouquetCount: bouquets.length, itemCount: [...quantities.values()].reduce((sum, quantity) => sum + quantity, 0) });
});
async function getPurchaseHistory(req, res) {
  const rows = await Purchase.findAll({
    where: { UserId: req.auth.id },
    include: [{ model: Bouquet, as: 'bouquets', through: { attributes: ['quantity', 'unitPrice'] } }],
    order: [['transactionDate', 'DESC']],
  });
  const history = rows.map((purchase) => {
    const bouquets = purchase.bouquets.map((bouquet) => {
      const quantity = Number(bouquet.PurchaseItem?.quantity || 1);
      const unitPrice = Number(bouquet.PurchaseItem?.unitPrice || bouquet.price || 0);
      return { id: bouquet.id, name: bouquet.name, image: bouquet.image, quantity, unitPrice, subtotal: quantity * unitPrice };
    });
    // Le total est recalculé côté serveur à partir des lignes de l'achat.
    const total = bouquets.reduce((sum, item) => sum + item.subtotal, 0);
    return { id: purchase.id, transactionDate: purchase.transactionDate, bouquets, total };
  });
  res.json(history);
}
app.get('/api/user/purchases', requireAuth, getPurchaseHistory);
app.get('/api/purchases', requireAuth, getPurchaseHistory);

app.use((err, _req, res, _next) => { console.error(err); res.status(400).json({ message: err.message || 'Erreur serveur.' }); });
(async () => { try { await sequelize.sync(); await User.update({ role: 'client' }, { where: { role: 'customer' } }); await User.update({ role: 'employé' }, { where: { role: ['admin', 'staff'] } }); await seed(); app.listen(PORT, () => console.log(`Backend Fleur&co. disponible sur http://localhost:${PORT}`)); } catch (error) { console.error('Erreur de démarrage :', error); process.exit(1); } })();

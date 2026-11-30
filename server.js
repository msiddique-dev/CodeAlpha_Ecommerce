const crypto = require('node:crypto');
const path = require('node:path');
const { promisify } = require('node:util');
const express = require('express');
const session = require('express-session');
const db = require('./database');

const app = express();
const publicDir = path.join(__dirname, 'public');
const scrypt = promisify(crypto.scrypt);
const sessionCookie = 'deskline.sid';
const maxQuantity = 99;

app.use(express.static(publicDir));
app.use('/vendor/bootstrap', express.static(path.join(__dirname, 'node_modules/bootstrap/dist/css')));
app.use(express.json({ limit: '10kb' }));
app.use(session({
  name: sessionCookie,
  secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax' }
}));

const getProduct = db.prepare('SELECT * FROM products WHERE id = ?');
const getUser = db.prepare('SELECT * FROM users WHERE email = ?');
const getOrder = db.prepare('SELECT id FROM orders WHERE checkout_key = ? AND user_id = ?');
const insertOrder = db.prepare(`
  INSERT INTO orders (user_id, checkout_key, shipping_name, shipping_address, total_cents)
  VALUES (?, ?, ?, ?, ?)
`);
const insertItem = db.prepare(`
  INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents) VALUES (?, ?, ?, ?)
`);

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validId(id) {
  return Number.isSafeInteger(id) && id > 0;
}

function cartSummary(cart = {}) {
  const items = Object.entries(cart).flatMap(([id, quantity]) => {
    const product = getProduct.get(Number(id));
    return product ? [{ ...product, quantity, subtotal_cents: product.price_cents * quantity }] : [];
  });
  return {
    items,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
    total_cents: items.reduce((sum, item) => sum + item.subtotal_cents, 0)
  };
}

async function signIn(req, user) {
  const { cart, checkoutKey } = req.session;
  await new Promise((resolve, reject) => {
    req.session.regenerate(error => error ? reject(error) : resolve());
  });
  req.session.cart = cart;
  req.session.checkoutKey = checkoutKey;
  req.session.user = { id: user.id, name: user.name };
}

app.get('/api/session', (req, res) => {
  res.json({ user: req.session.user || null, count: cartSummary(req.session.cart).count });
});

app.post('/api/register', async (req, res) => {
  const name = clean(req.body?.name);
  const email = clean(req.body?.email).toLowerCase();
  const password = req.body?.password;
  if (!name || name.length > 80 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: 'Enter a name, a valid email, and a password with 8 to 128 characters.' });
  }

  const salt = crypto.randomBytes(16).toString('hex');
  const hash = await scrypt(password, salt, 64);
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)
    ON CONFLICT(email) DO NOTHING
  `).run(name, email, `${salt}:${hash.toString('hex')}`);
  if (!result.changes) return res.status(409).json({ error: 'An account with that email already exists.' });

  await signIn(req, { id: Number(result.lastInsertRowid), name });
  res.status(201).json({ user: req.session.user });
});

app.post('/api/login', async (req, res) => {
  const email = clean(req.body?.email).toLowerCase();
  const password = req.body?.password;
  const user = email.length <= 254 ? getUser.get(email) : undefined;
  if (user && typeof password === 'string' && password.length >= 8 && password.length <= 128) {
    const [salt, hash] = user.password_hash.split(':');
    const key = await scrypt(password, salt, 64);
    if (crypto.timingSafeEqual(key, Buffer.from(hash, 'hex'))) {
      await signIn(req, user);
      return res.json({ user: req.session.user });
    }
  }
  res.status(401).json({ error: 'The email or password is incorrect.' });
});

app.post('/api/logout', (req, res, next) => {
  req.session.destroy(error => {
    if (error) return next(error);
    res.clearCookie(sessionCookie).sendStatus(204);
  });
});

app.get('/api/products', (req, res) => {
  res.json(db.prepare('SELECT * FROM products ORDER BY id').all());
});

app.get('/api/products/:id', (req, res) => {
  const id = Number(req.params.id);
  const product = validId(id) && getProduct.get(id);
  if (!product) return res.status(404).json({ error: 'Product not found.' });
  res.json(product);
});

app.get('/api/cart', (req, res) => res.json(cartSummary(req.session.cart)));

app.post('/api/cart', (req, res) => {
  const { productId, quantity, action } = req.body || {};
  if (!validId(productId) || !getProduct.get(productId)) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  if (!['add', 'update', 'remove'].includes(action)
      || (action !== 'remove' && (!Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity))) {
    return res.status(400).json({ error: 'Enter a quantity from 1 to 99.' });
  }

  const cart = req.session.cart || {};
  const newQuantity = action === 'add' ? (cart[productId] || 0) + quantity : quantity;
  if (newQuantity > maxQuantity) {
    return res.status(400).json({ error: 'You can add up to 99 of each product.' });
  }
  if (action === 'remove') delete cart[productId];
  else cart[productId] = newQuantity;
  req.session.cart = cart;
  req.session.checkoutKey = crypto.randomUUID();
  res.json(cartSummary(cart));
});

app.post('/api/checkout', (req, res) => {
  const { user, cart, checkoutKey } = req.session;
  if (!user) return res.status(401).json({ error: 'Log in to place your order.' });

  const name = clean(req.body?.name);
  const address = clean(req.body?.address);
  if (!name || name.length > 80 || address.length < 10 || address.length > 300) {
    return res.status(400).json({ error: 'Enter a name and a complete shipping address (10 to 300 characters).' });
  }

  const summary = cartSummary(cart);
  if (!summary.count || !checkoutKey) return res.status(400).json({ error: 'Your cart is empty.' });

  db.exec('BEGIN IMMEDIATE');
  let orderId;
  try {
    const existing = getOrder.get(checkoutKey, user.id);
    orderId = existing?.id;
    if (!orderId) {
      const order = insertOrder.run(user.id, checkoutKey, name, address, summary.total_cents);
      orderId = Number(order.lastInsertRowid);
      for (const item of summary.items) {
        insertItem.run(orderId, item.id, item.quantity, item.price_cents);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  delete req.session.cart;
  delete req.session.checkoutKey;
  res.status(201).json({ orderId, total_cents: summary.total_cents });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Request not found.' }));
app.get(/.*/, (req, res) => res.sendFile(path.join(publicDir, 'index.html')));

app.use((error, req, res, next) => {
  if (error.status === 400 || error.status === 413) {
    return res.status(error.status).json({ error: 'Invalid or oversized request.' });
  }
  console.error(error);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Deskline is running at http://localhost:${port}`));

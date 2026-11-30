const { mkdirSync } = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dataDir = path.join(__dirname, 'data');
if (!process.env.DB_PATH) mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || path.join(dataDir, 'store.sqlite'));

db.exec(`
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
    description TEXT NOT NULL,
    image TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id),
    checkout_key TEXT NOT NULL UNIQUE,
    shipping_name TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    total_cents INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS order_items (
    order_id INTEGER NOT NULL REFERENCES orders(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price_cents INTEGER NOT NULL,
    PRIMARY KEY (order_id, product_id)
  );
`);

const sampleProducts = [
  [1, 'Studio Headphones', 'Audio', 7900, 'Black over-ear headphones with cushioned ear cups for playlists, podcasts, and long sessions at your desk.', 'headphones.jpg'],
  [2, 'Compact Keyboard', 'Workspace', 5900, 'A compact, low-profile keyboard that leaves more room on your desk.', 'keyboard.jpg'],
  [3, 'Wireless Mouse', 'Workspace', 2900, 'A compact wireless mouse with a smooth scroll wheel and a comfortable shape for everyday work.', 'mouse.jpg'],
  [4, 'Everyday Camera', 'Photography', 24900, 'An interchangeable-lens camera for learning photography, finding a new angle, and capturing everyday moments.', 'camera.jpg']
];

const addProduct = db.prepare(`
  INSERT INTO products (id, name, category, price_cents, description, image)
  VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
`);
for (const product of sampleProducts) addProduct.run(...product);

module.exports = db;

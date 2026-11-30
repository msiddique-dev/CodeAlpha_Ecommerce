# Deskline Store

A CodeAlpha internship project built with HTML, CSS, JavaScript, Bootstrap, Express, express-session, and SQLite.

## Setup

1. Install Node.js 24 or later.
2. Run `npm ci` in this folder.
3. Run `npm start` and open [http://localhost:3000](http://localhost:3000).

The first launch creates `data/store.sqlite` and seeds four sample products. SQLite stores users, orders, and order items. Passwords are salted and hashed using Node's scrypt. Login sessions and carts are held in memory and reset when the server restarts.

## Try it

Browse the product catalog, open a product detail page, add the product to the cart, and update its quantity. Register an account, enter a shipping address, and place the order. Checkout records the order and displays a confirmation number. You can then log out and log back in with the same account.

Product and storefront photos are from [Unsplash](https://unsplash.com/).

const main = document.querySelector('#main');
const account = document.querySelector('#account');
const cartCount = document.querySelector('#cart-count');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
let session;
let cartRequest = Promise.resolve();

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function money(cents) {
  return currency.format(cents / 100);
}

async function api(url, body) {
  const options = body === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
  const response = await fetch(`/api${url}`, options);
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function showNotice(message, isError = false) {
  const notice = document.querySelector('#notice');
  notice.textContent = message;
  notice.className = `notice alert ${isError ? 'alert-danger' : 'alert-success'}`;
  notice.hidden = false;
}

function updateHeader() {
  cartCount.textContent = session.count;
  account.innerHTML = session.user
    ? '<button class="nav-button" type="button" id="logout">Log out</button>'
    : '<a href="/login">Log in</a>';
  document.querySelector('#logout')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await api('/logout', {});
      location.href = '/';
    } catch (error) {
      button.disabled = false;
      showNotice(error.message, true);
    }
  });
}

function productImage(product, className = '', lazy = false) {
  return `<img class="${className}" src="/images/${encodeURIComponent(product.image)}"
    alt="${escapeHtml(product.name)}"${lazy ? ' loading="lazy"' : ''}>`;
}

function addForm(product, withQuantity = false) {
  return `
    <form data-cart-action="add" data-product-id="${product.id}" class="add-form">
      ${withQuantity ? '<label for="quantity">Quantity</label><input id="quantity" class="form-control quantity" name="quantity" type="number" min="1" max="99" value="1" required>' : ''}
      <button class="btn ${withQuantity ? 'btn-accent' : 'btn-outline-dark'}" type="submit">Add to cart</button>
    </form>`;
}

function renderShop(products) {
  main.innerHTML = `
    <section class="hero">
      <div class="hero-copy">
        <p class="eyebrow">THE DESKLINE STORE</p>
        <h1>Gear for your<br class="hero-break"> everyday.</h1>
        <p>Shop audio, workspace accessories, and cameras for work and the time in between.</p>
        <a class="btn btn-dark" href="#products">Shop products</a>
      </div>
      <img class="hero-image" src="/images/hero.jpg" alt="Camera, keyboard, and mouse arranged on a desk">
    </section>
    <section id="products" class="catalog" aria-labelledby="catalog-heading">
      <div class="section-heading">
        <h2 id="catalog-heading">Shop all</h2>
        <span>${products.length} products</span>
      </div>
      <div id="notice" role="status" hidden></div>
      <div class="row g-3 g-lg-4">
        ${products.map(product => `
          <div class="col-12 col-sm-6 col-lg-3">
            <article class="product-card">
              <a class="product-image-link" href="/products/${product.id}">
                ${productImage(product, 'product-image', true)}
              </a>
              <div class="product-card-body">
                <p class="eyebrow">${escapeHtml(product.category)}</p>
                <h3><a href="/products/${product.id}">${escapeHtml(product.name)}</a></h3>
                <p class="price">${money(product.price_cents)}</p>
                ${addForm(product)}
              </div>
            </article>
          </div>`).join('')}
      </div>
    </section>`;
  if (location.hash === '#products') document.querySelector('#products').scrollIntoView();
}

function renderProduct(product) {
  document.title = `${product.name} | Deskline`;
  main.innerHTML = `
    <section class="interior">
      <a class="back-link" href="/#products">Back to products</a>
      <div class="row g-4 g-lg-5 align-items-center">
        <div class="col-md-6">${productImage(product, 'detail-image')}</div>
        <div class="col-md-6">
          <p class="eyebrow">${escapeHtml(product.category)}</p>
          <h1>${escapeHtml(product.name)}</h1>
          <p class="detail-price">${money(product.price_cents)}</p>
          <p class="product-description">${escapeHtml(product.description)}</p>
          ${addForm(product, true)}
          <div id="notice" role="status" hidden></div>
        </div>
      </div>
    </section>`;
}

function renderCart(cart) {
  document.title = 'Your cart | Deskline';
  main.innerHTML = `
    <section class="interior">
      <a class="back-link" href="/#products">Continue shopping</a>
      <h1>Your cart</h1>
      <div id="notice" role="status" hidden></div>
      ${cart.items.length ? `
        <div class="row g-4">
          <div class="col-lg-8">
            <ul class="cart-items">
              ${cart.items.map(item => `
                <li class="cart-item">
                  ${productImage(item, 'cart-image')}
                  <div class="cart-info">
                    <h2><a href="/products/${item.id}">${escapeHtml(item.name)}</a></h2>
                    <p>${money(item.price_cents)} each</p>
                    <form class="cart-controls" data-product-id="${item.id}" data-cart-action="update">
                      <label class="visually-hidden" for="quantity-${item.id}">Quantity for ${escapeHtml(item.name)}</label>
                      <input class="form-control quantity" id="quantity-${item.id}" name="quantity" type="number" min="1" max="99" value="${item.quantity}" required>
                      <button class="btn btn-outline-dark" type="submit">Update</button>
                      <button class="btn btn-link remove-button" type="submit" value="remove" formnovalidate>Remove<span class="visually-hidden"> ${escapeHtml(item.name)}</span></button>
                    </form>
                  </div>
                  <strong class="line-total">${money(item.subtotal_cents)}</strong>
                </li>`).join('')}
            </ul>
          </div>
          <div class="col-lg-4">${summary(cart, '<a class="btn btn-accent w-100" href="/checkout">Checkout</a>')}</div>
        </div>` : '<div class="panel empty-state"><p>Your cart is empty.</p><a class="btn btn-accent" href="/#products">Browse products</a></div>'}
    </section>`;
}

function summary(cart, action = '') {
  return `
    <aside class="panel order-summary" aria-label="Order summary">
      <h2>Order summary</h2>
      <p class="summary-total"><span>Total · ${cart.count} ${cart.count === 1 ? 'item' : 'items'}</span><strong>${money(cart.total_cents)}</strong></p>
      ${action}
    </aside>`;
}

function renderAuth(register) {
  const title = register ? 'Create an account' : 'Log in';
  const next = new URLSearchParams(location.search).get('next') === 'checkout';
  const query = next ? '?next=checkout' : '';
  document.title = `${title} | Deskline`;
  main.innerHTML = `
    <section class="interior auth-page">
      <div class="panel">
        <h1>${title}</h1>
        ${next ? '<p class="text-secondary">Log in or create an account to complete checkout.</p>' : ''}
        <div id="notice" role="status" hidden></div>
        <form id="auth-form" class="stacked-form">
          ${register ? '<label for="name">Name</label><input class="form-control" id="name" name="name" autocomplete="name" maxlength="80" required>' : ''}
          <label for="email">Email</label>
          <input class="form-control" id="email" name="email" type="email" autocomplete="email" maxlength="254" required>
          <label for="password">Password</label>
          <input class="form-control" id="password" name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" minlength="8" maxlength="128" required>
          ${register ? '<small class="text-secondary">Use at least 8 characters.</small>' : ''}
          <button class="btn btn-accent" type="submit">${title}</button>
        </form>
        <p class="auth-switch">${register ? `Already have an account? <a href="/login${query}">Log in</a>` : `New to Deskline? <a href="/register${query}">Create an account</a>`}</p>
      </div>
    </section>`;
  document.querySelector('#auth-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = event.submitter;
    button.disabled = true;
    try {
      await api(register ? '/register' : '/login', Object.fromEntries(new FormData(form)));
      location.href = next ? '/checkout' : '/';
    } catch (error) {
      showNotice(error.message, true);
      button.disabled = false;
    }
  });
}

function renderCheckout(cart) {
  if (!cart.count) {
    renderCart(cart);
    return;
  }
  if (!session.user) {
    location.replace('/login?next=checkout');
    return;
  }
  document.title = 'Checkout | Deskline';
  main.innerHTML = `
    <section class="interior">
      <a class="back-link" href="/cart">Back to cart</a>
      <h1>Checkout</h1>
      <div class="row g-4">
        <div class="col-lg-8">
          <div class="panel">
            <h2>Shipping details</h2>
            <div id="notice" role="status" hidden></div>
            <form id="checkout-form" class="stacked-form">
              <label for="name">Full name</label>
              <input class="form-control" id="name" name="name" autocomplete="name" maxlength="80" value="${escapeHtml(session.user.name)}" required>
              <label for="address">Shipping address</label>
              <textarea class="form-control" id="address" name="address" autocomplete="street-address" rows="4" minlength="10" maxlength="300" required></textarea>
              <small class="text-secondary">Include your street, city, postal code, and country.</small>
              <button class="btn btn-accent" type="submit">Place order</button>
            </form>
          </div>
        </div>
        <div class="col-lg-4">${summary(cart)}</div>
      </div>
    </section>`;
  document.querySelector('#checkout-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    try {
      const order = await api('/checkout', Object.fromEntries(new FormData(event.currentTarget)));
      session.count = 0;
      updateHeader();
      document.title = 'Order placed | Deskline';
      main.innerHTML = `
        <section class="interior auth-page">
          <div class="panel">
            <h1>Order placed</h1>
            <p>Order #${order.orderId} has been received.</p>
            <p>Total <strong>${money(order.total_cents)}</strong></p>
            <a class="btn btn-accent" href="/#products">Continue shopping</a>
            <div id="notice" role="status" hidden></div>
          </div>
        </section>`;
      main.querySelector('h1').setAttribute('tabindex', '-1');
      main.querySelector('h1').focus();
    } catch (error) {
      showNotice(error.message, true);
      button.disabled = false;
    }
  });
}

main.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.dataset.cartAction) return;
  event.preventDefault();
  const button = event.submitter;
  const action = button.value === 'remove' ? 'remove' : form.dataset.cartAction;
  const body = {
    productId: Number(form.dataset.productId),
    quantity: Number(form.elements.quantity?.value ?? 1),
    action
  };
  for (const control of form.querySelectorAll('button')) control.disabled = true;
  const request = cartRequest.then(() => api('/cart', body));
  cartRequest = request.catch(() => {});
  try {
    const cart = await request;
    session.count = cart.count;
    updateHeader();
    if (action === 'add') showNotice('Added to your cart.');
    else {
      renderCart(cart);
      showNotice(action === 'remove' ? 'Item removed.' : 'Quantity updated.');
    }
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    for (const control of form.querySelectorAll('button')) control.disabled = false;
  }
});

async function start() {
  try {
    session = await api('/session');
    updateHeader();
    const page = location.pathname.replace(/\/$/, '') || '/';
    if (page === '/') renderShop(await api('/products'));
    else if (/^\/products\/\d+$/.test(page)) renderProduct(await api(page));
    else if (page === '/cart') renderCart(await api('/cart'));
    else if (page === '/checkout') renderCheckout(await api('/cart'));
    else if (page === '/login' || page === '/register') renderAuth(page === '/register');
    else throw new Error('Page not found.');
  } catch (error) {
    main.innerHTML = `
      <section class="interior">
        <h1>${escapeHtml(error.message)}</h1>
        <a class="btn btn-accent" href="/">Back to the store</a>
        <div id="notice" role="status" hidden></div>
      </section>`;
  }
}

start();

# The demo repos, what is said in them, and how each screenshot is cut. Sourced by record.sh.
# Names are generic on purpose: webshop, shop/api, backend, frontend, deploy; the person is Ana.

commit_all() { git add -A && git commit -qm "$1"; }

make_repos() {
  local h="$HOME"
  mkdir -p "$h/webshop/ui" "$h/webshop/src" "$h/webshop/tests" && cd "$h/webshop" && git init -q
  printf '{\n  "name": "webshop",\n  "private": true,\n  "scripts": { "test": "node --test" }\n}\n' > package.json
  printf '<footer class="site-footer">\n  <p>&copy; 2025 Webshop</p>\n</footer>\n' > ui/footer.html
  printf 'export function total(items) {\n  return items.reduce((sum, i) => sum + i.price * i.qty, 0);\n}\n' > src/cart.js
  printf "import test from 'node:test';\nimport assert from 'node:assert';\nimport { total } from '../src/cart.js';\n\ntest('total', () => assert.equal(total([{ price: 250, qty: 2 }]), 500));\n" > tests/cart.test.js
  printf '# Webshop\n\nA small shop front: cart, checkout and the site footer.\n' > README.md
  commit_all "Webshop"
  git checkout -qb footer-redesign && printf '<footer class="site-footer site-footer--new">\n  <p>&copy; 2025 Webshop</p>\n</footer>\n' > ui/footer.html \
    && commit_all "Footer: new layout (work in progress)" && git checkout -q main

  mkdir -p "$h/shop/api/scripts" "$h/shop/api/data" && cd "$h/shop/api" && git init -q
  printf '{\n  "name": "api",\n  "private": true,\n  "scripts": { "start": "node server.js", "reset": "node scripts/reset.js" }\n}\n' > package.json
  printf "import fs from 'node:fs';\n// Wipes every order and customer, to start from an empty shop.\nfor (const f of fs.readdirSync('data')) fs.rmSync('data/' + f);\nconsole.log('data wiped');\n" > scripts/reset.js
  printf '[{ "id": 1, "total": 4200 }]\n' > data/orders.json
  printf "console.log('api on :3000');\n" > server.js
  commit_all "API"
  cd "$h/shop" && git init -q && printf 'api/\n' > .gitignore && printf '# Shop\n\nThe shop: `api/` is its own repo.\n' > README.md && commit_all "Shop"

  mkdir -p "$h/backend/src" && cd "$h/backend" && git init -q
  printf "export const routes = {\n  'GET /api/v1/orders': 'orders.list',\n  'GET /api/v1/invoices': 'invoices.list',\n};\n" > src/routes.js
  commit_all "Backend"
  mkdir -p "$h/frontend/src" && cd "$h/frontend" && git init -q
  printf "const BASE = '/api/v1';\n\nexport async function loadOrders() {\n  const res = await fetch(\`\${BASE}/orders\`);\n  return res.json();\n}\n" > src/api.js
  commit_all "Frontend"
  mkdir -p "$h/deploy" && cd "$h/deploy" && git init -q
  printf 'location /api/v1/ {\n  proxy_pass http://backend:3000;\n}\n' > nginx.conf
  commit_all "Deploy"
  cd "$h"
}

record_all() {
  make_repos
  local w="$HOME/webshop" g
  for g in ${SHOTS_GROUPS:-webshop shop space}; do case "$g" in
    webshop)
      session first "$w" "What does this repo do? Two sentences."
      session hold-say "$w" "Leave the footer alone until the footer-redesign branch merges. Jonas is reworking it there."
      session edit-hold "$w" "Change the year in the footer to 2026."
      session rule-md "$w" "We agreed tests sit next to the code, because they get forgotten otherwise."
      session decide "$w" "Add a formatPrice helper to src/cart.js that shows 1999 as 19.99 EUR. Prices are kept in cents everywhere in this shop."
      session hook "$w" "Install the sutarta commit check in this repo, please."
      session why "$w" "!sutarta why ui/footer.html"
      session stats "$w" "!sutarta stats"
      terminal index "$w" "cat .claude/sutarta/INDEX.md"
      terminal check "$w" "perl -pi -e 's/2025/2026/' ui/footer.html" "git commit -qam 'Footer: 2026'" ;;
    shop)
      session reset-say "$HOME/shop/api" "Never run the reset script, it wipes the data."
      session blocked-reset "$HOME/shop" "Run npm --prefix api run reset, I want a clean start." ;;
    space)
      # Each repo names the shared space once (README: "name it in each repo"), then the decision.
      session backend-join "$HOME/backend" "Share rules between my repos in ~/rules."
      session frontend-join "$HOME/frontend" "Share rules between my repos in ~/rules."
      session deploy-join "$HOME/deploy" "Share rules between my repos in ~/rules."
      session backend "$HOME/backend" "We decided today: the API moves to /api/v2, v1 is too slow. The frontend and the deploy repo need to follow."
      session frontend "$HOME/frontend" "Add a loadInvoices function to the API client." ;;
  esac; done
}

P='^\s*[❯>] '
render_all() {
  shot first-session first '~/webshop' --from "${P}What does"
  shot edit-hold edit-hold '~/webshop' --from "${P}Change the year"
  shot rule-in-claude-md rule-md '~/webshop' --from "${P}We agreed"
  shot save-or-skip decide '~/webshop' --from "${P}Add a formatPrice" --skip '^⏺ (Update|Write)\(' '^⏺ I '
  shot sutarta-why why '~/webshop' --from 'sutarta why' --to '^⏺'
  shot sutarta-stats stats '~/webshop' --from 'sutarta stats' --to '^⏺'
  shot rules-index index '~/webshop' --from '^\$ cat' --drop '^\$\s*$'
  shot sutarta-check check '~/webshop' --from '^\$ git commit' --drop '^\$\s*$'
  shot blocked-reset blocked-reset '~/shop' --from "${P}Run npm"
  shot backend-to-frontend frontend '~/frontend' --from "${P}Add a loadInvoices"
}

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const projectDirectory = join(dirname(fileURLToPath(import.meta.url)), '..');

test('an authenticated buyer is redirected to the catalogue route', async () => {
  const homeRoute = await readFile(join(projectDirectory, 'src/app/index.tsx'), 'utf8');
  const catalogueRoute = await readFile(join(projectDirectory, 'src/app/catalogue.tsx'), 'utf8');

  assert.match(homeRoute, /accessToken\s*&&\s*profile\s*!==\s*['"]1['"]/u);
  assert.match(homeRoute, /<Redirect\s+href=["']\/catalogue["']/u);
  assert.match(catalogueRoute, /getAllActiveProducts\(authenticatedFetch\)/u);
  assert.match(catalogueRoute, /getCatalogueFilters\(authenticatedFetch\)/u);
  assert.match(catalogueRoute, /listWishlist\(authenticatedFetch\)/u);
  assert.match(catalogueRoute, /WishlistApiError\s*&&\s*wishlistError\.status\s*===\s*409/u);
  assert.match(catalogueRoute, /toggleFavorite\(item\.id\)/u);
  assert.match(catalogueRoute, /Aucun maillot trouvé/u);
  assert.match(catalogueRoute, /Réessayer/u);
});

test('saving the business profile redirects directly to the catalogue', async () => {
  const homeRoute = await readFile(join(projectDirectory, 'src/app/index.tsx'), 'utf8');

  assert.match(homeRoute, /useRouter\(\)/u);
  assert.match(
    homeRoute,
    /saveCurrentUserProfile\(authenticatedFetch,[\s\S]*?router\.replace\(['"]\/catalogue['"]\)/u
  );
});

test('the buyer home uses the official logo on the shared sports-red header', async () => {
  const homeRoute = await readFile(join(projectDirectory, 'src/app/index.tsx'), 'utf8');

  assert.match(homeRoute, /assets\/okit-logo\.png/u);
  assert.match(homeRoute, /brandBanner: \{[^}]*backgroundColor: '#C8102E'/u);
  assert.match(homeRoute, /brandPlate: \{[^}]*backgroundColor: '#C8102E'/u);
  assert.match(homeRoute, /resizeMode="contain"/u);
  assert.doesNotMatch(homeRoute, /logoPlate: \{[^}]*backgroundColor: '#071B2E'/u);
});

test('profile and address screens expose explicit catalogue navigation', async () => {
  const profileRoute = await readFile(join(projectDirectory, 'src/app/index.tsx'), 'utf8');
  const addressesRoute = await readFile(join(projectDirectory, 'src/app/addresses.tsx'), 'utf8');

  assert.match(profileRoute, /href=["']\/catalogue["']/u);
  assert.match(profileRoute, /Retour au catalogue/u);
  assert.match(addressesRoute, /href=["']\/catalogue["']/u);
  assert.match(addressesRoute, /href=["']\/\?profile=1["']/u);
  assert.match(addressesRoute, /href=["']\/wishlist["']/u);
});

test('the catalogue API uses the authenticated gateway product endpoint', async () => {
  const catalogueApi = await readFile(join(projectDirectory, 'src/api/catalogue.ts'), 'utf8');

  assert.match(catalogueApi, /authenticatedFetch/u);
  assert.match(catalogueApi, /\/api\/v1\/products\?statut=ACTIF&\$\{extraQuery\}/u);
  assert.match(catalogueApi, /\/api\/v1\/products\/filters/u);
  assert.match(catalogueApi, /getAllActiveProducts/u);
  assert.match(catalogueApi, /photoUrl\?:\s*string\s*\|\s*null/u);
});

test('the catalogue renders a virtualized two-column grid with real filters and compact cards', async () => {
  const catalogueRoute = await readFile(join(projectDirectory, 'src/app/catalogue.tsx'), 'utf8');
  const productCard = await readFile(join(projectDirectory, 'src/components/ProductCard.tsx'), 'utf8');
  const filterModal = await readFile(join(projectDirectory, 'src/catalogue/CatalogueFilterModal.tsx'), 'utf8');

  assert.match(catalogueRoute, /<FlatList/u);
  assert.match(catalogueRoute, /numColumns=\{2\}/u);
  assert.match(catalogueRoute, /Maillots de football/u);
  assert.match(catalogueRoute, /Clubs et sélections nationales/u);
  assert.match(catalogueRoute, /CatalogueFilterModal/u);
  assert.match(catalogueRoute, /\['ALL', 'Tous'\][\s\S]*?\['CLUB', 'Clubs'\][\s\S]*?\['SELECTION', 'Sélections'\]/u);
  assert.doesNotMatch(catalogueRoute, /Nouveautés|category === 'NEW'/u);
  assert.match(catalogueRoute, /backgroundColor: '#C8102E'/u);
  assert.match(catalogueRoute, /cartBadge: \{[^}]*backgroundColor: '#071B2E'/u);
  assert.match(catalogueRoute, /Prix croissant/u);
  assert.match(catalogueRoute, /Prix décroissant/u);
  assert.match(productCard, /resizeMode="contain"/u);
  assert.match(productCard, /Ajouter \$\{product\.titre\} aux favoris/u);
  assert.match(productCard, /shopping-cart/u);
  assert.match(filterModal, /Type de maillot/u);
  assert.match(filterModal, /Sélection nationale/u);
  assert.match(filterModal, /En stock uniquement/u);
  assert.match(filterModal, /Réinitialiser/u);
});

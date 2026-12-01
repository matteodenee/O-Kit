import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const projectDirectory = join(dirname(fileURLToPath(import.meta.url)), '..');

test('the recommendation API calls the authenticated gateway without any user identifier', async () => {
  const recommendationsApi = await readFile(
      join(projectDirectory, 'src/api/recommendations.ts'),
      'utf8'
  );

  assert.match(recommendationsApi, /authenticatedFetch/u);
  assert.match(
      recommendationsApi,
      /\/api\/v1\/recommendations\?productId=\$\{encodeURIComponent\(productId\)\}&limit=\$\{limit\}/u
  );
  assert.match(recommendationsApi, /limit\s*=\s*6/u);
  assert.match(recommendationsApi, /if\s*\(!response\.ok\)/u);
  assert.doesNotMatch(recommendationsApi, /userId/u);
});

test('the recommendation section silently hides itself on error, empty list or missing product', async () => {
  const section = await readFile(
      join(projectDirectory, 'src/catalogue/RecommandationsSection.tsx'),
      'utf8'
  );

  assert.match(section, /const LIMITE = 6;/u);
  assert.match(section, /getRecommendations\(authenticatedFetch, productId, LIMITE\)/u);
  assert.match(section, /getProductById\(authenticatedFetch, id\)/u);
  assert.match(section, /Promise\.allSettled/u);
  assert.match(section, /resultat\.status !== 'fulfilled'/u);
  assert.match(section, /!produit \|\| produit\.id === productId/u);
  assert.match(section, /new Map<number, ProductDetail>\(\)/u);
  assert.match(section, /loadedForProductId !== productId \|\| produits\.length === 0/u);
  assert.match(section, /catch \{/u);
  assert.match(section, /setProduits\(\[\]\)/u);
  assert.match(section, /Vous aimerez aussi/u);
  assert.match(section, /produit\.photoUrl/u);
  assert.match(section, /href=\{`\/produit\/\$\{produit\.id\}`\}/u);
  assert.doesNotMatch(section, /setError|noticeError|ui\.noticeError/u);
  assert.doesNotMatch(section, /userId/u);
});

test('the product page renders the recommendations at the end of the scrollable content', async () => {
  const productRoute = await readFile(
      join(projectDirectory, 'src/app/produit/[id].tsx'),
      'utf8'
  );

  assert.match(
      productRoute,
      /import \{ RecommandationsSection \} from '\.\.\/\.\.\/catalogue\/RecommandationsSection';/u
  );
  assert.match(productRoute, /<RecommandationsSection productId=\{produit\.id\} \/>/u);
  assert.match(
      productRoute,
      // Depuis la refonte, « Ajouter au panier » est dans une barre fixe sous le ScrollView.
      /<RecommandationsSection productId=\{produit\.id\} \/>[\s\S]*<\/ScrollView>[\s\S]*Ajouter au panier/u
  );
});

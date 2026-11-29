import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';

import {
  type CatalogueReferences,
  type CatalogueRequest,
  type ProductDetail,
  type ProductStatus,
  type ProductSummary,
  type Taille,
  createProduct,
  getCatalogueReferences,
  getProduct,
  listAllProducts,
  updateProduct,
} from '../api/catalogue';

type CatalogueManagerProps = {
  request: CatalogueRequest;
};

type PriceSort = 'default' | 'prix_asc' | 'prix_desc';

const ALL_SIZES: Taille[] = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

type ProductForm = {
  couleursPrincipales: string;
  description: string;
  estFlocable: boolean;
  impactEnvi: string;
  photoUrl: string;
  poids: string;
  prixDeBase: string;
  statut: ProductStatus;
  titre: string;
};

type CreateProductForm = ProductForm & {
  idEquipe: string;
  idMarque: string;
  idSaison: string;
  idTauxTVA: string;
  tailles: Taille[];
};

function createEmptyProductForm(references: CatalogueReferences | null): CreateProductForm {
  const vatRates = references?.tauxTva ?? [];
  const defaultVatId = vatRates.length === 1
    ? String(vatRates[0].idTauxTva)
    : '';
  return {
    couleursPrincipales: '',
    description: '',
    estFlocable: true,
    idEquipe: '',
    idMarque: '',
    idSaison: '',
    idTauxTVA: defaultVatId,
    impactEnvi: '',
    photoUrl: '',
    poids: '',
    prixDeBase: '',
    statut: 'ACTIF',
    tailles: [...ALL_SIZES],
    titre: '',
  };
}

function validateCommonFields(form: ProductForm): { price: number; weight: number | undefined } | string {
  if (!form.titre.trim()) {
    return 'Le titre est obligatoire.';
  }
  const price = Number(form.prixDeBase);
  if (!Number.isFinite(price) || price <= 0) {
    return 'Le prix HT doit être strictement supérieur à zéro.';
  }
  const weight = form.poids === '' ? undefined : Number(form.poids);
  if (weight !== undefined && (!Number.isFinite(weight) || weight <= 0)) {
    return 'Le poids doit être strictement supérieur à zéro.';
  }
  return { price, weight };
}

function formFromProduct(product: ProductDetail): ProductForm {
  return {
    couleursPrincipales: product.couleursPrincipales ?? '',
    description: product.description ?? '',
    estFlocable: product.estFlocable ?? false,
    impactEnvi: product.impactEnvi ?? '',
    photoUrl: product.photoUrl ?? '',
    poids: product.poids?.toString() ?? '',
    prixDeBase: product.prixDeBaseHT.toString(),
    statut: product.statut,
    titre: product.titre,
  };
}

function formatPrice(value: number) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
  }).format(value);
}

function uniqueSorted(values: (string | null | undefined)[]): string[] {
  return Array.from(
    new Set(
      values
        .map((value) => value?.trim())
        .filter((value): value is string => Boolean(value))
    )
  ).sort((a, b) => a.localeCompare(b, 'fr'));
}

export default function CatalogueManager({ request }: CatalogueManagerProps) {
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [references, setReferences] = useState<CatalogueReferences | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductDetail | null>(null);
  const [form, setForm] = useState<ProductForm | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [createForm, setCreateForm] = useState<CreateProductForm>(() => createEmptyProductForm(null));
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TOUS' | ProductStatus>('TOUS');
  const [stockFilter, setStockFilter] = useState<'TOUS' | 'EN_STOCK' | 'RUPTURE'>('TOUS');
  const [brandFilter, setBrandFilter] = useState<string>('TOUTES');
  const [seasonFilter, setSeasonFilter] = useState<string>('TOUTES');
  const [teamFilter, setTeamFilter] = useState<string>('TOUS');
  const [priceSort, setPriceSort] = useState<PriceSort>('default');
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [previewFailed, setPreviewFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadReferences = useCallback(async () => {
    try {
      const loadedReferences = await getCatalogueReferences(request);
      const vatRates = loadedReferences.tauxTva ?? [];
      setReferences(loadedReferences);
      setCreateForm((current) => (
        current.idTauxTVA === '' && vatRates.length === 1
          ? { ...current, idTauxTVA: String(vatRates[0].idTauxTva) }
          : current
      ));
    } catch (loadError) {
      setError((current) => current ?? (loadError instanceof Error ? loadError.message : 'Chargement des référentiels impossible.'));
    }
  }, [request]);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setProducts(await listAllProducts(request));
      setFailedImages({});
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Chargement du catalogue impossible.');
    } finally {
      setLoading(false);
    }
  }, [request]);

  const refreshCatalogue = useCallback(async () => {
    await Promise.all([loadProducts(), loadReferences()]);
  }, [loadProducts, loadReferences]);

  useEffect(() => {
    let active = true;
    Promise.all([listAllProducts(request), getCatalogueReferences(request)])
      .then(([loadedProducts, loadedReferences]) => {
        if (active) {
          const vatRates = loadedReferences.tauxTva ?? [];
          setProducts(loadedProducts);
          setReferences(loadedReferences);
          if (vatRates.length === 1) {
            setCreateForm((current) => (
              current.idTauxTVA === ''
                ? { ...current, idTauxTVA: String(vatRates[0].idTauxTva) }
                : current
            ));
          }
          setFailedImages({});
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Chargement du catalogue impossible.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [request]);

  const brands = useMemo(() => uniqueSorted(products.map((product) => product.nomMarque)), [products]);
  const seasons = useMemo(() => uniqueSorted(products.map((product) => product.nomSaison)), [products]);
  const teams = useMemo(() => uniqueSorted(products.map((product) => product.nomEquipe)), [products]);

  const hasActiveFilters = search.trim() !== ''
    || statusFilter !== 'TOUS'
    || stockFilter !== 'TOUS'
    || brandFilter !== 'TOUTES'
    || seasonFilter !== 'TOUTES'
    || teamFilter !== 'TOUS'
    || priceSort !== 'default';

  const resetFilters = useCallback(() => {
    setSearch('');
    setStatusFilter('TOUS');
    setStockFilter('TOUS');
    setBrandFilter('TOUTES');
    setSeasonFilter('TOUTES');
    setTeamFilter('TOUS');
    setPriceSort('default');
  }, []);

  const visibleProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('fr');
    const filtered = products.filter((product) => {
      const searchable = [product.titre, product.nomMarque, product.nomEquipe, product.nomSaison]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('fr');
      const matchesSearch = !normalizedSearch || searchable.includes(normalizedSearch);
      const matchesStatus = statusFilter === 'TOUS' || product.statut === statusFilter;
      const matchesStock = stockFilter === 'TOUS'
        || (stockFilter === 'EN_STOCK' ? product.enStock : !product.enStock);
      const matchesBrand = brandFilter === 'TOUTES' || product.nomMarque === brandFilter;
      const matchesSeason = seasonFilter === 'TOUTES' || product.nomSaison === seasonFilter;
      const matchesTeam = teamFilter === 'TOUS' || product.nomEquipe === teamFilter;
      return matchesSearch && matchesStatus && matchesStock && matchesBrand && matchesSeason && matchesTeam;
    });

    if (priceSort === 'prix_asc') {
      return [...filtered].sort((a, b) => a.prixTTC - b.prixTTC);
    }
    if (priceSort === 'prix_desc') {
      return [...filtered].sort((a, b) => b.prixTTC - a.prixTTC);
    }
    return filtered;
  }, [brandFilter, priceSort, products, search, seasonFilter, statusFilter, stockFilter, teamFilter]);

  async function selectProduct(id: number) {
    setIsCreating(false);
    setDetailLoading(true);
    setError(null);
    setSuccess(null);
    setPreviewFailed(false);
    try {
      const detail = await getProduct(request, id);
      setSelectedProduct(detail);
      setForm(formFromProduct(detail));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Détail du produit indisponible.');
    } finally {
      setDetailLoading(false);
    }
  }

  function startCreateProduct() {
    setIsCreating(true);
    setSelectedProduct(null);
    setForm(null);
    setCreateForm(createEmptyProductForm(references));
    setError(null);
    setSuccess(null);
    setPreviewFailed(false);
  }

  function cancelCreateProduct() {
    setIsCreating(false);
    setError(null);
    setPreviewFailed(false);
  }

  function toggleCreateSize(size: Taille) {
    setCreateForm((current) => {
      const exists = current.tailles.includes(size);
      const nextTailles = exists
        ? current.tailles.filter((item) => item !== size)
        : ALL_SIZES.filter((item) => item === size || current.tailles.includes(item));
      return { ...current, tailles: nextTailles };
    });
  }

  async function handleCreateProduct(event: FormEvent) {
    event.preventDefault();

    const validation = validateCommonFields(createForm);
    if (typeof validation === 'string') {
      setError(validation);
      return;
    }

    const brandId = Number(createForm.idMarque);
    const seasonId = Number(createForm.idSaison);
    const vatId = Number(createForm.idTauxTVA);
    if (!createForm.idMarque || !Number.isInteger(brandId) || brandId <= 0) {
      setError('La marque est obligatoire.');
      return;
    }
    if (!createForm.idSaison || !Number.isInteger(seasonId) || seasonId <= 0) {
      setError('La saison est obligatoire.');
      return;
    }
    if (!createForm.idTauxTVA || !Number.isInteger(vatId) || vatId <= 0) {
      setError('Le taux de TVA est obligatoire.');
      return;
    }

    const teamId = createForm.idEquipe ? Number(createForm.idEquipe) : undefined;
    const trimmedPhotoUrl = createForm.photoUrl.trim();

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await createProduct(request, {
        couleursPrincipales: createForm.couleursPrincipales,
        description: createForm.description,
        estFlocable: createForm.estFlocable,
        ...(teamId !== undefined && Number.isInteger(teamId) && teamId > 0 ? { idEquipe: teamId } : {}),
        idMarque: brandId,
        idSaison: seasonId,
        idTauxTVA: vatId,
        impactEnvi: createForm.impactEnvi,
        ...(trimmedPhotoUrl ? { photoUrl: trimmedPhotoUrl } : {}),
        ...(validation.weight === undefined ? {} : { poids: validation.weight }),
        prixDeBase: validation.price,
        statut: createForm.statut,
        ...(createForm.tailles.length > 0 ? { tailles: createForm.tailles } : {}),
        titre: createForm.titre.trim(),
      });
      await loadProducts();
      setIsCreating(false);
      setSelectedProduct(created);
      setForm(formFromProduct(created));
      setPreviewFailed(false);
      setSuccess('Produit créé avec succès.');
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function saveProduct(event: FormEvent) {
    event.preventDefault();
    if (!selectedProduct || !form) return;

    const validation = validateCommonFields(form);
    if (typeof validation === 'string') {
      setError(validation);
      return;
    }

    const initialPhotoUrl = (selectedProduct.photoUrl ?? '').trim();
    const trimmedPhotoUrl = form.photoUrl.trim();
    const shouldIncludePhotoUrl = trimmedPhotoUrl !== '' || initialPhotoUrl !== '';

    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateProduct(request, selectedProduct.id, {
        couleursPrincipales: form.couleursPrincipales,
        description: form.description,
        estFlocable: form.estFlocable,
        impactEnvi: form.impactEnvi,
        ...(shouldIncludePhotoUrl ? { photoUrl: trimmedPhotoUrl } : {}),
        ...(validation.weight === undefined ? {} : { poids: validation.weight }),
        prixDeBase: validation.price,
        statut: form.statut,
        titre: form.titre.trim(),
      });
      setSelectedProduct(updated);
      setForm(formFromProduct(updated));
      setPreviewFailed(false);
      await loadProducts();
      setSuccess('Produit enregistré avec succès.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  const previewUrl = (isCreating ? createForm.photoUrl : form?.photoUrl ?? '').trim();
  const showPreviewImage = Boolean(previewUrl) && !previewFailed;
  const brandList = references?.marques ?? [];
  const seasonList = references?.saisons ?? [];
  const teamList = references?.equipes ?? [];
  const vatRateList = references?.tauxTva ?? [];
  const selectedCreateBrand = brandList.find((brand) => String(brand.idMarque) === createForm.idMarque);
  const selectedCreateTeam = teamList.find((team) => String(team.idEquipe) === createForm.idEquipe);

  return (
    <section className="catalogue-page" aria-labelledby="catalogue-title">
      <header className="catalogue-header">
        <div>
          <p className="eyebrow">GESTION COMMERCIALE</p>
          <h1 id="catalogue-title">Catalogue produits</h1>
          <p>{products.length} produit{products.length > 1 ? 's' : ''} chargé{products.length > 1 ? 's' : ''}</p>
        </div>
        <div className="catalogue-header-actions">
          <button className="primary-action" type="button" onClick={startCreateProduct} disabled={loading || saving}>
            Nouveau produit
          </button>
          <button className="compact-button" type="button" onClick={() => void refreshCatalogue()} disabled={loading}>
            Actualiser
          </button>
        </div>
      </header>

      {error && <p className="alert error" role="alert">{error}</p>}
      {success && <p className="alert success" role="status">{success}</p>}

      <div className="catalogue-layout">
        <div className="catalogue-list-panel">
          <div className="catalogue-filters">
            <label className="catalogue-search-field">
              <span>Rechercher</span>
              <input
                type="search"
                placeholder="Produit, marque, équipe…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label>
              <span>Marque</span>
              <select value={brandFilter} onChange={(event) => setBrandFilter(event.target.value)}>
                <option value="TOUTES">Toutes les marques</option>
                {brands.map((brand) => (
                  <option key={brand} value={brand}>{brand}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Saison</span>
              <select value={seasonFilter} onChange={(event) => setSeasonFilter(event.target.value)}>
                <option value="TOUTES">Toutes les saisons</option>
                {seasons.map((season) => (
                  <option key={season} value={season}>{season}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Club / Équipe</span>
              <select value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}>
                <option value="TOUS">Tous les clubs</option>
                {teams.map((team) => (
                  <option key={team} value={team}>{team}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Statut</span>
              <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
                <option value="TOUS">Tous</option>
                <option value="ACTIF">Actifs</option>
                <option value="DESACTIVE">Désactivés</option>
              </select>
            </label>
            <label>
              <span>Disponibilité</span>
              <select value={stockFilter} onChange={(event) => setStockFilter(event.target.value as typeof stockFilter)}>
                <option value="TOUS">Toutes</option>
                <option value="EN_STOCK">En stock</option>
                <option value="RUPTURE">Rupture</option>
              </select>
            </label>
            <label>
              <span>Tri par prix</span>
              <select value={priceSort} onChange={(event) => setPriceSort(event.target.value as PriceSort)}>
                <option value="default">Tri par défaut</option>
                <option value="prix_asc">Prix croissant</option>
                <option value="prix_desc">Prix décroissant</option>
              </select>
            </label>
            {hasActiveFilters && (
              <div className="filter-reset-cell">
                <button className="secondary-action filter-reset-button" type="button" onClick={resetFilters}>
                  Réinitialiser
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="catalogue-state" aria-busy="true"><div className="loader" />Chargement du catalogue…</div>
          ) : visibleProducts.length === 0 ? (
            <div className="catalogue-state">Aucun produit ne correspond aux filtres.</div>
          ) : (
            <div className="table-scroll">
              <table className="product-table">
                <thead>
                  <tr>
                    <th>Produit</th>
                    <th>Marque</th>
                    <th>Prix TTC</th>
                    <th>Statut</th>
                    <th>Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleProducts.map((product) => {
                    const hasThumb = Boolean(product.photoUrl?.trim()) && !failedImages[product.id];
                    return (
                      <tr
                        className={selectedProduct?.id === product.id ? 'selected' : undefined}
                        key={product.id}
                        onClick={() => void selectProduct(product.id)}
                      >
                        <td>
                          <div className="product-cell">
                            <span className="product-thumb">
                              {hasThumb ? (
                                <img
                                  src={product.photoUrl!}
                                  alt={product.titre}
                                  className="product-thumb-img"
                                  onError={() =>
                                    setFailedImages((current) => ({ ...current, [product.id]: true }))
                                  }
                                />
                              ) : (
                                <span className="product-thumb-fallback" aria-hidden="true">
                                  {(product.nomEquipe ?? product.nomMarque ?? 'OK').slice(0, 3).toUpperCase()}
                                </span>
                              )}
                            </span>
                            <div>
                              <strong>{product.titre}</strong>
                              <small>{product.nomEquipe ?? 'Sans équipe'} · {product.nomSaison ?? 'Sans saison'}</small>
                            </div>
                          </div>
                        </td>
                        <td>{product.nomMarque ?? '—'}</td>
                        <td>{formatPrice(product.prixTTC)}</td>
                        <td><span className={`status-badge ${product.statut.toLowerCase()}`}>{product.statut}</span></td>
                        <td>{product.enStock ? 'Disponible' : 'Rupture'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <aside className="product-editor">
          {detailLoading ? (
            <div className="catalogue-state" aria-busy="true"><div className="loader" />Chargement du produit…</div>
          ) : isCreating ? (
            <form onSubmit={handleCreateProduct}>
              <div className="editor-heading">
                <div><p className="eyebrow">NOUVEAU PRODUIT</p><h2>Ajouter un maillot</h2></div>
                <button className="close-button" type="button" aria-label="Fermer la création" onClick={cancelCreateProduct}>×</button>
              </div>

              {references !== null && vatRateList.length === 0 && (
                <p className="alert error" role="alert">
                  Aucun taux de TVA disponible : vérifiez que le service Catalogue est bien à jour.
                </p>
              )}

              <div className="product-preview">
                {showPreviewImage ? (
                  <img
                    src={previewUrl}
                    alt={createForm.titre || 'Aperçu du nouveau maillot'}
                    className="product-preview-img"
                    onError={() => setPreviewFailed(true)}
                  />
                ) : (
                  <div className="product-preview-fallback">
                    <strong>{(selectedCreateTeam?.nom ?? selectedCreateBrand?.nomMarque ?? 'O’KIT').toUpperCase()}</strong>
                    <span>Aucune image renseignée</span>
                  </div>
                )}
              </div>

              <label>
                <span>Titre *</span>
                <input
                  required
                  value={createForm.titre}
                  onChange={(event) => setCreateForm({ ...createForm, titre: event.target.value })}
                />
              </label>

              <div className="form-row">
                <label>
                  <span>Marque *</span>
                  <select
                    required
                    value={createForm.idMarque}
                    onChange={(event) => setCreateForm({ ...createForm, idMarque: event.target.value })}
                  >
                    <option value="">Sélectionner…</option>
                    {brandList.map((brand) => (
                      <option key={brand.idMarque} value={brand.idMarque}>{brand.nomMarque}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Saison *</span>
                  <select
                    required
                    value={createForm.idSaison}
                    onChange={(event) => setCreateForm({ ...createForm, idSaison: event.target.value })}
                  >
                    <option value="">Sélectionner…</option>
                    {seasonList.map((season) => (
                      <option key={season.idSaison} value={season.idSaison}>{season.nom}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="form-row">
                <label>
                  <span>Taux de TVA *</span>
                  <select
                    required
                    value={createForm.idTauxTVA}
                    onChange={(event) => setCreateForm({ ...createForm, idTauxTVA: event.target.value })}
                  >
                    <option value="">Sélectionner…</option>
                    {vatRateList.map((rate) => (
                      <option key={rate.idTauxTva} value={rate.idTauxTva}>{rate.taux} %</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Équipe / Club</span>
                  <select
                    value={createForm.idEquipe}
                    onChange={(event) => setCreateForm({ ...createForm, idEquipe: event.target.value })}
                  >
                    <option value="">Aucune équipe</option>
                    {teamList.map((team) => (
                      <option key={team.idEquipe} value={team.idEquipe}>{team.nom}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label>
                <span>Image du maillot (URL ou data-URI)</span>
                <input
                  placeholder="https://… ou data:image/png;base64,…"
                  value={createForm.photoUrl}
                  onChange={(event) => {
                    setPreviewFailed(false);
                    setCreateForm({ ...createForm, photoUrl: event.target.value });
                  }}
                />
              </label>

              <label>
                <span>Description</span>
                <textarea
                  rows={4}
                  value={createForm.description}
                  onChange={(event) => setCreateForm({ ...createForm, description: event.target.value })}
                />
              </label>

              <div className="form-row">
                <label>
                  <span>Prix HT (€) *</span>
                  <input
                    required
                    min="0.01"
                    step="0.01"
                    type="number"
                    value={createForm.prixDeBase}
                    onChange={(event) => setCreateForm({ ...createForm, prixDeBase: event.target.value })}
                  />
                </label>
                <label>
                  <span>Poids (kg)</span>
                  <input
                    min="0.001"
                    step="0.001"
                    type="number"
                    value={createForm.poids}
                    onChange={(event) => setCreateForm({ ...createForm, poids: event.target.value })}
                  />
                </label>
              </div>

              <label>
                <span>Couleurs principales</span>
                <input
                  value={createForm.couleursPrincipales}
                  onChange={(event) => setCreateForm({ ...createForm, couleursPrincipales: event.target.value })}
                />
              </label>

              <label>
                <span>Impact environnemental</span>
                <input
                  value={createForm.impactEnvi}
                  onChange={(event) => setCreateForm({ ...createForm, impactEnvi: event.target.value })}
                />
              </label>

              <div className="form-row">
                <label>
                  <span>Statut</span>
                  <select
                    value={createForm.statut}
                    onChange={(event) => setCreateForm({ ...createForm, statut: event.target.value as ProductStatus })}
                  >
                    <option value="ACTIF">Actif</option>
                    <option value="DESACTIVE">Désactivé</option>
                  </select>
                </label>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={createForm.estFlocable}
                    onChange={(event) => setCreateForm({ ...createForm, estFlocable: event.target.checked })}
                  />
                  <span>Flocable</span>
                </label>
              </div>

              <fieldset className="size-fieldset">
                <legend>Tailles disponibles</legend>
                <div className="size-grid">
                  {ALL_SIZES.map((size) => {
                    const checked = createForm.tailles.includes(size);
                    return (
                      <label className={checked ? 'size-chip checked' : 'size-chip'} key={size}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCreateSize(size)}
                        />
                        <span>{size}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <div className="editor-actions">
                <button className="secondary-action" disabled={saving} type="button" onClick={cancelCreateProduct}>Annuler</button>
                <button className="primary-action" disabled={saving} type="submit">{saving ? 'Création…' : 'Créer le produit'}</button>
              </div>
            </form>
          ) : !selectedProduct || !form ? (
            <div className="empty-editor">
              <p className="eyebrow">FICHE PRODUIT</p>
              <h2>Sélectionne un produit</h2>
              <p>Son détail et les champs modifiables apparaîtront ici.</p>
            </div>
          ) : (
            <form onSubmit={saveProduct}>
              <div className="editor-heading">
                <div><p className="eyebrow">PRODUIT #{selectedProduct.id}</p><h2>{selectedProduct.titre}</h2></div>
                <button className="close-button" type="button" aria-label="Fermer la fiche" onClick={() => { setSelectedProduct(null); setForm(null); }}>×</button>
              </div>

              <div className="product-preview">
                {showPreviewImage ? (
                  <img
                    src={previewUrl}
                    alt={selectedProduct.titre}
                    className="product-preview-img"
                    onError={() => setPreviewFailed(true)}
                  />
                ) : (
                  <div className="product-preview-fallback">
                    <strong>{(selectedProduct.equipe?.nom ?? selectedProduct.marque?.nomMarque ?? 'O’KIT').toUpperCase()}</strong>
                    <span>Aucune image renseignée</span>
                  </div>
                )}
              </div>

              <div className="readonly-relations">
                <span><small>Marque</small>{selectedProduct.marque?.nomMarque ?? '—'}</span>
                <span><small>Équipe</small>{selectedProduct.equipe?.nom ?? '—'}</span>
                <span><small>Saison</small>{selectedProduct.saison?.nom ?? '—'}</span>
                <span><small>TVA</small>{selectedProduct.tauxTva} %</span>
              </div>

              <label><span>Titre *</span><input required value={form.titre} onChange={(event) => setForm({ ...form, titre: event.target.value })} /></label>
              <label>
                <span>Image du maillot (URL ou data-URI)</span>
                <input
                  placeholder="https://… ou data:image/png;base64,…"
                  value={form.photoUrl}
                  onChange={(event) => {
                    setPreviewFailed(false);
                    setForm({ ...form, photoUrl: event.target.value });
                  }}
                />
              </label>
              <label><span>Description</span><textarea rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
              <div className="form-row">
                <label><span>Prix HT (€) *</span><input required min="0.01" step="0.01" type="number" value={form.prixDeBase} onChange={(event) => setForm({ ...form, prixDeBase: event.target.value })} /></label>
                <label><span>Poids (kg)</span><input min="0.001" step="0.001" type="number" value={form.poids} onChange={(event) => setForm({ ...form, poids: event.target.value })} /></label>
              </div>
              <label><span>Couleurs principales</span><input value={form.couleursPrincipales} onChange={(event) => setForm({ ...form, couleursPrincipales: event.target.value })} /></label>
              <label><span>Impact environnemental</span><input value={form.impactEnvi} onChange={(event) => setForm({ ...form, impactEnvi: event.target.value })} /></label>
              <div className="form-row">
                <label><span>Statut</span><select value={form.statut} onChange={(event) => setForm({ ...form, statut: event.target.value as ProductStatus })}><option value="ACTIF">Actif</option><option value="DESACTIVE">Désactivé</option></select></label>
                <label className="checkbox-label"><input type="checkbox" checked={form.estFlocable} onChange={(event) => setForm({ ...form, estFlocable: event.target.checked })} /><span>Flocable</span></label>
              </div>

              <div className="editor-actions">
                <button className="primary-action" disabled={saving} type="submit">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
              </div>
            </form>
          )}
        </aside>
      </div>
    </section>
  );
}

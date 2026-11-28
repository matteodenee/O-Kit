import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { getProduct, listAllProducts, type CatalogueRequest, type ProductDetail } from '../api/catalogue';
import { adjustStock, createStock, listStocks, type StockDto } from '../api/stock';
import { Drawer } from '../ui/Drawer';
import { IconShirt } from '../ui/icons';

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

type StockPrompt = {
    title: string;
    label: string;
    defaultValue: string;
    min: number;
    confirmLabel: string;
    run: (value: number) => Promise<void>;
};

function QuantityDialog({ prompt, onClose }: { prompt: StockPrompt; onClose: () => void }) {
    const [value, setValue] = useState(prompt.defaultValue);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !busy) onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [busy, onClose]);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const parsed = Number(value.trim());
        if (!Number.isInteger(parsed) || parsed < prompt.min) {
            setError(`Saisis un nombre entier supérieur ou égal à ${prompt.min}.`);
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await prompt.run(parsed);
            onClose();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Opération impossible.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <div
            className="modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
                if (event.target === event.currentTarget && !busy) onClose();
            }}
        >
            <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="stock-dialog-title" onSubmit={submit}>
                <h2 id="stock-dialog-title">{prompt.title}</h2>
                <label className="modal-field">
                    <span>{prompt.label}</span>
                    <input autoFocus inputMode="numeric" min={prompt.min} step={1} type="number" value={value} onChange={(event) => setValue(event.target.value)} />
                </label>
                {error && <p className="alert error" role="alert">{error}</p>}
                <div className="modal-actions">
                    <button type="button" className="secondary-action" disabled={busy} onClick={onClose}>Annuler</button>
                    <button type="submit" className="primary-action" disabled={busy}>{busy ? 'En cours…' : prompt.confirmLabel}</button>
                </div>
            </form>
        </div>
    );
}

export default function StockManager({ request }: { request: CatalogueRequest }) {
    const [products, setProducts] = useState<ProductDetail[]>([]);
    const [stocks, setStocks] = useState<Map<number, StockDto>>(new Map());
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState('');
    const [onlyAlerts, setOnlyAlerts] = useState(false);
    const [selected, setSelected] = useState<ProductDetail | null>(null);
    const [draft, setDraft] = useState<Record<number, number>>({});
    const [saving, setSaving] = useState(false);
    const [reassort, setReassort] = useState(false);

    const load = useCallback(async () => {
        try {
            const summaries = await listAllProducts(request);
            const [details, rows] = await Promise.all([
                Promise.all(summaries.map((p) => getProduct(request, p.id))),
                listStocks(request),
            ]);
            setProducts(details);
            setStocks(new Map(rows.map((s) => [s.variantId, s])));
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Stock indisponible.');
        } finally {
            setLoading(false);
        }
    }, [request]);

    useEffect(() => { void load(); }, [load]);

    const ouvrir = (p: ProductDetail) => {
        const d: Record<number, number> = {};
        p.variantes.forEach((v) => { const s = stocks.get(v.id); d[v.id] = s ? s.stock : 0; });
        setDraft(d);
        setSelected(p);
        setError(null);
    };

    const setQty = (variantId: number, val: number) => setDraft((d) => ({ ...d, [variantId]: Math.max(0, val) }));

    const enregistrer = async () => {
        if (!selected) return;
        setSaving(true);
        setError(null);
        try {
            const updates: StockDto[] = [];
            for (const v of selected.variantes) {
                const cible = draft[v.id] ?? 0;
                const s = stocks.get(v.id);
                if (!s) {
                    if (cible > 0) updates.push(await createStock(request, v.id, cible));
                } else if (s.stock !== cible) {
                    updates.push(await adjustStock(request, v.id, cible));
                }
            }
            if (updates.length > 0) {
                setStocks((m) => {
                    const next = new Map(m);
                    updates.forEach((s) => next.set(s.variantId, s));
                    return next;
                });
                window.dispatchEvent(new Event('stock:changed'));
            }
            setSelected(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
        } finally {
            setSaving(false);
        }
    };

    const appliquerReassort = (qty: number) =>
        setDraft((d) => {
            const next = { ...d };
            selected?.variantes.forEach((v) => { next[v.id] = (next[v.id] ?? 0) + qty; });
            return next;
        });

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return products.filter((p) => {
            if (q && !p.titre.toLowerCase().includes(q)) return false;
            if (onlyAlerts) {
                return p.variantes.some((v) => {
                    const s = stocks.get(v.id);
                    return s && s.status !== 'IN_STOCK';
                });
            }
            return true;
        });
    }, [products, stocks, query, onlyAlerts]);

    if (loading) return <p aria-busy="true">Chargement du stock…</p>;

    const totalGlobal = [...stocks.values()].reduce((n, s) => n + s.stock, 0);

    return (
        <section className="stock-page">
            <div className="catalogue-header">
                <div>
                    <h1>Maillots &amp; stocks</h1>
                    <p>{products.length} référence{products.length > 1 ? 's' : ''} · {totalGlobal} pièce{totalGlobal > 1 ? 's' : ''} en stock</p>
                </div>
                <div className="stock-tools">
                    <div className="search sm">
                        <IconShirt />
                        <input type="search" placeholder="Nom du maillot…" value={query} onChange={(e) => setQuery(e.target.value)} />
                    </div>
                    <label className="checkbox-label">
                        <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} />
                        Stock faible seulement
                    </label>
                </div>
            </div>

            {error && <p className="alert error" role="alert">{error}</p>}

            <div className="card stock-card-wrap">
                <div className="table-scroll">
                    <table className="product-table">
                        <thead>
                            <tr>
                                <th>Maillot</th>
                                <th>Compétition</th>
                                <th>Stock par taille</th>
                                <th className="cell-num">Total</th>
                                <th className="cell-num">Prix</th>
                                <th>État</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visible.length === 0 ? (
                                <tr><td colSpan={6}><div className="catalogue-state">Aucun maillot à afficher.</div></td></tr>
                            ) : null}
                            {visible.map((p) => {
                                const low = p.variantes.filter((v) => {
                                    const s = stocks.get(v.id);
                                    return s && s.status !== 'IN_STOCK';
                                }).length;
                                const total = p.variantes.reduce((sum, v) => sum + (stocks.get(v.id)?.stock ?? 0), 0);
                                const missing = p.variantes.filter((v) => !stocks.has(v.id)).length;
                                const etat = low > 0 ? 'faible' : p.statut === 'ACTIF' ? 'vente' : 'brouillon';
                                const etatLabel = etat === 'faible' ? 'Stock faible' : etat === 'vente' ? 'En vente' : 'Brouillon';
                                return (
                                    <tr key={p.id} className={selected?.id === p.id ? 'selected' : undefined} onClick={() => ouvrir(p)}>
                                        <td>
                                            <div className="product-cell">
                                                <span className="product-thumb">
                                                    {p.photoUrl ? <img className="product-thumb-img" src={p.photoUrl} alt="" /> : <IconShirt />}
                                                </span>
                                                <div>
                                                    <strong>{p.titre}</strong>
                                                    <small>#{p.id}{missing > 0 ? ` · ${missing} taille(s) à initialiser` : ''}</small>
                                                </div>
                                            </div>
                                        </td>
                                        <td>{p.equipe?.nom ?? '—'}</td>
                                        <td>
                                            <span className="size-chips" aria-label="Stock par taille">
                                                {p.variantes.map((v) => {
                                                    const s = stocks.get(v.id);
                                                    const e = !s ? 'none' : s.status === 'OUT_OF_STOCK' ? 'out' : s.status === 'LOW_STOCK' ? 'low' : 'ok';
                                                    return (
                                                        <span key={v.id} className={`size-chip ${e}`} title={`${v.taille} : ${s ? `${s.stock} en stock` : 'non initialisée'}`}>
                                                            <small>{v.taille}</small>
                                                            {s ? s.stock : '–'}
                                                        </span>
                                                    );
                                                })}
                                            </span>
                                        </td>
                                        <td className="cell-num">{total}</td>
                                        <td className="cell-num">{euros.format(p.prixTTC)}</td>
                                        <td><span className={`status-badge etat-${etat}`}>{etatLabel}</span></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            </div>

            {selected ? (
                <Drawer label={selected.titre} onClose={() => setSelected(null)}>
                    <div className="drawer-head">
                        <h2>{selected.titre}</h2>
                        <button className="close-button" type="button" aria-label="Fermer" onClick={() => setSelected(null)}>×</button>
                    </div>
                    <p className="drawer-sub">
                        {[selected.equipe?.nom, selected.saison?.nom ? `saison ${selected.saison.nom}` : null, `#${selected.id}`]
                            .filter(Boolean)
                            .join(' · ')}
                    </p>

                    <div className="jersey-hero">
                        {selected.photoUrl ? <img src={selected.photoUrl} alt={selected.titre} /> : <IconShirt />}
                    </div>

                    <div className="stat-tiles">
                        <div className="tile"><small>Prix</small><strong>{euros.format(selected.prixTTC)}</strong></div>
                        <div className="tile"><small>En stock</small><strong>{selected.variantes.reduce((n, v) => n + (draft[v.id] ?? 0), 0)}</strong></div>
                        <div className="tile"><small>Tailles</small><strong>{selected.variantes.length}</strong></div>
                    </div>

                    <div className="drawer-section">
                        <h3>Stock par taille</h3>
                        {selected.variantes.map((v) => {
                            const s = stocks.get(v.id);
                            const val = draft[v.id] ?? 0;
                            const etat = !s
                                ? { t: 'À initialiser', c: '' }
                                : s.status === 'OUT_OF_STOCK'
                                    ? { t: 'Rupture', c: 'out' }
                                    : s.status === 'LOW_STOCK'
                                        ? { t: 'Presque épuisé', c: 'low' }
                                        : { t: 'Disponible', c: '' };
                            return (
                                <div className="size-edit" key={v.id}>
                                    <span className="s-size">{v.taille}</span>
                                    <span className={`s-state ${etat.c}`}>{etat.t}</span>
                                    <span className="stepper">
                                        <button type="button" aria-label={`Retirer une pièce taille ${v.taille}`} onClick={() => setQty(v.id, val - 1)}>−</button>
                                        <span className="val">{val}</span>
                                        <button type="button" aria-label={`Ajouter une pièce taille ${v.taille}`} onClick={() => setQty(v.id, val + 1)}>+</button>
                                    </span>
                                </div>
                            );
                        })}
                    </div>

                    <div className="drawer-actions">
                        <button type="button" className="primary-action" disabled={saving} onClick={() => void enregistrer()}>
                            {saving ? 'Enregistrement…' : 'Enregistrer'}
                        </button>
                        <button type="button" className="secondary-action" disabled={saving} onClick={() => setReassort(true)}>
                            Réassort
                        </button>
                    </div>
                </Drawer>
            ) : null}

            {reassort && selected ? (
                <QuantityDialog
                    prompt={{
                        title: 'Réassort',
                        label: 'Quantité à ajouter à chaque taille',
                        defaultValue: '10',
                        min: 1,
                        confirmLabel: 'Ajouter',
                        run: async (q) => { appliquerReassort(q); },
                    }}
                    onClose={() => setReassort(false)}
                />
            ) : null}
        </section>
    );
}

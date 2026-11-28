import { type FormEvent, useCallback, useEffect, useState } from 'react';

import type { CatalogueRequest } from '../api/catalogue';
import {
    actionsPossibles,
    changerStatut,
    type ActionStatut,
    type Commande,
    getCommande,
    libelleStatut,
    listerCommandes,
    type StatutCommande,
} from '../api/commande';
import { Drawer } from '../ui/Drawer';
import { IconShirt } from '../ui/icons';

/** Frise de suivi affichée dans le détail d'une commande. */
const ETAPES: { statut: StatutCommande; label: string }[] = [
    { statut: 'CONFIRMEE', label: 'Reçue' },
    { statut: 'EN_PREPARATION', label: 'Préparation' },
    { statut: 'EXPEDIEE', label: 'Expédiée' },
    { statut: 'LIVREE', label: 'Livrée' },
];

const filtres: { valeur: StatutCommande | null; libelle: string }[] = [
    { valeur: null, libelle: 'Toutes' },
    { valeur: 'CONFIRMEE', libelle: libelleStatut.CONFIRMEE },
    { valeur: 'EN_PREPARATION', libelle: libelleStatut.EN_PREPARATION },
    { valeur: 'EXPEDIEE', libelle: libelleStatut.EXPEDIEE },
    { valeur: 'LIVREE', libelle: libelleStatut.LIVREE },
    { valeur: 'ANNULEE', libelle: libelleStatut.ANNULEE },
];

const TAILLE_PAGE = 20;
const RAFRAICHISSEMENT_MS = 30_000;

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

function formatDate(iso: string | null) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
}

function nbArticles(commande: Commande) {
    return commande.lignes.filter((l) => l.statut === 'ACTIVE').reduce((n, l) => n + l.quantite, 0);
}

export default function CommandeManager({ request }: { request: CatalogueRequest }) {
    const [filtre, setFiltre] = useState<StatutCommande | null>('CONFIRMEE');
    const [page, setPage] = useState(0);
    const [commandes, setCommandes] = useState<Commande[]>([]);
    const [totalPages, setTotalPages] = useState(0);
    const [totalElements, setTotalElements] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);

    const [selection, setSelection] = useState<Commande | null>(null);
    const [actionEnCours, setActionEnCours] = useState<ActionStatut | null>(null);
    const [codeSuivi, setCodeSuivi] = useState('');
    const [busy, setBusy] = useState(false);
    const [counts, setCounts] = useState<Record<string, number>>({});

    // Incrémenter « rechargement » relance la requête (bouton Actualiser, après un changement de statut).
    const [rechargement, setRechargement] = useState(0);
    const charger = useCallback(() => setRechargement((n) => n + 1), []);

    useEffect(() => {
        let active = true;
        const lire = () => {
            listerCommandes(request, { statut: filtre, page, size: TAILLE_PAGE })
                .then((resultat) => {
                    if (!active) return;
                    setCommandes(resultat.content);
                    setTotalPages(resultat.page.totalPages);
                    setTotalElements(resultat.page.totalElements);
                    setError(null);
                })
                .catch((e: unknown) => {
                    if (active) setError(e instanceof Error ? e.message : 'Les commandes sont indisponibles.');
                })
                .finally(() => {
                    if (active) setLoading(false);
                });
        };
        lire();
        // Les acheteurs peuvent passer ou annuler des commandes à tout moment
        const timer = window.setInterval(lire, RAFRAICHISSEMENT_MS);
        return () => {
            active = false;
            window.clearInterval(timer);
        };
    }, [request, filtre, page, rechargement]);

    // Compteurs par onglet (comme la maquette), rafraîchis avec la liste
    useEffect(() => {
        let active = true;
        const statuts: StatutCommande[] = ['CONFIRMEE', 'EN_PREPARATION', 'EXPEDIEE', 'LIVREE', 'ANNULEE'];
        Promise.all([
            listerCommandes(request, { size: 1 }).then((p) => p.page.totalElements),
            ...statuts.map((s) => listerCommandes(request, { statut: s, size: 1 }).then((p) => p.page.totalElements)),
        ])
            .then(([tous, ...rest]) => {
                if (!active) return;
                const map: Record<string, number> = { TOUTES: tous };
                statuts.forEach((s, i) => (map[s] = rest[i]));
                setCounts(map);
            })
            .catch(() => { /* compteurs best-effort */ });
        return () => {
            active = false;
        };
    }, [request, rechargement]);

    const ouvrir = async (idCommande: number) => {
        setActionEnCours(null);
        setMessage(null);
        try {
            setSelection(await getCommande(request, idCommande));
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Commande indisponible.');
        }
    };

    const choisirAction = (action: ActionStatut) => {
        setActionEnCours(action);
        setCodeSuivi(selection?.codeSuiviTransporteur ?? '');
        setMessage(null);
        setError(null);
    };

    const valider = async (event: FormEvent) => {
        event.preventDefault();
        if (!selection || !actionEnCours) return;
        const code = codeSuivi.trim();
        if (actionEnCours.cible === 'EXPEDIEE' && !code) {
            setError('Le code de suivi transporteur est obligatoire pour expédier.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            const majour = await changerStatut(
                request,
                selection.idCommande,
                actionEnCours.cible,
                actionEnCours.cible === 'EXPEDIEE' ? code : undefined,
            );
            setSelection(majour);
            setActionEnCours(null);
            setMessage(`Commande n° ${majour.idCommande} : ${libelleStatut[majour.statut].toLowerCase()}.`);
            charger();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Le changement de statut a échoué.');
            // Statut peut-être modifié entre-temps (client qui annule, autre vendeur) : on resynchronise
            void ouvrir(selection.idCommande);
            charger();
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="catalogue-page">
            <div className="catalogue-header">
                <div>
                    <h1>Commandes</h1>
                    <p>Toutes les commandes passées depuis l’application mobile O’kit.</p>
                </div>
                <button className="compact-button" type="button" disabled={loading} onClick={() => { setLoading(true); charger(); }}>
                    Actualiser
                </button>
            </div>

            {error && <p className="alert error" role="alert">{error}</p>}
            {message && <p className="alert success" role="status">{message}</p>}

            <div className="order-filters" role="tablist" aria-label="Filtrer par statut">
                {filtres.map((f) => {
                    const c = f.valeur === null ? counts.TOUTES : counts[f.valeur];
                    return (
                        <button
                            key={f.libelle}
                            type="button"
                            role="tab"
                            aria-selected={filtre === f.valeur}
                            className={filtre === f.valeur ? 'active' : undefined}
                            onClick={() => { setLoading(true); setFiltre(f.valeur); setPage(0); }}
                        >
                            {f.libelle}
                            {c != null ? <span className="count">{c}</span> : null}
                        </button>
                    );
                })}
            </div>

            <div className="card stock-card-wrap">
                <div className="table-scroll">
                    <table className="product-table">
                        <thead>
                            <tr>
                                <th>Commande</th>
                                <th>Livraison</th>
                                <th>Articles</th>
                                <th>Flocage</th>
                                <th>Suivi</th>
                                <th>Statut</th>
                                <th className="cell-num">Total</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && commandes.length === 0 ? (
                                <tr><td colSpan={7}><div className="catalogue-state"><div className="loader" /> Chargement des commandes…</div></td></tr>
                            ) : commandes.length === 0 ? (
                                <tr><td colSpan={7}><div className="catalogue-state">Aucune commande pour ce filtre.</div></td></tr>
                            ) : (
                                commandes.map((c) => {
                                    const floque = c.lignes.some((l) => l.flocage);
                                    return (
                                        <tr
                                            key={c.idCommande}
                                            className={selection?.idCommande === c.idCommande ? 'selected' : undefined}
                                            onClick={() => void ouvrir(c.idCommande)}
                                        >
                                            <td>
                                                <strong>OK-{c.idCommande}</strong>
                                                <small>{formatDate(c.dateCommande)}</small>
                                            </td>
                                            <td>{c.adresseLivraison ? `${c.adresseLivraison.codePostal} ${c.adresseLivraison.ville}` : '—'}</td>
                                            <td>{nbArticles(c)} maillot{nbArticles(c) > 1 ? 's' : ''}</td>
                                            <td>{floque ? 'Oui' : '—'}</td>
                                            <td>{c.codeSuiviTransporteur ?? '—'}</td>
                                            <td><span className={`status-badge order-${c.statut.toLowerCase()}`}>{libelleStatut[c.statut]}</span></td>
                                            <td className="cell-num">{euros.format(c.totalTtc)}</td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
                {totalPages > 1 ? (
                    <div className="order-pagination">
                        <button type="button" className="secondary-action" disabled={page === 0} onClick={() => { setLoading(true); setPage((p) => p - 1); }}>
                            ← Précédentes
                        </button>
                        <span>Page {page + 1} / {totalPages} · {totalElements} commandes</span>
                        <button type="button" className="secondary-action" disabled={page + 1 >= totalPages} onClick={() => { setLoading(true); setPage((p) => p + 1); }}>
                            Suivantes →
                        </button>
                    </div>
                ) : null}
            </div>

            {selection ? (
                <Drawer label={`Commande OK-${selection.idCommande}`} onClose={() => setSelection(null)}>
                    <div className="drawer-head">
                        <h2>
                            OK-{selection.idCommande}
                            <span className={`status-badge order-${selection.statut.toLowerCase()}`}>{libelleStatut[selection.statut]}</span>
                        </h2>
                        <button className="close-button" type="button" aria-label="Fermer" onClick={() => setSelection(null)}>×</button>
                    </div>
                    <p className="drawer-sub">Passée le {formatDate(selection.dateCommande)} depuis l’application mobile</p>

                    {selection.statut === 'ANNULEE' ? (
                        <p className="catalogue-limit">Commande annulée — articles remis en stock, acheteur remboursé.</p>
                    ) : (
                        <div className="steps">
                            {ETAPES.map((e, idx) => {
                                const courant = ETAPES.findIndex((x) => x.statut === selection.statut);
                                const done = courant >= 0 && idx <= courant;
                                return (
                                    <div key={e.statut} className={`step${done ? ' done' : ''}${idx === courant ? ' current' : ''}`}>
                                        <span className="dot">{done ? '✓' : idx + 1}</span>
                                        <span>{e.label}</span>
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    <div className="drawer-section">
                        <h3>Articles</h3>
                        {selection.lignes.map((l) => (
                            <div key={l.idLigneCommande} className="drawer-article">
                                <span className="jersey"><IconShirt /></span>
                                <div className="a-body">
                                    <strong>{l.titreProduit}</strong>
                                    <small>
                                        Taille {l.taille ?? '—'} · Qté {l.quantite}
                                        {l.flocage ? ` · Flocage ${l.flocage.texte} ${l.flocage.numero}` : ''}
                                        {l.statut === 'ANNULEE' ? ' · annulée' : ''}
                                    </small>
                                </div>
                                <span className="a-price">{euros.format(l.totalTtc)}</span>
                            </div>
                        ))}
                        <div className="drawer-totals">
                            <div className="row"><span>Livraison</span><span>{euros.format(selection.fraisLivraison)}</span></div>
                            <div className="row grand"><span>Total payé</span><span>{euros.format(selection.totalTtc)}</span></div>
                        </div>
                    </div>

                    <div className="drawer-cards">
                        <div className="mini">
                            <small>Acheteur</small>
                            <p><strong>{selection.adresseLivraison?.ville ?? 'Client O’kit'}</strong>Commande depuis l’app mobile</p>
                        </div>
                        <div className="mini">
                            <small>Livraison</small>
                            <p>
                                {selection.adresseLivraison
                                    ? `${selection.adresseLivraison.rue}${selection.adresseLivraison.complement ? `, ${selection.adresseLivraison.complement}` : ''}, ${selection.adresseLivraison.codePostal} ${selection.adresseLivraison.ville}`
                                    : 'Adresse non renseignée'}
                            </p>
                        </div>
                    </div>
                    {selection.codeSuiviTransporteur ? (
                        <p className="drawer-sub" style={{ marginTop: 12 }}>Suivi transporteur : {selection.codeSuiviTransporteur}</p>
                    ) : null}

                    {actionsPossibles(selection.statut).length === 0 ? (
                        <p className="order-final" style={{ marginTop: 18 }}>Commande dans un état final : aucune action possible.</p>
                    ) : actionEnCours ? (
                        <form onSubmit={valider} style={{ marginTop: 18, display: 'grid', gap: 14 }}>
                            {actionEnCours.cible === 'EXPEDIEE' && (
                                <label>
                                    Code de suivi transporteur
                                    <input autoFocus maxLength={100} required value={codeSuivi} onChange={(e) => setCodeSuivi(e.target.value)} placeholder="ex : 6A12345678901" />
                                </label>
                            )}
                            {actionEnCours.cible === 'ANNULEE' && (
                                <p className="catalogue-limit">L’annulation remet les articles en stock et rembourse intégralement l’acheteur. Elle est définitive.</p>
                            )}
                            <div className="editor-actions">
                                <button type="button" className="secondary-action" disabled={busy} onClick={() => setActionEnCours(null)}>Retour</button>
                                <button type="submit" className={actionEnCours.danger ? 'danger-action' : 'primary-action'} disabled={busy}>
                                    {busy ? 'Enregistrement…' : `Confirmer : ${actionEnCours.libelle.toLowerCase()}`}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className="drawer-actions">
                            {actionsPossibles(selection.statut).map((a) => (
                                <button key={a.cible} type="button" className={a.danger ? 'danger-action' : 'primary-action'} onClick={() => choisirAction(a)}>
                                    {a.libelle}
                                </button>
                            ))}
                        </div>
                    )}
                </Drawer>
            ) : null}
        </div>
    );
}

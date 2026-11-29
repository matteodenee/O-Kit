import { type ReactNode, useEffect, useMemo, useState } from 'react';

import type { CatalogueRequest } from '../api/catalogue';
import { type Commande, libelleStatut, listerCommandes, type StatutCommande } from '../api/commande';
import { formatCentimes, listerPaiements, type Paiement } from '../api/paiement';
import { listStocks, type StockDto } from '../api/stock';
import {
    IconAlert,
    IconChevron,
    IconDown,
    IconPackage,
    IconPhone,
    IconUp,
} from '../ui/icons';

type Section = 'overview' | 'catalogue' | 'stock' | 'commandes' | 'paiements';

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const eurosFull = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const JOURS = 30;

function formatDate(iso: string | null) {
    if (!iso) return '—';
    return new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Chiffres agrégés côté client à partir de nos services (aucune donnée inventée). */
type Donnees = {
    caCentimes: number;
    nbPaiementsReussis: number;
    totalCommandes: number;
    aValider: number;
    enPreparation: number;
    annulees: number;
    stockFaible: StockDto[];
    recentes: Commande[];
    serie: { jour: Date; montant: number }[];
};

export default function OverviewManager({
    request,
    onNavigate,
}: {
    request: CatalogueRequest;
    onNavigate: (section: Section) => void;
}) {
    const [data, setData] = useState<Donnees | null>(null);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let actif = true;
        const compterStatut = (statut: StatutCommande) =>
            listerCommandes(request, { statut, size: 1 }).then((p) => p.page.totalElements);

        Promise.all([
            listerPaiements(request),
            listerCommandes(request, { size: 6 }),
            compterStatut('CONFIRMEE'),
            compterStatut('EN_PREPARATION'),
            compterStatut('ANNULEE'),
            listStocks(request),
        ])
            .then(([paiements, commandes, aValider, enPreparation, annulees, stocks]) => {
                if (!actif) return;
                setData({
                    ...agregerPaiements(paiements),
                    totalCommandes: commandes.page.totalElements,
                    aValider,
                    enPreparation,
                    annulees,
                    stockFaible: stocks
                        .filter((s) => s.status !== 'IN_STOCK')
                        .sort((a, b) => a.stock - b.stock)
                        .slice(0, 5),
                    recentes: commandes.content,
                });
            })
            .catch((e: unknown) => actif && setError(e instanceof Error ? e.message : 'Tableau de bord indisponible.'));
        return () => {
            actif = false;
        };
    }, [request]);

    const panierMoyen = data && data.nbPaiementsReussis > 0 ? data.caCentimes / data.nbPaiementsReussis : 0;
    const tauxAnnulation = data && data.totalCommandes > 0 ? (data.annulees / data.totalCommandes) * 100 : 0;
    const aFaire = data ? data.aValider + data.stockFaible.length : 0;

    const now = new Date();
    const dateLongue = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    return (
        <>
            <div className="page-head">
                <div>
                    <h1>Bonjour</h1>
                    <p>
                        {dateLongue.charAt(0).toUpperCase() + dateLongue.slice(1)} · voici où en est votre boutique.
                    </p>
                </div>
            </div>

            {error && <p className="alert error" role="alert">{error}</p>}

            <div className="banner">
                <IconPhone />
                <p>
                    Vos clients commandent depuis l’application mobile O’kit. Les commandes à valider arrivent ici en
                    temps réel.
                </p>
                <button className="inline-link" type="button" onClick={() => onNavigate('commandes')}>
                    Voir les commandes →
                </button>
            </div>

            <div className="kpi-row">
                <Kpi
                    label="Chiffre d'affaires"
                    value={data ? euros.format(data.caCentimes / 100) : '—'}
                    foot={`${JOURS} derniers jours`}
                />
                <Kpi
                    label="Commandes"
                    value={data ? String(data.totalCommandes) : '—'}
                    foot={data ? `${data.aValider} à valider` : ''}
                />
                <Kpi
                    label="Panier moyen"
                    value={data ? formatCentimes(Math.round(panierMoyen)) : '—'}
                    foot={data ? `${data.nbPaiementsReussis} paiement(s) réussi(s)` : ''}
                />
                <Kpi
                    label="Taux d'annulation"
                    value={data ? `${tauxAnnulation.toFixed(1).replace('.', ',')} %` : '—'}
                    foot={data ? `${data.annulees} commande(s) annulée(s)` : ''}
                    down={tauxAnnulation > 0}
                />
            </div>

            <div className="grid-2">
                <div className="card">
                    <div className="card-head">
                        <div>
                            <h2 className="card-title">Ventes des 30 derniers jours</h2>
                            <p className="card-sub">Chiffre d'affaires encaissé par jour</p>
                        </div>
                        <button className="inline-link" type="button" onClick={() => onNavigate('paiements')}>
                            Voir les paiements →
                        </button>
                    </div>
                    {data ? <Sparkline serie={data.serie} /> : <Squelette hauteur={230} />}
                </div>

                <div className="stack">
                    <div className="card">
                        <div className="card-head"><h2 className="card-title">À faire aujourd’hui</h2></div>
                        <Todo
                            icon={<IconPackage />}
                            n={data?.aValider}
                            texte="commandes à valider"
                            onClick={() => onNavigate('commandes')}
                        />
                        <Todo
                            icon={<IconAlert />}
                            n={data?.stockFaible.length}
                            texte="maillots en stock faible"
                            onClick={() => onNavigate('stock')}
                        />
                        <Todo
                            icon={<IconPackage />}
                            n={data?.enPreparation}
                            texte="commandes en préparation"
                            onClick={() => onNavigate('commandes')}
                        />
                        {data ? (
                            <p className="card-sub" style={{ marginTop: 12 }}>
                                {aFaire === 0 ? 'Tout est à jour, rien ne vous attend.' : `${aFaire} action(s) en attente.`}
                            </p>
                        ) : null}
                    </div>

                    <div className="card">
                        <div className="card-head">
                            <h2 className="card-title">Stock faible</h2>
                            <button className="inline-link" type="button" onClick={() => onNavigate('stock')}>Gérer</button>
                        </div>
                        {!data ? (
                            <Squelette hauteur={120} />
                        ) : data.stockFaible.length === 0 ? (
                            <p className="card-sub">Aucun maillot sous le seuil d’alerte.</p>
                        ) : (
                            data.stockFaible.map((s) => (
                                <div className="rank" key={s.variantId}>
                                    <span className="jersey"><IconPackage /></span>
                                    <span className="name">
                                        Variante {s.variantId}
                                        <small style={{ display: 'block', color: 'var(--text-muted)' }}>
                                            {s.status === 'OUT_OF_STOCK' ? 'Épuisé' : `Seuil ${s.threshold}`}
                                        </small>
                                    </span>
                                    <span className="count" style={{ color: s.stock === 0 ? 'var(--danger)' : 'var(--warn)' }}>
                                        {s.stock}
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>

            <div className="card" style={{ marginTop: 18 }}>
                <div className="card-head">
                    <h2 className="card-title">Dernières commandes</h2>
                    <button className="inline-link" type="button" onClick={() => onNavigate('commandes')}>Tout voir</button>
                </div>
                <div className="table-scroll">
                    <table className="product-table">
                        <thead>
                            <tr><th>Commande</th><th>Articles</th><th>Statut</th><th className="cell-num">Total</th></tr>
                        </thead>
                        <tbody>
                            {!data
                                ? Array.from({ length: 4 }).map((_, i) => (
                                      <tr key={i}><td colSpan={4}><Squelette hauteur={18} /></td></tr>
                                  ))
                                : data.recentes.map((c) => (
                                      <tr key={c.idCommande} onClick={() => onNavigate('commandes')}>
                                          <td>
                                              <strong>OK-{c.idCommande}</strong>
                                              <small>{formatDate(c.dateCommande)}</small>
                                          </td>
                                          <td>{nbArticles(c)} maillot{nbArticles(c) > 1 ? 's' : ''}</td>
                                          <td>
                                              <span className={`status-badge order-${c.statut.toLowerCase()}`}>
                                                  {libelleStatut[c.statut] ?? c.statut}
                                              </span>
                                          </td>
                                          <td className="cell-num">{eurosFull.format(c.totalTtc)}</td>
                                      </tr>
                                  ))}
                            {data && data.recentes.length === 0 ? (
                                <tr><td colSpan={4}><p className="card-sub">Aucune commande pour le moment.</p></td></tr>
                            ) : null}
                        </tbody>
                    </table>
                </div>
            </div>
        </>
    );
}

function Kpi({ label, value, foot, down }: { label: string; value: string; foot: string; down?: boolean }) {
    return (
        <div className="kpi">
            <div className="kpi-label">{label}</div>
            <div className="kpi-value">{value}</div>
            <div className="kpi-foot">
                {foot ? (
                    <>
                        <span className={`trend ${down ? 'down' : 'up'}`}>
                            {down ? <IconDown /> : <IconUp />}
                        </span>
                        {foot}
                    </>
                ) : null}
            </div>
        </div>
    );
}

function Todo({ icon, n, texte, onClick }: { icon: ReactNode; n?: number; texte: string; onClick: () => void }) {
    return (
        <button className="todo-item" type="button" onClick={onClick} style={{ border: 0, background: 'transparent', width: '100%', textAlign: 'left' }}>
            <span className="todo-ico">{icon}</span>
            <b>{n ?? '—'}</b>
            <span className="todo-txt">{texte}</span>
            <IconChevron className="chev" style={{ width: 16, height: 16 }} />
        </button>
    );
}

function Squelette({ hauteur }: { hauteur: number }) {
    return <div style={{ height: hauteur, borderRadius: 10, background: 'var(--inset-bg)', animation: 'pulse 1.4s ease-in-out infinite' }} />;
}

const W = 720;
const H = 230;
const P = 28;

/** Graphe d'aire SVG du chiffre d'affaires quotidien. */
function Sparkline({ serie }: { serie: { jour: Date; montant: number }[] }) {
    const max = Math.max(1, ...serie.map((p) => p.montant));
    const pts = useMemo(
        () =>
            serie.map((p, i) => {
                const x = P + (i / Math.max(1, serie.length - 1)) * (W - P * 2);
                const y = H - P - (p.montant / max) * (H - P * 2);
                return [x, y] as const;
            }),
        [serie, max],
    );
    if (serie.every((p) => p.montant === 0)) {
        return <p className="card-sub" style={{ padding: '40px 0', textAlign: 'center' }}>Aucune vente encaissée sur la période.</p>;
    }
    const ligne = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const aire = `${ligne} L${pts[pts.length - 1][0].toFixed(1)} ${H - P} L${pts[0][0].toFixed(1)} ${H - P} Z`;
    const labels = [0, Math.floor(serie.length / 2), serie.length - 1];
    return (
        <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Ventes quotidiennes">
            <line className="axis" x1={P} y1={H - P} x2={W - P} y2={H - P} />
            <path className="fill" d={aire} />
            <path className="line" d={ligne} />
            {labels.map((i) => (
                <text key={i} x={pts[i][0]} y={H - 8} textAnchor="middle">
                    {serie[i].jour.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                </text>
            ))}
        </svg>
    );
}

function nbArticles(c: Commande) {
    return c.lignes.filter((l) => l.statut === 'ACTIVE').reduce((n, l) => n + l.quantite, 0);
}

/** CA net (réussi − remboursé) sur 30 jours + série quotidienne. */
function agregerPaiements(paiements: Paiement[]): Pick<Donnees, 'caCentimes' | 'nbPaiementsReussis' | 'serie'> {
    const debut = new Date();
    debut.setHours(0, 0, 0, 0);
    debut.setDate(debut.getDate() - (JOURS - 1));

    const parJour = new Map<string, number>();
    for (let i = 0; i < JOURS; i++) {
        const j = new Date(debut);
        j.setDate(debut.getDate() + i);
        parJour.set(j.toISOString().slice(0, 10), 0);
    }

    let caCentimes = 0;
    let nbPaiementsReussis = 0;
    for (const p of paiements) {
        if (p.statut !== 'REUSSI' && p.statut !== 'REMBOURSE') continue;
        const net = p.montantCentimes - (p.montantRembourseCentimes ?? 0);
        if (p.statut === 'REUSSI') nbPaiementsReussis += 1;
        const cle = new Date(p.dateCreation).toISOString().slice(0, 10);
        if (parJour.has(cle)) {
            parJour.set(cle, parJour.get(cle)! + net);
            caCentimes += net;
        }
    }

    const serie = [...parJour.entries()].map(([cle, montant]) => ({ jour: new Date(cle), montant }));
    return { caCentimes, nbPaiementsReussis, serie };
}

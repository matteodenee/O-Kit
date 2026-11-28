import { useEffect, useMemo, useState } from 'react';

import type { CatalogueRequest } from '../api/catalogue';
import { type Commande, libelleStatut, listerCommandes, type StatutCommande } from '../api/commande';
import { listerPaiements, type Paiement } from '../api/paiement';
import { IconShirt } from '../ui/icons';

const euros = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const STATUTS: StatutCommande[] = ['CONFIRMEE', 'EN_PREPARATION', 'EXPEDIEE', 'LIVREE', 'ANNULEE'];

type Maillot = { titre: string; unites: number; caCentimes: number };
type Donnees = {
    serie12: { label: string; montant: number }[];
    serie30: { label: string; montant: number }[];
    caTotalCentimes: number;
    meilleur: { label: string; montant: number } | null;
    maillots: Maillot[];
    tailles: { taille: string; unites: number }[];
    statuts: { statut: StatutCommande; n: number }[];
    totalCommandes: number;
};

export default function StatistiquesManager({ request }: { request: CatalogueRequest }) {
    const [data, setData] = useState<Donnees | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [periode, setPeriode] = useState<'30j' | '12m'>('12m');

    useEffect(() => {
        let actif = true;
        Promise.all([
            listerPaiements(request),
            listerCommandes(request, { size: 500 }),
            ...STATUTS.map((statut) => listerCommandes(request, { statut, size: 1 }).then((p) => p.page.totalElements)),
        ])
            .then(([paiements, commandes, ...counts]) => {
                if (!actif) return;
                const agg = agregerLignes(commandes.content);
                const rev = agregerRevenu(paiements);
                setData({
                    ...rev,
                    ...agg,
                    statuts: STATUTS.map((statut, i) => ({ statut, n: counts[i] })),
                    totalCommandes: commandes.page.totalElements,
                });
            })
            .catch((e: unknown) => actif && setError(e instanceof Error ? e.message : 'Statistiques indisponibles.'));
        return () => {
            actif = false;
        };
    }, [request]);

    const serie = periode === '12m' ? data?.serie12 : data?.serie30;
    const maxMaillot = Math.max(1, ...(data?.maillots ?? []).map((m) => m.caCentimes));
    const totalTailles = Math.max(1, (data?.tailles ?? []).reduce((n, t) => n + t.unites, 0));

    return (
        <>
            <div className="page-head">
                <div>
                    <h1>Statistiques</h1>
                    <p>Ce qui se vend, quand, et comment.</p>
                </div>
                <div className="seg">
                    <button type="button" className={periode === '30j' ? 'active' : ''} onClick={() => setPeriode('30j')}>30 jours</button>
                    <button type="button" className={periode === '12m' ? 'active' : ''} onClick={() => setPeriode('12m')}>12 mois</button>
                </div>
            </div>

            {error && <p className="alert error" role="alert">{error}</p>}

            <div className="card">
                <div className="card-head">
                    <div>
                        <p className="kpi-label">Chiffre d'affaires · {periode === '12m' ? '12 mois' : '30 jours'}</p>
                        <div className="kpi-value" style={{ marginBottom: 0 }}>
                            {data ? euros.format(data.caTotalCentimes / 100) : '—'}
                        </div>
                    </div>
                    {data?.meilleur ? (
                        <p className="card-sub">Meilleure période : <strong style={{ color: 'var(--text)' }}>{data.meilleur.label}</strong> ({euros.format(data.meilleur.montant / 100)})</p>
                    ) : null}
                </div>
                {serie ? <BarChart serie={serie} /> : <div className="stat-skel" />}
            </div>

            <div className="grid-2" style={{ marginTop: 18 }}>
                <div className="card">
                    <div className="card-head">
                        <div>
                            <h2 className="card-title">Classement des maillots</h2>
                            <p className="card-sub">Par chiffre d'affaires encaissé</p>
                        </div>
                    </div>
                    {!data ? (
                        <div className="stat-skel" />
                    ) : data.maillots.length === 0 ? (
                        <p className="card-sub">Aucune vente enregistrée pour le moment.</p>
                    ) : (
                        data.maillots.map((m, i) => (
                            <div className="lead" key={m.titre}>
                                <span className="lead-rank">{String(i + 1).padStart(2, '0')}</span>
                                <span className="jersey"><IconShirt /></span>
                                <div className="lead-body">
                                    <div className="lead-top">
                                        <span className="lead-name">{m.titre}</span>
                                        <span className="lead-ca">{euros.format(m.caCentimes / 100)}</span>
                                    </div>
                                    <div className="lead-bar"><span style={{ width: `${(m.caCentimes / maxMaillot) * 100}%` }} /></div>
                                    <div className="lead-sub">{m.unites} vendu{m.unites > 1 ? 's' : ''}</div>
                                </div>
                            </div>
                        ))
                    )}
                </div>

                <div className="stack">
                    <div className="card">
                        <div className="card-head"><div><h2 className="card-title">Tailles commandées</h2><p className="card-sub">Utile pour vos réassorts</p></div></div>
                        {!data ? (
                            <div className="stat-skel" style={{ height: 120 }} />
                        ) : data.tailles.length === 0 ? (
                            <p className="card-sub">Pas encore de données.</p>
                        ) : (
                            <div className="size-bars">
                                {data.tailles.map((t) => {
                                    const pct = Math.round((t.unites / totalTailles) * 100);
                                    return (
                                        <div className="size-bar" key={t.taille}>
                                            <span className="size-pct">{pct} %</span>
                                            <div className="size-col"><span style={{ height: `${Math.max(4, pct)}%` }} /></div>
                                            <span className="size-lbl">{t.taille}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="card">
                        <div className="card-head"><div><h2 className="card-title">Commandes par statut</h2><p className="card-sub">{data ? `${data.totalCommandes} au total` : ''}</p></div></div>
                        {!data ? (
                            <div className="stat-skel" style={{ height: 120 }} />
                        ) : (
                            data.statuts.map((s) => {
                                const pct = data.totalCommandes > 0 ? Math.round((s.n / data.totalCommandes) * 100) : 0;
                                return (
                                    <div className="dist" key={s.statut}>
                                        <div className="dist-top">
                                            <span className={`status-badge order-${s.statut.toLowerCase()}`}>{libelleStatut[s.statut]}</span>
                                            <span className="dist-val">{s.n} · {pct} %</span>
                                        </div>
                                        <div className="lead-bar"><span className={`fill-${s.statut.toLowerCase()}`} style={{ width: `${pct}%` }} /></div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </>
    );
}

/** Barres verticales (revenu par période). */
function BarChart({ serie }: { serie: { label: string; montant: number }[] }) {
    const max = Math.max(1, ...serie.map((p) => p.montant));
    const best = useMemo(() => serie.reduce((a, b) => (b.montant > a.montant ? b : a), serie[0]), [serie]);
    if (serie.every((p) => p.montant === 0)) {
        return <p className="card-sub" style={{ padding: '36px 0', textAlign: 'center' }}>Aucune vente encaissée sur la période.</p>;
    }
    return (
        <div className="bars">
            {serie.map((p) => (
                <div className="bar" key={p.label} title={`${p.label} : ${euros.format(p.montant / 100)}`}>
                    <div className="bar-col">
                        <span className={p.label === best.label ? 'bar-fill best' : 'bar-fill'} style={{ height: `${Math.max(2, (p.montant / max) * 100)}%` }} />
                    </div>
                    <span className="bar-lbl">{p.label}</span>
                </div>
            ))}
        </div>
    );
}

function agregerLignes(commandes: Commande[]): Pick<Donnees, 'maillots' | 'tailles'> {
    const parMaillot = new Map<string, Maillot>();
    const parTaille = new Map<string, number>();
    for (const c of commandes) {
        if (c.statut === 'ANNULEE') continue;
        for (const l of c.lignes) {
            if (l.statut !== 'ACTIVE') continue;
            const m = parMaillot.get(l.titreProduit) ?? { titre: l.titreProduit, unites: 0, caCentimes: 0 };
            m.unites += l.quantite;
            m.caCentimes += Math.round(l.totalTtc * 100);
            parMaillot.set(l.titreProduit, m);
            if (l.taille) parTaille.set(l.taille, (parTaille.get(l.taille) ?? 0) + l.quantite);
        }
    }
    const maillots = [...parMaillot.values()].sort((a, b) => b.caCentimes - a.caCentimes).slice(0, 8);
    const ordre = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
    const tailles = [...parTaille.entries()]
        .map(([taille, unites]) => ({ taille, unites }))
        .sort((a, b) => ordre.indexOf(a.taille) - ordre.indexOf(b.taille));
    return { maillots, tailles };
}

function agregerRevenu(paiements: Paiement[]): Pick<Donnees, 'serie12' | 'serie30' | 'caTotalCentimes' | 'meilleur'> {
    const now = new Date();

    // 12 mois glissants
    const mois = new Map<string, number>();
    const labels12: { cle: string; label: string }[] = [];
    for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const cle = `${d.getFullYear()}-${d.getMonth()}`;
        mois.set(cle, 0);
        labels12.push({ cle, label: MOIS[d.getMonth()] });
    }

    // 30 jours glissants
    const debut30 = new Date();
    debut30.setHours(0, 0, 0, 0);
    debut30.setDate(debut30.getDate() - 29);
    const jours = new Map<string, number>();
    for (let i = 0; i < 30; i++) {
        const d = new Date(debut30);
        d.setDate(debut30.getDate() + i);
        jours.set(d.toISOString().slice(0, 10), 0);
    }

    let caTotalCentimes = 0;
    for (const p of paiements) {
        if (p.statut !== 'REUSSI' && p.statut !== 'REMBOURSE') continue;
        const net = p.montantCentimes - (p.montantRembourseCentimes ?? 0);
        const d = new Date(p.dateCreation);
        const cleM = `${d.getFullYear()}-${d.getMonth()}`;
        if (mois.has(cleM)) {
            mois.set(cleM, mois.get(cleM)! + net);
            caTotalCentimes += net;
        }
        const cleJ = d.toISOString().slice(0, 10);
        if (jours.has(cleJ)) jours.set(cleJ, jours.get(cleJ)! + net);
    }

    const serie12 = labels12.map(({ cle, label }) => ({ label, montant: mois.get(cle) ?? 0 }));
    const serie30 = [...jours.entries()].map(([cle, montant]) => ({
        label: new Date(cle).toLocaleDateString('fr-FR', { day: 'numeric' }),
        montant,
    }));
    const meilleur = serie12.reduce<{ label: string; montant: number } | null>(
        (best, m) => (best && best.montant >= m.montant ? best : m),
        null,
    );
    return { serie12, serie30, caTotalCentimes, meilleur: meilleur && meilleur.montant > 0 ? meilleur : null };
}

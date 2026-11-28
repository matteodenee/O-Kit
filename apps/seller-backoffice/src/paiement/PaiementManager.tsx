import { type FormEvent, useCallback, useEffect, useState } from 'react';

import type { CatalogueRequest } from '../api/catalogue';
import {
    formatCentimes,
    libelleStatutPaiement,
    listerPaiements,
    type Paiement,
    rembourser,
} from '../api/paiement';

const RAFRAICHISSEMENT_MS = 30_000;

function formatDate(iso: string) {
    try {
        return new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso));
    } catch {
        return iso;
    }
}

/** Montant encore remboursable (en centimes). */
function restantCentimes(p: Paiement) {
    return p.montantCentimes - p.montantRembourseCentimes;
}

export default function PaiementManager({ request }: { request: CatalogueRequest }) {
    const [paiements, setPaiements] = useState<Paiement[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [succes, setSucces] = useState<string | null>(null);

    // Remboursement en cours de saisie : id du paiement -> montant (euros, texte).
    const [rembID, setRembID] = useState<number | null>(null);
    const [montant, setMontant] = useState('');
    const [busy, setBusy] = useState(false);

    const charger = useCallback(() => {
        listerPaiements(request)
            .then((liste) => {
                setPaiements([...liste].sort((a, b) => b.idPaiement - a.idPaiement));
                setError(null);
            })
            .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Paiements indisponibles.'))
            .finally(() => setLoading(false));
    }, [request]);

    useEffect(() => {
        charger();
        const t = window.setInterval(charger, RAFRAICHISSEMENT_MS);
        return () => window.clearInterval(t);
    }, [charger]);

    function ouvrirRemboursement(p: Paiement) {
        setRembID(p.idPaiement);
        setMontant((restantCentimes(p) / 100).toFixed(2));
        setSucces(null);
        setError(null);
    }

    async function soumettreRemboursement(p: Paiement, event: FormEvent) {
        event.preventDefault();
        const valeur = Number(montant.replace(',', '.'));
        if (!p.paymentIntentId || !Number.isFinite(valeur) || valeur <= 0) {
            setError('Montant de remboursement invalide.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await rembourser(request, p.paymentIntentId, valeur);
            setSucces(`Remboursement de ${valeur.toFixed(2)} € effectué (commande #${p.idCommande}).`);
            setRembID(null);
            charger();
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Le remboursement a échoué.');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="catalogue-page">
            <header className="catalogue-header">
                <div>
                    <p className="eyebrow">PAIEMENTS</p>
                    <h1>Paiements &amp; remboursements</h1>
                    <p>Suis les règlements des commandes et déclenche des remboursements.</p>
                </div>
                <button className="secondary-action" type="button" onClick={charger}>
                    Rafraîchir
                </button>
            </header>

            {error ? <p className="alert error" role="alert">{error}</p> : null}
            {succes ? <p className="alert success" role="status">{succes}</p> : null}

            {loading ? (
                <div className="catalogue-state">
                    <div className="loader" />
                    <p>Chargement des paiements…</p>
                </div>
            ) : paiements.length === 0 ? (
                <div className="catalogue-state">
                    <p>Aucun paiement pour le moment.</p>
                </div>
            ) : (
                <div className="table-scroll">
                    <table className="product-table">
                        <thead>
                            <tr>
                                <th>Commande</th>
                                <th>Montant</th>
                                <th>Statut</th>
                                <th>Remboursé</th>
                                <th>Transaction</th>
                                <th>Date</th>
                                <th />
                            </tr>
                        </thead>
                        <tbody>
                            {paiements.map((p) => {
                                const remboursable = p.statut === 'REUSSI' && restantCentimes(p) > 0;
                                return (
                                    <tr key={p.idPaiement}>
                                        <td>#{p.idCommande}</td>
                                        <td>{formatCentimes(p.montantCentimes)}</td>
                                        <td>{libelleStatutPaiement[p.statut]}</td>
                                        <td>{p.montantRembourseCentimes > 0 ? formatCentimes(p.montantRembourseCentimes) : '—'}</td>
                                        <td><code>{p.paymentIntentId ?? '—'}</code></td>
                                        <td>{formatDate(p.dateCreation)}</td>
                                        <td>
                                            {rembID === p.idPaiement ? (
                                                <form className="order-actions" onSubmit={(e) => void soumettreRemboursement(p, e)}>
                                                    <input
                                                        aria-label="Montant à rembourser en euros"
                                                        type="number"
                                                        step="0.01"
                                                        min="0.01"
                                                        max={(restantCentimes(p) / 100).toFixed(2)}
                                                        value={montant}
                                                        onChange={(e) => setMontant(e.target.value)}
                                                        style={{ width: 90 }}
                                                    />
                                                    <button className="compact-button" type="submit" disabled={busy}>
                                                        {busy ? '…' : 'Valider'}
                                                    </button>
                                                    <button className="secondary-action" type="button" onClick={() => setRembID(null)}>
                                                        Annuler
                                                    </button>
                                                </form>
                                            ) : remboursable ? (
                                                <button className="compact-button" type="button" onClick={() => ouvrirRemboursement(p)}>
                                                    Rembourser
                                                </button>
                                            ) : null}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}

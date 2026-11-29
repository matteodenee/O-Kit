import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getPanier } from '../api/commande';
import { listWishlist } from '../api/wishlist';
import { useAuth } from '../auth/AuthProvider';

type BadgesValue = {
  cartCount: number;
  wishlistCount: number;
  refreshCart: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  refreshAll: () => Promise<void>;
  setCartCount: (updater: number | ((current: number) => number)) => void;
  setWishlistCount: (updater: number | ((current: number) => number)) => void;
};

const BadgesContext = createContext<BadgesValue | null>(null);

/**
 * Compteurs globaux panier / wishlist, partagés par tous les écrans : les badges
 * de la barre d'onglets restent visibles et à jour quel que soit l'écran affiché.
 */
export function BadgesProvider({ children }: { children: ReactNode }) {
  const { accessToken, authenticatedFetch, isReady } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [wishlistCount, setWishlistCount] = useState(0);

  const refreshCart = useCallback(async () => {
    // Promise.resolve() : évite tout setState synchrone lorsqu'appelé depuis un effet.
    await Promise.resolve();
    if (!accessToken) {
      setCartCount(0);
      return;
    }
    try {
      const panier = await getPanier(authenticatedFetch);
      setCartCount(panier.lignes.reduce((total, ligne) => total + ligne.quantite, 0));
    } catch {
      // on garde la dernière valeur connue en cas d'indisponibilité
    }
  }, [accessToken, authenticatedFetch]);

  const refreshWishlist = useCallback(async () => {
    await Promise.resolve();
    if (!accessToken) {
      setWishlistCount(0);
      return;
    }
    try {
      const wishlist = await listWishlist(authenticatedFetch);
      setWishlistCount(wishlist.length);
    } catch {
      // idem : valeur conservée
    }
  }, [accessToken, authenticatedFetch]);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshCart(), refreshWishlist()]);
  }, [refreshCart, refreshWishlist]);

  useEffect(() => {
    if (!isReady) return;
    // Chargement initial des compteurs au montage / à la connexion (fetch asynchrone).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshAll();
  }, [isReady, accessToken, refreshAll]);

  const value = useMemo<BadgesValue>(
    () => ({ cartCount, wishlistCount, refreshCart, refreshWishlist, refreshAll, setCartCount, setWishlistCount }),
    [cartCount, wishlistCount, refreshCart, refreshWishlist, refreshAll],
  );

  return <BadgesContext.Provider value={value}>{children}</BadgesContext.Provider>;
}

export function useBadges(): BadgesValue {
  const ctx = useContext(BadgesContext);
  if (!ctx) {
    throw new Error('useBadges doit être utilisé dans un BadgesProvider');
  }
  return ctx;
}

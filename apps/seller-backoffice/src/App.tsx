import { useCallback, useEffect, useState } from 'react';

import type { CatalogueRequest } from './api/catalogue';
import { getUnreadCount } from './api/stock';
import { applicationUrl, isExclusiveSeller, keycloak } from './auth/keycloak';
import CatalogueManager from './catalogue/CatalogueManager';
import CommandeManager from './commande/CommandeManager';
import OverviewManager from './overview/OverviewManager';
import PaiementManager from './paiement/PaiementManager';
import StatistiquesManager from './statistiques/StatistiquesManager';
import StockManager from './stock/StockManager';
import NotificationBell from './stock/NotificationBell';
import {
  IconBoxes,
  IconCard,
  IconChart,
  IconDashboard,
  IconLock,
  IconLogout,
  IconMoon,
  IconOrders,
  IconPhone,
  IconShield,
  IconShirt,
  IconSun,
} from './ui/icons';
import './styles.css';

const apiUrl = (
  import.meta.env.VITE_API_URL ?? 'https://dams5-07.students.polytech.lange.xyz'
).replace(/\/$/, '');

type Section = 'overview' | 'catalogue' | 'stock' | 'commandes' | 'paiements' | 'statistiques';
type Theme = 'light' | 'dark';

type TokenIdentity = {
  email?: string;
  name?: string;
  preferred_username?: string;
};

type AuthenticationState = {
  authenticated: boolean;
  authorized: boolean;
  error: string | null;
  identity: TokenIdentity | null;
  loading: boolean;
};

const initialState: AuthenticationState = {
  authenticated: false,
  authorized: false,
  error: null,
  identity: null,
  loading: true,
};

const NAV: { groupe: string; items: { id: Section; libelle: string; icone: typeof IconDashboard; badge?: boolean }[] }[] = [
  {
    groupe: 'Boutique',
    items: [
      { id: 'overview', libelle: 'Vue d’ensemble', icone: IconDashboard },
      { id: 'commandes', libelle: 'Commandes', icone: IconOrders },
      { id: 'catalogue', libelle: 'Maillots', icone: IconShirt },
      { id: 'stock', libelle: 'Stocks', icone: IconBoxes, badge: true },
    ],
  },
  {
    groupe: 'Croissance',
    items: [{ id: 'statistiques', libelle: 'Statistiques', icone: IconChart }],
  },
  {
    groupe: 'Finances',
    items: [{ id: 'paiements', libelle: 'Paiements', icone: IconCard }],
  },
];

const TITRES: Record<Section, string> = {
  overview: 'Vue d’ensemble',
  catalogue: 'Maillots',
  stock: 'Stocks',
  commandes: 'Commandes',
  statistiques: 'Statistiques',
  paiements: 'Paiements',
};

function currentAuthenticationState(): AuthenticationState {
  return {
    authenticated: Boolean(keycloak.authenticated),
    authorized: Boolean(keycloak.authenticated && isExclusiveSeller()),
    error: null,
    identity: (keycloak.tokenParsed as TokenIdentity | undefined) ?? null,
    loading: false,
  };
}

function initiales(nom: string) {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((mot) => mot.charAt(0).toUpperCase())
    .join('') || 'OK';
}

export default function App() {
  const [authentication, setAuthentication] = useState<AuthenticationState>(initialState);
  const [activeSection, setActiveSection] = useState<Section>('overview');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('okit-theme') as Theme) ?? 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('okit-theme', theme);
  }, [theme]);

  const synchronizeAuthentication = useCallback(() => {
    setAuthentication(currentAuthenticationState());
  }, []);

  const expireSession = useCallback(() => {
    keycloak.clearToken();
    setAuthentication({
      ...initialState,
      error: 'La session vendeur a expiré. Reconnecte-toi.',
      loading: false,
    });
  }, []);

  useEffect(() => {
    let active = true;
    let refreshTimer: number | undefined;

    keycloak
      .init({
        checkLoginIframe: false,
        onLoad: 'check-sso',
        pkceMethod: 'S256',
      })
      .then(() => {
        if (!active) return;
        synchronizeAuthentication();
        refreshTimer = window.setInterval(async () => {
          if (!keycloak.authenticated) return;
          try {
            const refreshed = await keycloak.updateToken(30);
            if (refreshed && active) synchronizeAuthentication();
          } catch {
            if (active) expireSession();
          }
        }, 20_000);
      })
      .catch(() => {
        if (active) {
          setAuthentication({
            ...initialState,
            error: "Le service d'authentification est indisponible.",
            loading: false,
          });
        }
      });

    return () => {
      active = false;
      if (refreshTimer) window.clearInterval(refreshTimer);
    };
  }, [expireSession, synchronizeAuthentication]);

  const login = () =>
    keycloak.login({ redirectUri: applicationUrl() }).catch(() => {
      setAuthentication((current) => ({
        ...current,
        error: 'La connexion au backoffice a échoué.',
      }));
    });

  const logout = () =>
    keycloak.logout({ redirectUri: applicationUrl() }).catch(() => {
      keycloak.clearToken();
      setAuthentication({ ...initialState, loading: false });
    });

  const catalogueRequest = useCallback<CatalogueRequest>(
    async (path, init = {}) => {
      try {
        await keycloak.updateToken(30);
      } catch {
        expireSession();
        throw new Error('La session vendeur a expiré. Reconnecte-toi.');
      }

      if (!keycloak.token || !isExclusiveSeller()) {
        throw new Error('Le compte connecté ne possède pas l’autorisation vendeur requise.');
      }

      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${keycloak.token}`);
      return fetch(`${apiUrl}${path}`, { ...init, headers });
    },
    [expireSession],
  );

  // Polling des notifications de stock (compteur du badge Stocks)
  useEffect(() => {
    if (!authentication.authorized) return;

    getUnreadCount(catalogueRequest).then(setUnreadCount).catch(console.error);
    const interval = window.setInterval(() => {
      getUnreadCount(catalogueRequest).then(setUnreadCount).catch(console.error);
    }, 30_000);

    return () => window.clearInterval(interval);
  }, [authentication.authorized, catalogueRequest]);

  if (authentication.loading) {
    return (
      <main className="centered-page" aria-busy="true">
        <div className="loader" />
        <p>Ouverture de l’espace vendeur…</p>
      </main>
    );
  }

  if (!authentication.authenticated) {
    return (
      <main className="auth">
        <div className="auth-word" aria-hidden="true">O’kit</div>
        <div className="auth-card" aria-labelledby="login-title">
          <span className="brand-logo lg">O’</span>
          <p className="eyebrow">Espace vendeur</p>
          <h1 id="login-title">Bienvenue sur O’kit</h1>
          <p className="auth-sub">
            Le backoffice réservé aux employés. Connectez-vous avec votre compte vendeur pour gérer les commandes, les
            maillots, les stocks et les paiements.
          </p>
          {authentication.error && (
            <p className="alert error" role="alert">{authentication.error}</p>
          )}
          <button className="primary-action auth-btn" type="button" onClick={login}>
            <IconShield /> Se connecter avec Keycloak
          </button>
          <div className="auth-notes">
            <span><IconLock /> Connexion chiffrée (PKCE)</span>
            <span>Compte créé par un administrateur</span>
          </div>
          <p className="fine-print">Réservé aux comptes portant directement le rôle SELLER.</p>
        </div>
        <div className="auth-chips">
          <span className="auth-chip"><IconOrders /> Commandes en temps réel</span>
          <span className="auth-chip"><IconChart /> Ventes & statistiques</span>
          <span className="auth-chip"><IconShield /> Accès sécurisé Keycloak</span>
        </div>
        <p className="auth-foot">O’kit · Espace vendeur</p>
      </main>
    );
  }

  if (!authentication.authorized) {
    return (
      <main className="auth">
        <div className="auth-card">
          <span className="brand-logo lg danger">!</span>
          <p className="eyebrow">Accès refusé</p>
          <h1>Ce compte n’est pas vendeur</h1>
          <p className="auth-sub">
            Le backoffice est réservé aux employés portant directement le rôle SELLER. Avec un compte BUYER, utilisez
            l’application acheteur O’kit.
          </p>
          <button className="secondary-action auth-btn" type="button" onClick={logout}>
            <IconLogout /> Se déconnecter
          </button>
        </div>
        <p className="auth-foot">O’kit · Espace vendeur</p>
      </main>
    );
  }

  const displayName =
    authentication.identity?.name ?? authentication.identity?.preferred_username ?? 'Employé O’kit';

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-logo">O’</span>
          <div>
            <div className="brand-name">O’kit</div>
            <div className="brand-sub">Espace vendeur</div>
          </div>
        </div>

        <nav aria-label="Navigation vendeur">
          {NAV.map((groupe) => (
            <div key={groupe.groupe}>
              <p className="nav-group">{groupe.groupe}</p>
              {groupe.items.map(({ id, libelle, icone: Icone, badge }) => (
                <button
                  key={id}
                  type="button"
                  className={activeSection === id ? 'nav-item active' : 'nav-item'}
                  onClick={() => setActiveSection(id)}
                  aria-current={activeSection === id ? 'page' : undefined}
                >
                  <Icone />
                  {libelle}
                  {badge && unreadCount > 0 ? <span className="nav-badge">{unreadCount}</span> : null}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-card">
            <IconPhone />
            <span>Vos clients commandent depuis l’application mobile O’kit.</span>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">{TITRES[activeSection]}</div>
          <div className="topbar-right">
            <button
              className="icon-btn"
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              title={theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            >
              {theme === 'dark' ? <IconSun /> : <IconMoon />}
            </button>
            <NotificationBell request={catalogueRequest} />
            <button className="icon-btn" type="button" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter">
              <IconLogout />
            </button>
            <div className="user">
              <span className="avatar">{initiales(displayName)}</span>
              <div>
                <div className="user-name">{displayName}</div>
                <div className="user-role">Vendeur</div>
              </div>
            </div>
          </div>
        </header>

        <main className="content" id={activeSection} aria-label={TITRES[activeSection]}>
          {activeSection === 'overview' ? (
            <OverviewManager request={catalogueRequest} onNavigate={setActiveSection} />
          ) : activeSection === 'catalogue' ? (
            <CatalogueManager request={catalogueRequest} />
          ) : activeSection === 'stock' ? (
            <StockManager request={catalogueRequest} />
          ) : activeSection === 'commandes' ? (
            <CommandeManager request={catalogueRequest} />
          ) : activeSection === 'statistiques' ? (
            <StatistiquesManager request={catalogueRequest} />
          ) : (
            <PaiementManager request={catalogueRequest} />
          )}
        </main>
      </div>
    </div>
  );
}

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
  IconSettings,
  IconShield,
  IconShirt,
  IconSun,
} from './ui/icons';
import './styles.css';

const apiUrl = (
  import.meta.env.VITE_API_URL ?? 'https://dams5-07.students.polytech.lange.xyz'
).replace(/\/$/, '');
const brandLogoUrl = `${import.meta.env.BASE_URL}okit-logo.png`;

type Section = 'overview' | 'catalogue' | 'stock' | 'commandes' | 'paiements' | 'statistiques';
type Theme = 'light' | 'dark' | 'system';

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
      { id: 'overview', libelle: 'Tableau de bord', icone: IconDashboard },
      { id: 'commandes', libelle: 'Commandes', icone: IconOrders },
      { id: 'catalogue', libelle: 'Catalogue', icone: IconShirt },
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

function storedTheme(): Theme {
  const savedTheme = localStorage.getItem('okit-theme');
  return savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system' ? savedTheme : 'light';
}

export default function App() {
  const [authentication, setAuthentication] = useState<AuthenticationState>(initialState);
  const [activeSection, setActiveSection] = useState<Section>('overview');
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [theme, setTheme] = useState<Theme>(storedTheme);

  useEffect(() => {
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const resolvedTheme = theme === 'system' ? (systemTheme.matches ? 'dark' : 'light') : theme;
      document.documentElement.dataset.theme = resolvedTheme;
    };

    applyTheme();
    localStorage.setItem('okit-theme', theme);
    if (theme !== 'system') return;

    systemTheme.addEventListener('change', applyTheme);
    return () => systemTheme.removeEventListener('change', applyTheme);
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
        <div className="auth-card" aria-labelledby="login-title">
          <img className="brand-logo-image brand-logo-auth" src={brandLogoUrl} alt="O’kit" />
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

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-head">
          <div className="brand">
            <img className="brand-logo-image" src={brandLogoUrl} alt="O’kit" />
            <div>
              <div className="brand-sub">Espace vendeur</div>
            </div>
          </div>
          <div className="sidebar-actions">
            <NotificationBell request={catalogueRequest} />
            <details className="settings">
              <summary className="icon-btn settings-trigger" aria-label="Ouvrir les paramètres" title="Paramètres">
                <IconSettings />
              </summary>
              <div className="settings-menu">
                <strong>Paramètres</strong>
                <div className="settings-section" aria-labelledby="appearance-title">
                  <span className="settings-label" id="appearance-title">Apparence</span>
                  <div className="settings-options">
                    <button className={theme === 'light' ? 'active' : ''} type="button" onClick={() => setTheme('light')} aria-pressed={theme === 'light'}>
                      <IconSun /> Clair
                    </button>
                    <button className={theme === 'dark' ? 'active' : ''} type="button" onClick={() => setTheme('dark')} aria-pressed={theme === 'dark'}>
                      <IconMoon /> Sombre
                    </button>
                    <button className={theme === 'system' ? 'active' : ''} type="button" onClick={() => setTheme('system')} aria-pressed={theme === 'system'}>
                      <IconSettings /> Système
                    </button>
                  </div>
                </div>
                <button className="settings-logout" type="button" onClick={logout}>
                  <IconLogout /> Se déconnecter
                </button>
              </div>
            </details>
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

      </aside>

      <div className="main">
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

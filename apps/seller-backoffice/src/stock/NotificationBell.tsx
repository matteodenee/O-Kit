import { useCallback, useEffect, useState } from 'react';
import type { CatalogueRequest } from '../api/catalogue';
import { IconBell } from '../ui/icons';
import {
    getUnreadCount,
    listNotifications,
    markNotificationRead,
    type NotificationDto,
} from '../api/stock';

const POLL_MS = 30_000;

export default function NotificationBell({ request }: { request: CatalogueRequest }) {
    const [count, setCount] = useState(0);
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState<NotificationDto[]>([]);
    const [error, setError] = useState<string | null>(null);

    const refreshCount = useCallback(async () => {
        try {
            setCount(await getUnreadCount(request));
        } catch {
            /* échec silencieux : le prochain polling réessaiera */
        }
    }, [request]);

    const loadItems = useCallback(async () => {
        try {
            setItems(await listNotifications(request, false));
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Notifications indisponibles.');
        }
    }, [request]);

    // Polling du compteur, en pause quand l'onglet est caché
    useEffect(() => {
        void refreshCount();
        const timer = window.setInterval(() => {
            if (!document.hidden) void refreshCount();
        }, POLL_MS);
        const onChange = () => { void refreshCount(); if (open) void loadItems(); };
        window.addEventListener('stock:changed', onChange);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('stock:changed', onChange);
        };
    }, [refreshCount, loadItems, open]);

    const toggle = () => {
        const next = !open;
        setOpen(next);
        if (next) void loadItems();
    };

    const read = async (n: NotificationDto) => {
        if (n.read) return;
        try {
            await markNotificationRead(request, n.id);
            setItems((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
            await refreshCount(); // le compteur vient du serveur, pas d'un décrément local
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Impossible de marquer comme lue.');
        }
    };

    const readAll = async () => {
        const unread = items.filter((n) => !n.read);
        try {
            await Promise.all(unread.map((n) => markNotificationRead(request, n.id)));
            setItems((list) => list.map((x) => ({ ...x, read: true })));
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Échec.');
        }
        await refreshCount();
    };

    return (
        <div className="notif">
            <button className="icon-btn" type="button" onClick={toggle} aria-label={`Notifications, ${count} non lues`}>
                <IconBell />
                {count > 0 ? <span className="dot">{count > 9 ? '9+' : count}</span> : null}
            </button>
            {open ? (
                <div className="notif-panel" role="dialog" aria-label="Notifications">
                    <div className="notif-head">
                        <strong>Notifications</strong>
                        {items.some((n) => !n.read) ? (
                            <button className="inline-link" type="button" onClick={readAll}>Tout marquer comme lu</button>
                        ) : null}
                    </div>
                    {error ? <p className="alert error" role="alert">{error}</p> : null}
                    {items.length === 0 ? (
                        <p className="notif-empty">Aucune notification.</p>
                    ) : (
                        <ul className="notif-list">
                            {items.map((n) => (
                                <li key={n.id}>
                                    <button
                                        type="button"
                                        className={n.read ? 'notif-item' : 'notif-item unread'}
                                        onClick={() => read(n)}
                                    >
                                        <span>{n.message}</span>
                                        <small>{new Date(n.createdAt).toLocaleString('fr-FR')}</small>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            ) : null}
        </div>
    );
}
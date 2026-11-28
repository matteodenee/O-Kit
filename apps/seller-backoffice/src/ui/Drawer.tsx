import { type ReactNode, useEffect } from 'react';

/** Panneau latéral droit (overlay sombre + glissement). Clic sur le fond ou Échap = fermer. */
export function Drawer({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    return (
        <div className="drawer-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
            <aside className="drawer" role="dialog" aria-modal="true" aria-label={label}>
                {children}
            </aside>
        </div>
    );
}

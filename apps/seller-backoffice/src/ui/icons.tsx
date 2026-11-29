import type { SVGProps } from 'react';

/** Icônes au trait (style lucide), héritant de currentColor. */
function Svg(props: SVGProps<SVGSVGElement>) {
    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            {...props}
        />
    );
}

export const IconDashboard = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></Svg>
);
export const IconOrders = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" /><path d="M3 6h18" /><path d="M16 10a4 4 0 0 1-8 0" /></Svg>
);
export const IconShirt = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M20.4 5.6 16 4a4 4 0 0 1-8 0L3.6 5.6a1 1 0 0 0-.6 1.3L4.6 11 7 10v9a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-9l2.4 1 1.6-4.1a1 1 0 0 0-.6-1.3Z" /></Svg>
);
export const IconBoxes = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 1.03 1.75l3 1.65a2 2 0 0 0 1.94 0L10 20v-5l-5-2.77Z" /><path d="m7 16.5-4.74-2.85" /><path d="M17 16.5 22 14l-5-2.77" /><path d="M22 14.63a2 2 0 0 0-.97-1.71L17 11l-3.03 1.92a2 2 0 0 0 0 3.42L17 18l3.97-2.25A2 2 0 0 0 22 14.63Z" /><path d="M12 8 7.26 5.15a2 2 0 0 0-1.94 0L2.26 6.92A2 2 0 0 0 2 8.63" /><path d="m12 8 4.74-2.85a2 2 0 0 1 1.94 0l3.06 1.77" /><path d="M12 13.5 12 8" /></Svg>
);
export const IconCard = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></Svg>
);
export const IconUsers = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></Svg>
);
export const IconTag = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.2 8.2a2 2 0 0 0 2.8 0l6.4-6.4a2 2 0 0 0 0-2.8Z" /><circle cx="7.5" cy="7.5" r="1.3" /></Svg>
);
export const IconChart = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M3 3v16a2 2 0 0 0 2 2h16" /><rect x="7" y="12" width="3" height="5" rx="1" /><rect x="12" y="8" width="3" height="9" rx="1" /><rect x="17" y="5" width="3" height="12" rx="1" /></Svg>
);
export const IconSettings = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" /><circle cx="12" cy="12" r="3" /></Svg>
);
export const IconSearch = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></Svg>
);
export const IconBell = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></Svg>
);
export const IconMoon = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></Svg>
);
export const IconSun = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M5 5l1.5 1.5M17.5 17.5 19 19M2 12h2M20 12h2M5 19l1.5-1.5M17.5 6.5 19 5" /></Svg>
);
export const IconChevron = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="m9 18 6-6-6-6" /></Svg>
);
export const IconUp = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M7 17 17 7" /><path d="M8 7h9v9" /></Svg>
);
export const IconDown = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M7 7 17 17" /><path d="M17 8v9H8" /></Svg>
);
export const IconPackage = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="m7.5 4.27 9 5.15" /><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" /><path d="m3.3 7 8.7 5 8.7-5" /><path d="M12 22V12" /></Svg>
);
export const IconAlert = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /><path d="M12 9v4M12 17h.01" /></Svg>
);
export const IconDownload = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M7 10l5 5 5-5" /><path d="M12 15V3" /></Svg>
);
export const IconPhone = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></Svg>
);
export const IconMega = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="m3 11 18-5v12L3 14v-3Z" /><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" /></Svg>
);
export const IconShield = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></Svg>
);
export const IconLock = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></Svg>
);
export const IconLogout = (p: SVGProps<SVGSVGElement>) => (
    <Svg {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></Svg>
);

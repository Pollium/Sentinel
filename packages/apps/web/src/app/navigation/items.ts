import { Boxes, KeyRound, LayoutDashboard, Server, Users } from 'lucide-react';
import { SVGProps, ReactNode } from 'react';

export interface NavEntry{
    label: string;
    to: string;
    icon: (props: SVGProps<SVGSVGElement>) => ReactNode;
}

export interface NavSection{
    title: string;
    entries: NavEntry[];
}

const OVERVIEW: NavEntry = { label: 'Overview', to: '/overview', icon: LayoutDashboard };
const PROVIDERS: NavEntry = { label: 'Providers', to: '/providers', icon: Server };
const MODELS: NavEntry = { label: 'Models', to: '/models', icon: Boxes };
const KEYS: NavEntry = { label: 'API keys', to: '/keys', icon: KeyRound };
const OPERATORS: NavEntry = { label: 'Operators', to: '/operators', icon: Users };

export const NAV_ENTRIES: NavEntry[] = [OVERVIEW, PROVIDERS, MODELS, KEYS, OPERATORS];

export const NAV_MAIN: NavEntry[] = [OVERVIEW];

export const NAV_SECTIONS: NavSection[] = [
    { title: 'Gateway', entries: [PROVIDERS, MODELS] },
    { title: 'Access', entries: [KEYS, OPERATORS] }
];

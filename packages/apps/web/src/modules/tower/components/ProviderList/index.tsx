import ProviderFilter from '@/modules/tower/components/ProviderFilter';
import ProviderRow from '@/modules/tower/components/ProviderRow';
import ProviderVendorRow from '@/modules/tower/components/ProviderVendorRow';
import ListGroup from '@sentinel/ui/components/ListGroup';
import ListRow from '@sentinel/ui/components/ListRow';
import { PublicGatewayProvider } from '@sentinel/contracts/providers/domain';
import { GatewayShare } from '@sentinel/contracts/usage/domain';
import { ProviderListMode } from '@/modules/tower/contracts/provider-list';
import { KIND_LABEL, KINDS } from '@/modules/tower/utils/kinds';
import { isServingAt } from '@/modules/tower/utils/provider-look';
import { kindShare, vendorShare } from '@/modules/tower/utils/shares';
import { accountLabel, compareNames, hostOf, ProviderVendor, servingOf, vendorsOf } from '@/modules/tower/utils/vendors';
import { useEffect, useState } from 'react';

interface ProviderListProps{
    providers: PublicGatewayProvider[];
    shares: GatewayShare[];
    selectedId: string | undefined;
    selectedVendor: string | undefined;
    isAllSelected: boolean;
}

const ProviderList = ({ providers, shares, selectedId, selectedVendor, isAllSelected }: ProviderListProps) => {
    const [text, setText] = useState('');
    const [mode, setMode] = useState<ProviderListMode>('all');
    const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
    const now = Date.now();
    const query = text.trim().toLowerCase();
    const vendors = vendorsOf(providers);
    const stopped = providers.filter((provider) => !isServingAt(provider, now));
    const ownerKey = vendors.find((vendor) => vendor.key === selectedVendor || vendor.providers.some((provider) => provider.id === selectedId))?.key;

    useEffect(() => {
        if(ownerKey === undefined) return;
        setOpened((current) => current.has(ownerKey) ? current : new Set(current).add(ownerKey));
    }, [ownerKey]);

    const toggle = (key: string) => setOpened((current) => {
        const next = new Set(current);
        if(!next.delete(key)) next.add(key);

        return next;
    });

    const isMatch = (provider: PublicGatewayProvider): boolean =>
        query === '' || provider.name.toLowerCase().includes(query) || hostOf(provider).toLowerCase().includes(query);

    const rowOf = (provider: PublicGatewayProvider, vendor?: ProviderVendor) => (
        <ProviderRow
            key={provider.id}
            provider={provider}
            share={kindShare(provider, providers, shares)}
            isSelected={provider.id === selectedId}
            label={vendor === undefined ? undefined : accountLabel(vendor, provider)}
            isIndented={vendor !== undefined}
        />
    );

    const pinned = stopped.filter(isMatch).sort((a, b) => compareNames(a.name, b.name));
    const groups = mode === 'stopped' ? [] : KINDS.map((kind) => {
        const rows = vendors.filter((vendor) => vendor.kind === kind).flatMap((vendor) => {
            const hits = vendor.providers.filter(isMatch);
            if(hits.length === 0) return [];
            if(vendor.providers.length === 1) return [rowOf(hits[0])];

            const isOpen = query !== '' || opened.has(vendor.key);

            return [
                <ProviderVendorRow
                    key={vendor.key}
                    vendor={vendor}
                    serving={servingOf(vendor, now)}
                    share={vendorShare(vendor, providers, shares)}
                    isOpen={isOpen}
                    isSelected={vendor.key === selectedVendor}
                    onToggle={() => toggle(vendor.key)}
                />,
                ...(isOpen ? hits.map((provider) => rowOf(provider, vendor)) : [])
            ];
        });

        return { kind, total: providers.filter((provider) => provider.kind === kind).length, rows };
    }).filter((group) => group.rows.length > 0);

    return (
        <>
            <ProviderFilter text={text} onText={setText} mode={mode} onMode={setMode} stopped={stopped.length} />

            <div className='lg:hidden'>
                <ListRow to='/providers/all' label='All providers' isSelected={isAllSelected} />
            </div>

            {pinned.length === 0 ? null : (
                <ListGroup label='Not serving' total={pinned.length} tone={null}>
                    {pinned.map((provider) => rowOf(provider))}
                </ListGroup>
            )}

            {groups.map((group) => (
                <ListGroup key={group.kind} label={KIND_LABEL[group.kind]} total={group.total} tone={null}>
                    {group.rows}
                </ListGroup>
            ))}

            {pinned.length === 0 && groups.length === 0 ? (
                <p className='px-6 py-8 text-[0.8125rem] text-muted'>
                    {query === '' ? 'Every provider is serving.' : `No provider matches “${text.trim()}”.`}
                </p>
            ) : null}
        </>
    );
};

export default ProviderList;

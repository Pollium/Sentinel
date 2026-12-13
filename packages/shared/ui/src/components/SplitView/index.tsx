import { ReactNode } from 'react';

interface SplitViewProps{
    list: ReactNode;
    detail: ReactNode;
    isDetailFirst: boolean;
}

const SplitView = ({ list, detail, isDetailFirst }: SplitViewProps) => (
    <div className='flex min-h-0 flex-1'>
        <section className={`${isDetailFirst ? 'hidden lg:flex' : 'flex'} min-w-0 flex-1 flex-col overflow-y-auto pb-24 lg:pb-0`}>
            {list}
        </section>
        {isDetailFirst ? (
            <section className='min-w-0 flex-1 overflow-y-auto border-line px-5 pb-24 pt-5 lg:w-[26rem] lg:flex-none lg:border-l lg:pb-8'>
                {detail}
            </section>
        ) : null}
    </div>
);

export default SplitView;

import { StatusTone } from '../../contracts/status';
import { TONE_TEXT } from '../../utils/format/tone-text';
import { count } from '../../utils/format/format-metrics';
import { ReactNode } from 'react';

interface ListGroupProps{
    label: string;
    total: number;
    tone: StatusTone | null;
    children: ReactNode;
}

const ListGroup = ({ label, total, tone, children }: ListGroupProps) => (
    <section className='flex flex-col'>
        <h2 className={`flex h-9 shrink-0 items-center gap-2 border-b border-line bg-band px-6 text-[0.8125rem] font-medium ${tone === null ? 'text-foreground' : TONE_TEXT[tone]}`}>
            {label}
            <span className='font-normal tabular-nums text-faint'>{count(total)}</span>
        </h2>
        {children}
    </section>
);

export default ListGroup;

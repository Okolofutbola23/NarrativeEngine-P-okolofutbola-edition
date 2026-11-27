import { useRef } from 'react';

function parseKeywords(raw: string): string[] {
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function formatKeywords(keywords: string[]): string {
    return keywords.join(', ');
}

function sameKeywords(a: string[], b: string[]): boolean {
    return a.length === b.length && a.every((k, i) => k === b[i]);
}

/**
 * Uncontrolled comma-separated tags editor.
 *
 * The raw text lives in the DOM and is only parsed on blur or Enter, so a
 * half-typed comma never round-trips through `join`/`split` and get stripped.
 * Set `multiline` to render a textarea (World Engine who/where/why/what).
 */
export function KeywordsInput({
    value,
    syncKey,
    onCommit,
    className,
    placeholder,
    multiline = false,
    rows,
}: {
    value: string[];
    syncKey: string;
    onCommit: (next: string[]) => void;
    className?: string;
    placeholder?: string;
    multiline?: boolean;
    rows?: number;
}) {
    const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
    const focused = useRef(false);

    const commit = () => {
        focused.current = false;
        const raw = inputRef.current?.value ?? formatKeywords(value);
        const next = parseKeywords(raw);
        if (sameKeywords(next, value)) return;
        onCommit(next);
    };

    const shared = {
        ref: inputRef as never,
        defaultValue: formatKeywords(value),
        className,
        placeholder,
        onFocus: () => { focused.current = true; },
        onBlur: commit,
    };
    const remountKey = syncKey + ':' + value.join(',');

    if (multiline) {
        return (
            <textarea
                key={remountKey}
                {...shared}
                rows={rows}
                onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        e.currentTarget.blur();
                    }
                }}
            />
        );
    }

    return (
        <input
            key={remountKey}
            {...shared}
            onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
    );
}

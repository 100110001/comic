type Endpoint<T> = { get: { query?: string; response: T } };
type Branch = { children: Branch[]; label: string | null };

export type Valid = Endpoint<Branch | { error: string }>;
export type Optional = Endpoint<{ items: { name?: string }[] }>;
export type Tuple = Endpoint<[string, number | undefined]>;
export type Dictionary = Endpoint<Record<string, number | undefined>>;
export type Union = Endpoint<{ ok: true } | { ok: false; value: void }>;

export const locales = { en: 'English', ja: '日本語' };
export type Locale = keyof typeof locales;
export type Kind = 'tapas' | 'wines';
export const fields = { name: '메뉴명', desc: '설명', opinion: '의견', vivino: '평가 및 수상 내역' };
export type Field = keyof typeof fields;
export type Content = Partial<Record<Field, string>>;
export type Target = {
  kind: Kind;
  item_id: string;
  locale: Locale;
  revision: number;
  source_hash: string;
};
export type Row = Target & {
  name: string;
  label: string;
  visible: boolean;
  wine_active: boolean;
  wine_unused: boolean;
  source: Content;
  draft: Content | null;
  published: Content | null;
  draft_current: boolean;
  published_current: boolean;
  published_at: string | null;
};
export type Operation = 'draft' | 'publish' | 'unpublish' | 'generate';

export const fieldKeys = (source: Content) =>
  (Object.keys(fields) as Field[]).filter(key => source[key]?.trim());

export const rowKey = (row: Target) => [row.kind, row.item_id, row.locale].join(':');
export const versionKey = (row: Target) => [rowKey(row), row.revision, row.source_hash].join(':');

export function status(row: Row) {
  if (!fieldKeys(row.source).length) return '번역 불필요';
  if (row.draft_current) return '검수 대기';
  if (row.published_current) return '게시 중';
  return row.draft || row.published ? '원문 변경' : '미번역';
}

export function normalize(source: Content, input: Content, partial = false): Content | null {
  const result: Content = {};
  for (const key of fieldKeys(source)) {
    const value = input?.[key] ?? '';
    if (typeof value !== 'string' || value.length > (key === 'name' ? 255 : 5000)) return null;
    if (!partial && !value.trim()) return null;
    result[key] = value.trim();
  }
  return Object.values(result).some(Boolean) ? result : null;
}

export type WineScope = 'active' | 'all';

export function inScope(row: Row, scope: WineScope) {
  return row.kind === 'tapas' ? row.visible : scope === 'all' || row.wine_active;
}

export function wineLabel(row: Row) {
  if (row.wine_active) return '활성';
  if (row.wine_unused) return '미활용';
  return row.visible ? '글라스 전용' : '비활성';
}

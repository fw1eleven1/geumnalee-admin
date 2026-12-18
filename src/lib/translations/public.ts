import type { SupabaseClient } from '@supabase/supabase-js';
import type { Content, Kind, Locale } from './model';

type MenuItem = { id: string };
type Published = { item_id: string; locale: Locale; published: Content };

// The original Korean payload, including IDs and prices, stays untouched.
export async function addTranslations<T>(
  db: SupabaseClient, request: Request, kind: Kind, items: T[], select: (item: T) => MenuItem,
) {
  const locale = new URL(request.url).searchParams.get('locale');
  if ((locale !== 'en' && locale !== 'ja') || !items.length) return;
  const ids = Array.from(new Set(items.map(item => select(item).id)));
  const published = new Map<string, Published>();
  for (let start = 0; start < ids.length; start += 80) {
    const { data, error }: { data: Published[] | null; error: { code: string } | null } = await db.from('menu_translation_public')
      .select('item_id,locale,published').eq('kind', kind)
      .in('locale', locale === 'ja' ? ['ja', 'en'] : ['en'])
      .in('item_id', ids.slice(start, start + 80)).returns<Published[]>();
    if (error) {
      console.error('Translation lookup failed', error.code);
      continue;
    }
    for (const row of data ?? []) {
      if (row.locale === locale || !published.has(row.item_id)) published.set(row.item_id, row);
    }
  }
  for (const item of items) {
    const original = select(item);
    const row = published.get(original.id);
    Object.assign(original, { translation: row ? { ...row.published, locale: row.locale } : null });
  }
}

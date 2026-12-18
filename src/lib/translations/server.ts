import { createClient } from '@/lib/supabase/server';
import type { Kind, Row } from './model';

export async function editorClient() {
  const db = createClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return null;
  const { data } = await db.from('admin_users').select('id').eq('id', user.id).eq('role', 'admin').maybeSingle();
  return data ? db : null;
}

export async function loadEditor(kind?: Kind, id?: string) {
  const db = await editorClient();
  const ai = Boolean(process.env.OPENAI_API_KEY?.trim());
  const rows: Row[] = [];
  if (!db) return { rows, ai, error: '번역 관리 권한이 없습니다. 로그인과 admin_users의 admin 등록을 확인해 주세요.' };
  // Request full pages so a growing inventory never silently drops a language.
  for (let offset = 0; ; offset += 500) {
    let query = db.from('menu_translation_editor').select('*')
      .order('kind').order('display_order').order('item_id').order('locale');
    if (kind && id) query = query.eq('kind', kind).eq('item_id', id);
    const { data, error } = await query.range(offset, offset + 499);
    if (error) return { rows: [], ai, error: '번역을 불러오지 못했습니다. 연결과 menu-translations.sql 적용 여부를 확인해 주세요.' };
    rows.push(...data);
    if (data.length < 500) break;
  }
  return { rows, ai, error: '' };
}

'use server';

import { revalidatePath } from 'next/cache';
import { revalidateMenuPages } from '@/lib/revalidate-menu';
import { editorClient } from '@/lib/translations/server';
import { generateDraft } from '@/lib/translations/generate';
import { normalize, status, type Content, type Operation, type Row, type Target } from '@/lib/translations/model';

type Result = { error: string } | { row: Row; warning?: string };

export async function saveTranslation(target: Target, operation: Operation, input?: Content): Promise<Result> {
  if (!['en', 'ja'].includes(target?.locale) || !['wines', 'tapas'].includes(target.kind)
      || typeof target.item_id !== 'string' || !['draft', 'publish', 'unpublish', 'generate'].includes(operation)) {
    return { error: '잘못된 요청입니다.' };
  }
  const db = await editorClient();
  if (!db) return { error: '로그인과 번역 관리 권한을 확인해 주세요.' };
  const read = () => db.from('menu_translation_editor').select('*')
    .eq('kind', target.kind).eq('item_id', target.item_id).eq('locale', target.locale).single<Row>();
  const { data: row } = await read();
  const conflict = '원문이나 번역이 변경되었습니다. 새로고침 후 다시 확인해 주세요.';
  const inactive = '비활성 와인은 초안만 작성할 수 있습니다. 활성화 후 게시해 주세요.';
  if (!row || row.source_hash !== target.source_hash || row.revision !== target.revision) {
    return { error: conflict };
  }

  if (row.kind === 'wines' && !row.wine_active) {
    if (operation === 'publish') return { error: inactive };
    if (operation === 'generate' && 'wine_active' in target && target.wine_active) {
      return { error: '와인이 비활성화되어 건너뛰었습니다. 목록을 새로고침해 주세요.' };
    }
  }

  let content: Content | null = null;
  if (operation === 'generate') {
    if (!process.env.OPENAI_API_KEY?.trim()) return { error: '서버에 번역용 API 키를 설정해 주세요.' };
    if (status(row) !== '미번역' && status(row) !== '원문 변경') {
      return { error: '이미 작성된 번역은 자동으로 덮어쓰지 않습니다.' };
    }
    try {
      content = await generateDraft(row);
    } catch {
      return { error: 'AI 요청에 실패했습니다. 키와 사용 한도를 확인한 후 다시 시도해 주세요.' };
    }
  } else if (operation !== 'unpublish') {
    content = normalize(row.source, input ?? {}, operation === 'draft');
  }
  if (operation !== 'unpublish' && !content) {
    return { error: '번역 내용을 확인해 주세요. 게시하려면 모든 항목을 입력해야 합니다.' };
  }
  const { error } = await db.rpc('save_menu_translation', {
    p_kind: row.kind, p_id: row.item_id, p_locale: row.locale, p_hash: row.source_hash,
    p_revision: row.revision, p_action: operation === 'generate' ? 'draft' : operation, p_content: content,
  });
  if (error?.message === 'inactive_wine') return { error: inactive };
  if (error) return { error: error.message.includes('_changed') ? conflict : '번역 저장에 실패했습니다. 권한과 입력 내용을 확인해 주세요.' };
  let warning: string | undefined;
  if (operation === 'publish' || operation === 'unpublish') {
    if (!await revalidateMenuPages()) warning = '저장했지만 고객 메뉴 캐시를 갱신하지 못했습니다.';
  }
  // The list merges returned drafts locally. Avoid re-rendering the entire inventory
  // for each AI request in a batch.
  if (operation !== 'generate') revalidatePath('/dashboard/translations');
  revalidatePath('/dashboard/' + row.kind + '/' + row.item_id + '/edit');
  const { data: updated } = await read();
  return updated ? { row: updated, warning } : { error: '저장했습니다. 최신 정보를 보려면 새로고침해 주세요.' };
}

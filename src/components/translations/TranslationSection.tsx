import { loadEditor } from '@/lib/translations/server';
import type { Kind } from '@/lib/translations/model';
import { ItemTranslations } from './Editor';

export default async function TranslationSection({ kind, id }: { kind: Kind; id: string }) {
  const { rows, ai, error } = await loadEditor(kind, id);
  if (error || !rows.length) return <p id="translations" className="text-sm text-gray-600">{error || '번역 대상을 찾지 못했습니다.'}</p>;
  return <ItemTranslations rows={rows} ai={ai} />;
}

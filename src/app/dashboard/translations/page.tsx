import { loadEditor } from '@/lib/translations/server';
import TranslationList from './TranslationList';

export default async function TranslationsPage() {
  const { rows, ai, error } = await loadEditor();
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">번역 관리</h1>
        <p className="mt-1 text-sm text-gray-600">메뉴와 와인별로 영어·일본어 초안을 작성하고 검수 후 게시합니다.</p>
      </div>
      {error ? <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">{error}</p> :
        <TranslationList rows={rows} ai={ai} />}
    </div>
  );
}

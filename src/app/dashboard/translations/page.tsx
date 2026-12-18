import { loadEditor } from '@/lib/translations/server';
import TranslationList from './TranslationList';

export default async function TranslationsPage() {
  const { rows, ai, error } = await loadEditor();
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">번역 관리</h1>
        <p className="mt-1 text-sm text-gray-600">판매 중인 타파스와 와인의 번역을 검수합니다. 글라스와 보틀은 같은 번역을 사용합니다.</p>
      </div>
      {error ? <p role="alert" className="rounded-lg bg-amber-50 p-4 text-amber-900">{error}</p> :
        <TranslationList rows={rows} ai={ai} />}
    </div>
  );
}

import TranslationSection from '@/components/translations/TranslationSection';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { WineForm } from '@/components/wines';

interface PageProps {
  params: {
    id: string;
  };
}

export default async function EditWinePage({ params }: PageProps) {
  const supabase = createClient();

  const { data: wine, error } = await supabase
    .from('wines')
    .select('*, ratings:wine_ratings(*)')
    .eq('id', params.id)
    .single();

  if (error || !wine) {
    notFound();
  }

  const translatable = wine.is_active && !wine.is_unused;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">와인 수정</h1>
        <p className="mt-1 text-sm text-gray-600">
          {wine.name} ({wine.eng_name})
        </p>
      </div>

      {translatable && <a href="#translations" className="inline-block text-sm font-medium text-gray-700 underline">영어 · 일본어 번역으로 이동 ↓</a>}
      <WineForm wine={wine} mode="edit" />
      {translatable ? <TranslationSection kind="wines" id={params.id} /> : (
        <p id="translations" className="text-sm text-gray-600">‘메뉴에 표시’를 켜고 저장하면 번역할 수 있습니다.</p>
      )}
    </div>
  );
}

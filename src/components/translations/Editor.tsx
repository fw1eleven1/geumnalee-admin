'use client';

import { useState } from 'react';
import { Button, Textarea } from '@/components/ui';
import { saveTranslation } from '@/actions/translations';
import { fields, fieldKeys, locales, normalize, status, versionKey, type Content, type Row, type Operation } from '@/lib/translations/model';

export function Badge({ row }: { row: Row }) {
  const text = status(row);
  const color = {
    '미번역': 'bg-gray-100 text-gray-600',
    '게시 중': 'bg-emerald-50 text-emerald-800',
    '원문 변경': 'bg-orange-50 text-orange-800',
    '검수 대기': 'bg-blue-50 text-blue-800',
    '번역 불필요': 'bg-gray-100 text-gray-600',
  }[text];
  return <span className={'inline-block rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap ' + color}>{text}</span>;
}

export function Editor({ row, ai, onUpdate, onDirty }: { row: Row; onDirty?: (dirty: boolean) => void; ai: boolean; onUpdate: (next: Row) => void }) {
  const initial = row.draft ?? row.published ?? {};
  const [content, setContent] = useState<Content>(initial);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const keys = fieldKeys(row.source);
  const dirty = keys.some(k => (content[k] ?? '') !== (initial[k] ?? ''));
  const state = status(row);
  const draftOnly = row.kind === 'wines' && !row.wine_active;

  async function run(op: Operation) {
    if (op === 'publish' && !window.confirm(locales[row.locale] + ' 번역의 재료와 표현을 검수하셨나요? 게시하면 공개 API에 반영됩니다.')) return;
    if (op === 'unpublish' && !window.confirm('게시를 취소할까요? 저장한 번역은 초안으로 남습니다.')) return;
    if (op === 'generate' && state === '원문 변경' && !window.confirm('이전 원문의 번역을 참고해 직접 수정할 수도 있습니다. AI 초안으로 교체할까요?')) return;
    setBusy(true);
    setFeedback('');
    try {
      const result = await saveTranslation(row, op, content);
      if ('error' in result) return setFeedback(result.error);
      onUpdate(result.row);
      if (result.warning) window.alert(result.warning);
    } catch {
      setFeedback('저장 결과를 확인하지 못했습니다. 연결을 확인하고 새로고침해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  if (!keys.length) return <p className="text-sm text-gray-600">번역할 설명이 없습니다. 기존 와인 라벨명을 그대로 사용합니다.</p>;
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2"><strong>{locales[row.locale]}</strong><Badge row={row} /></div>
        {(state === '미번역' || state === '원문 변경') && ai &&
          <Button size="sm" variant="secondary" disabled={busy || dirty} onClick={() => run('generate')}>AI 초안 만들기</Button>}
      </div>
      {draftOnly && <p className="text-sm text-amber-800">초안은 저장할 수 있습니다. 게시하려면 와인 관리에서 ‘메뉴에 표시’를 켜 주세요.</p>}
      {state === '원문 변경' && <p className="text-orange-800">원문이 변경되어 이전 번역은 공개되지 않습니다. 아래 내용을 다시 검수해 주세요.</p>}
      {row.published_current && row.draft && <p className="text-emerald-800">새 번역을 게시하기 전까지 기존 게시본을 유지합니다.</p>}
      {row.label && <p className="text-gray-600">라벨명 · {row.label}</p>}
      {keys.map(key => (
        <div className="grid gap-3 sm:grid-cols-2" key={key}>
          <div className="min-w-0">
            <p className="mb-1 font-medium text-gray-700">한국어 · {fields[key]}</p>
            <p className="whitespace-pre-wrap break-words rounded-md bg-gray-100 p-3 leading-relaxed text-gray-700">{row.source[key]}</p>
          </div>
          <Textarea id={versionKey(row) + key} label={locales[row.locale] + ' · ' + fields[key]} lang={row.locale}
            maxLength={key === 'name' ? 255 : 5000} rows={key === 'name' ? 2 : 5} value={content[key] ?? ''}
            disabled={busy} onChange={e => {
              const next = { ...content, [key]: e.target.value };
              setContent(next);
              onDirty?.(keys.some(k => (next[k] ?? '') !== (initial[k] ?? '')));
              setFeedback('');
            }} />
        </div>
      ))}
      {row.published_current && row.draft && <details className="text-gray-600"><summary className="cursor-pointer">현재 게시본 확인</summary>
        {keys.map(key => <p key={key} className="mt-2 whitespace-pre-wrap break-words">{row.published?.[key]}</p>)}
      </details>}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={draftOnly || busy || !normalize(row.source, content) || (state === '게시 중' && !dirty)} onClick={() => run('publish')}>검수 후 게시</Button>
        <Button size="sm" variant="secondary" disabled={busy || !dirty || !normalize(row.source, content, true)} onClick={() => run('draft')}>초안 저장</Button>
        {row.published_current && <Button size="sm" variant="ghost" className="text-red-700" disabled={busy || dirty} onClick={() => run('unpublish')}>게시 취소</Button>}
        {busy && <span role="status">처리 중…</span>}
        {!busy && dirty && <span className="text-amber-800">저장 전</span>}
      </div>
      {feedback && <p role="alert" className="text-red-700">{feedback}</p>}
    </div>
  );
}

export function ItemTranslations({ rows, ai }: { rows: Row[]; ai: boolean }) {
  const [active, setActive] = useState('en');
  const [updates, setUpdates] = useState<Record<string, Row>>({});
  const current = (row: Row) => {
    const local = updates[row.locale];
    return local && local.source_hash === row.source_hash && local.revision > row.revision ? local : row;
  };
  return (
    <section id="translations" className="max-w-2xl space-y-4 rounded-lg bg-white p-4 shadow md:p-6">
      <h2 className="text-lg font-semibold">메뉴 번역</h2>
      <p className="text-sm text-gray-600">저장된 한국어 원문 기준입니다. 위에서 원문을 바꿨다면 먼저 저장한 뒤 번역하세요.</p>
      {!ai && <p className="text-xs text-gray-600">직접 입력 가능 · AI 초안은 서버에 API 키를 설정하면 사용할 수 있습니다.</p>}
      <div className="flex gap-3 border-b">
        {rows.map(row => <button key={row.locale} type="button" aria-pressed={active === row.locale}
          className={'border-b-2 px-2 py-3 text-sm font-medium ' + (active === row.locale ? 'border-gray-900' : 'border-transparent text-gray-500')}
          onClick={() => setActive(row.locale)}>{locales[row.locale]} <Badge row={current(row)} /></button>)}
      </div>
      {rows.map(original => {
        const row = current(original);
        return <div hidden={row.locale !== active} key={versionKey(row)}>
          <Editor row={row} ai={ai} onUpdate={next => setUpdates(prev => ({ ...prev, [next.locale]: next }))} />
        </div>;
      })}
    </section>
  );
}

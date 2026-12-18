'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { Editor, Badge } from '@/components/translations/Editor';
import { saveTranslation } from '@/actions/translations';
import { locales, rowKey, status, versionKey, type Row } from '@/lib/translations/model';

const filters = ['전체', '미번역', '검수 대기', '게시 중', '원문 변경'] as const;
const inputClass = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800';

export default function TranslationList({ rows, ai }: { rows: Row[]; ai: boolean }) {
  const [language, setLanguage] = useState('');
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('전체');
  const [open, setOpen] = useState('');
  const [dirty, setDirty] = useState(false);
  const [changes, setChanges] = useState<Record<string, Row>>({});
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const stop = useRef(false);

  const items = rows.map(row => {
    const local = changes[rowKey(row)];
    return local && local.source_hash === row.source_hash && local.revision > row.revision ? local : row;
  }).filter(row => row.visible && status(row) !== '번역 불필요'
    && (!language || row.locale === language) && (!kind || row.kind === kind)
    && (row.name + ' ' + row.label).toLowerCase().includes(query.trim().toLowerCase()));
  const shown = items.filter(row => filter === '전체' || status(row) === filter);
  const missing = shown.filter(row => status(row) === '미번역');
  const update = (row: Row) => setChanges(prev => ({ ...prev, [rowKey(row)]: row }));

  function switchRow(id = '') {
    if (dirty && !window.confirm('아직 저장하지 않은 번역을 닫을까요?')) return false;
    setDirty(false);
    setOpen(id);
    return true;
  }

  async function batch() {
    if (!window.confirm('필터에 맞는 미번역 ' + missing.length + '건을 AI로 번역할까요? API 비용이 발생합니다. 기존 번역은 유지하고 새 초안은 검수 후 게시합니다.')) return;
    setOpen('');
    stop.current = false;
    setErrors([]);
    setMessage('');
    let completed = 0;
    const failures: string[] = [];
    for (const row of missing) {
      if (stop.current) break;
      setProgress((completed + 1) + ' / ' + missing.length + ' · ' + row.name + ' · ' + locales[row.locale]);
      try {
        const result = await saveTranslation(row, 'generate');
        if ('error' in result) failures.push(row.name + ' · ' + locales[row.locale] + ' — ' + result.error);
        else update(result.row);
      } catch {
        failures.push(row.name + ' · 연결 오류');
      }
      completed++;
      if (failures.length === 3 && completed === 3) {
        failures[2] += ' · 처음 세 요청이 실패해 작업을 중지했습니다.';
        break;
      }
    }
    setProgress('');
    setErrors(failures);
    setMessage('초안 저장 ' + (completed - failures.length) + '건 · 실패 ' + failures.length +
      '건 · 남은 작업 ' + (missing.length - completed) + '건');
  }

  return (
    <section className="space-y-4">
      {!ai && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        직접 입력과 게시는 가능합니다. AI 초안을 사용하려면 서버에 OPENAI_API_KEY를 설정하세요.
      </p>}
      <fieldset disabled={!!progress} className="min-w-0 space-y-4">
        <div className="flex flex-wrap gap-2">
          {filters.map(text => <button key={text} type="button" aria-pressed={filter === text}
            className={'rounded-full border px-4 py-2 text-sm ' + (filter === text ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white text-gray-700')}
            onClick={() => switchRow() && setFilter(text)}>{text} <b className="ml-1 tabular-nums">{text === '전체' ? items.length : items.filter(row => status(row) === text).length}</b></button>)}
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_auto_auto_auto]">
          <input className={inputClass + ' col-span-2 md:col-span-1'} type="search" placeholder="메뉴명 또는 와인 라벨명 검색"
            aria-label="검색" value={query} onChange={e => switchRow() && setQuery(e.target.value)} />
          <select className={inputClass} aria-label="종류" value={kind} onChange={e => switchRow() && setKind(e.target.value)}>
            <option value="">모든 메뉴</option><option value="tapas">타파스</option><option value="wines">와인</option>
          </select>
          <select className={inputClass} aria-label="언어" value={language} onChange={e => switchRow() && setLanguage(e.target.value)}>
            <option value="">모든 언어</option><option value="en">English</option><option value="ja">日本語</option>
          </select>
          <Button className="col-span-2 md:col-span-1" disabled={!ai || !missing.length || dirty} onClick={batch}>
            미번역 {missing.length}건 AI 초안 만들기
          </Button>
        </div>
      </fieldset>
      {progress && <div className="flex items-center justify-between gap-3 rounded-md bg-blue-50 p-3 text-sm">
        <span role="status">{progress}</span><Button size="sm" onClick={() => { stop.current = true; }}>중지</Button>
      </div>}
      {message && <p role="status" className="text-sm text-gray-700">{message}</p>}
      {errors.length > 0 && <details className="text-sm text-red-700"><summary>실패 내역 보기 · 미번역 항목을 다시 실행할 수 있습니다.</summary>
        {errors.map((e,i) => <p key={i}>{e}</p>)}</details>}
      <div className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white shadow-sm">
        {!shown.length && <p className="p-8 text-center text-sm text-gray-600">조건에 맞는 번역이 없습니다.</p>}
        {shown.map(row => {
          const id = rowKey(row);
          const expanded = open === id;
          return (
            <div key={id}>
              <button type="button" disabled={!!progress} aria-expanded={expanded} onClick={() => switchRow(expanded ? '' : id)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-4 text-left hover:bg-gray-50 md:grid-cols-[minmax(0,1fr)_100px_100px_24px] md:px-6">
                <span className="min-w-0">
                  <span className="block text-xs text-gray-500">{row.kind === 'wines' ? '와인' : '타파스'}<span className="md:hidden"> · {locales[row.locale]}</span></span>
                  <span className="block break-words font-medium text-gray-900">{row.name}</span>
                  {row.label && <span className="text-sm text-gray-500">{row.label}</span>}
                </span>
                <span className="hidden text-sm md:block">{locales[row.locale]}</span>
                <span><Badge row={row} /></span><span aria-hidden="true" className="text-xl text-gray-500">{expanded ? '−' : '+'}</span>
              </button>
              {expanded && <div className="space-y-4 border-t bg-gray-50/50 p-4 md:p-6">
                <Editor key={versionKey(row)} row={row} ai={ai} onDirty={setDirty} onUpdate={next => {
                  update(next); setDirty(false); setOpen(''); setMessage(row.name + ' · ' + locales[row.locale] + ' · ' + status(next));
                }} />
                <Link className="inline-block text-sm text-gray-600 underline" href={'/dashboard/' + row.kind + '/' + row.item_id + '/edit'}>원문 수정</Link>
              </div>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

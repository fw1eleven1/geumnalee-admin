'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { Editor, Badge } from '@/components/translations/Editor';
import { saveTranslation } from '@/actions/translations';
import { inScope, wineLabel, type WineScope, locales, rowKey, status, versionKey, type Kind, type Row } from '@/lib/translations/model';

const scopes = { active: '활성화 와인만', all: '전체 와인' };
const filters = ['전체', '미번역', '검수 대기', '게시 중', '원문 변경'] as const;
const inputClass = 'min-w-0 rounded-md border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-800';

export default function TranslationList({ rows, ai }: { rows: Row[]; ai: boolean }) {
  const [language, setLanguage] = useState('');
  const [kind, setKind] = useState<Kind>('tapas');
  const [scope, setScope] = useState<WineScope>('active');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('전체');
  const [open, setOpen] = useState('');
  const [dirty, setDirty] = useState(false);
  const [changes, setChanges] = useState<Record<string, Row>>({});
  const [message, setMessage] = useState('');
  const [progress, setProgress] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const stop = useRef(false);

  const current = rows.map(row => {
    const local = changes[rowKey(row)];
    return local && local.source_hash === row.source_hash && local.revision > row.revision ? local : row;
  });
  const eligible = current.filter(row => inScope(row, scope));
  const items = eligible.filter(row => row.kind === kind && (!language || row.locale === language)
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

  function switchKind(next: Kind, nextScope = scope) {
    if ((next === kind && nextScope === scope) || !switchRow()) return;
    setScope(nextScope);
    setKind(next);
    setQuery('');
    setFilter('전체');
    setMessage('');
    setErrors([]);
  }

  async function batch() {
    const range = kind === 'tapas' ? '메뉴' : scopes[scope];
    const counts = (['en', 'ja'] as const).map(locale => {
      const count = missing.filter(row => row.locale === locale).length;
      return count ? locales[locale] + ' ' + count + '건' : '';
    }).filter(Boolean).join(' · ');
    if (!window.confirm(range + (query.trim() ? ' 검색 결과' : '') + ' 미번역 ' + missing.length + '건의 AI 초안을 만들까요?\n' +
      counts + '\nAPI 비용이 발생합니다. 기존 번역은 유지하며 초안은 자동 게시되지 않습니다.')) return;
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
      <div role="group" aria-label="번역 대상" className="flex gap-6 border-b border-gray-300">
        {(['tapas', 'wines'] as const).map(key => {
          const count = new Set(eligible.filter(row => row.kind === key).map(row => row.item_id)).size;
          return <button type="button" key={key} aria-pressed={kind === key} disabled={!!progress}
            onClick={() => switchKind(key)}
            className={'flex items-center gap-2 border-b-2 px-2 py-3 font-semibold disabled:opacity-60 ' +
              (kind === key ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-500 hover:text-gray-900')}>
            {key === 'tapas' ? '메뉴' : '와인'}
            <span className="text-sm font-normal tabular-nums">{count}종</span>
          </button>;
        })}
      </div>
      {kind === 'wines' && <div role="group" aria-label="와인 범위" className="flex gap-2">
        {(['active', 'all'] as const).map(key => {
          const count = new Set(current.filter(row => row.kind === 'wines' && inScope(row, key)).map(row => row.item_id)).size;
          return <button key={key} type="button" disabled={!!progress} aria-pressed={scope === key}
            onClick={() => switchKind('wines', key)}
            className={'rounded-md border px-3 py-2 text-sm font-medium disabled:opacity-60 ' +
              (scope === key ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white text-gray-700')}>
            {scopes[key]} · {count}종
          </button>;
        })}
      </div>}
      <p className="text-sm text-gray-600">
        {kind === 'tapas' ? '메뉴판에 표시되는 타파스만 번역합니다.' :
          scope === 'active' ? '‘메뉴에 표시’를 켠 와인 중 미활용 와인은 제외합니다.' :
          '비활성·글라스 전용·미활용 와인도 포함합니다. 새 번역은 활성화 후 게시할 수 있습니다.'}
        {' '}아래 건수는 언어별로 집계합니다.
      </p>
      {!ai && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        직접 입력과 게시는 가능합니다. AI 초안을 사용하려면 서버에 OPENAI_API_KEY를 설정하세요.
      </p>}
      <fieldset disabled={!!progress} className="min-w-0 space-y-4">
        <div className="flex flex-wrap gap-2">
          {filters.map(text => <button key={text} type="button" aria-pressed={filter === text}
            className={'rounded-full border px-4 py-2 text-sm ' + (filter === text ? 'border-gray-900 bg-gray-900 text-white' : 'bg-white text-gray-700')}
            onClick={() => switchRow() && setFilter(text)}>{text} <b className="ml-1 tabular-nums">{text === '전체' ? items.length : items.filter(row => status(row) === text).length}</b></button>)}
        </div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_auto_auto]">
          <input className={inputClass} type="search" placeholder={kind === 'tapas' ? '메뉴명 검색' : '와인 한글명 또는 라벨명 검색'}
            aria-label="검색" value={query} onChange={e => switchRow() && setQuery(e.target.value)} />
          <select className={inputClass} aria-label="언어" value={language} onChange={e => switchRow() && setLanguage(e.target.value)}>
            <option value="">모든 언어</option><option value="en">English</option><option value="ja">日本語</option>
          </select>
          <Button disabled={!ai || !missing.length || dirty} onClick={batch}>
            {query.trim() ? '검색 결과 미번역' : '미번역 전체'} 초안 만들기 ({missing.length}건)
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
                  <span className="block text-xs text-gray-500">{row.kind === 'wines' ? '와인 · ' + wineLabel(row) : '타파스'}<span className="md:hidden"> · {locales[row.locale]}</span></span>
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

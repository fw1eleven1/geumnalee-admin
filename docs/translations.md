# 영어·일본어 메뉴 번역 관리

## 운영 적용 순서

1. 기존 금나리 관리자 Supabase 프로젝트에 [menu-translations.sql](../supabase/menu-translations.sql)을 실행한다. 새 환경이라면 [schema.sql](../supabase/schema.sql)을 먼저 적용한다. 운영 DB에 기본 스키마 전체를 다시 실행하지 않는다. 이 마이그레이션은 원본 테이블을 수정하지 않으며 별도 테이블 한 곳에 번역을 보관한다.
2. Supabase Auth의 담당자 UUID가 `public.admin_users.id`에 있고 `role='admin'`인지 확인한다. 기존 관리자 화면의 로그인만으로는 번역 편집 권한을 부여하지 않는다. 미등록된 담당자만 아래 SQL에서 UUID를 확인한 후 등록한다.

```sql
insert into public.admin_users (id, email, role)
select id, email, 'admin' from auth.users
where id = '<담당자의 Auth UUID>'::uuid and email is not null
on conflict (id) do nothing;
```

3. 관리자 서버에서 기존 Supabase 설정과 `MENU_APP_URL`, `REVALIDATE_SECRET`을 확인한다. AI를 사용할 때만 서버의 `OPENAI_API_KEY`를 설정한다. 다른 프로젝트 소스에 적힌 키를 복사하지 않는다. 기본 모델은 `gpt-5.4-mini`이며 `MENU_TRANSLATION_MODEL`로 [구조화된 출력](https://developers.openai.com/api/docs/guides/structured-outputs/)을 지원하는 모델을 선택할 수 있다. 키가 없으면 수동 입력과 게시만 활성화된다.
4. 관리자 앱을 배포하고 담당자 계정으로 **번역 관리**에 들어간다. 타파스 한 개를 먼저 검수하고 아래 API로 확인한다. 고객용 언어 선택과 QR 자동 감지는 고객 메뉴판 작업에서 연결한다.

## 사용법

- **등록·수정 화면**에서 ‘저장 후 번역’으로 한국어 원문을 저장한 다음 영어 또는 일본어를 선택한다. 원문 수정과 번역 저장은 별도 작업이다. 수정 화면 하단의 ‘메뉴 번역’은 현재 DB에 저장된 원문을 기준으로 한다.
- **번역 관리**에서 메뉴와 와인 탭을 선택한다. 탭 숫자는 품목 수, 상태 숫자는 언어별 번역 건수다. 검색과 일괄 생성은 선택한 탭에만 적용된다. 기본값인 ‘활성화 와인만’은 메뉴에 표시하는 와인 중 미활용을 제외한다. ‘전체 와인’은 비활성·글라스 전용·미활용 와인까지 포함한다. 이 와인도 초안 작성은 가능하며 새 번역은 활성화 후 게시한다. 기존 공개 번역은 유지한다. 기존 설치는 변경된 menu-translations.sql을 다시 적용한 뒤 앱을 배포한다.
- **AI 초안**은 서버에서 메뉴명, 와인 라벨명과 번역할 원문만 전송한다. 일괄 작업은 현재 검색·필터의 미번역 항목만 순차 처리한다. 확인 후 비용이 발생한다. 화면을 닫으면 후속 작업이 중단되므로 완료까지 열어 둔다. 중지는 현재 요청 이후 적용된다. 첫 세 요청이 연속 실패하면 중지한다. 저장된 초안은 남고 실패 항목은 다시 실행할 수 있다.
- **초안 저장**은 일부 항목만 작성해도 된다. **검수 후 게시**는 모든 원문 필드를 채워야 한다. 재료, 조리법, 라벨명, 수치와 용어를 사람이 확인한다. 초안 편집 중에는 이전 게시본이 유지된다. 게시 취소 시 현재 초안을 보존하며 초안이 없으면 게시본을 초안으로 돌린다.
- 원문 이름·라벨·번역 대상 설명이 달라지면 해당 원문의 게시본만 공개된다. 이전 번역은 ‘원문 변경’으로 분류하고 자동 일괄 번역에서 제외한다. 기존 번역 수정 또는 개별 AI 재작성 후 다시 게시한다. 가격과 이미지, 재고 변경은 번역을 무효화하지 않는다. 편집 충돌이 발생하면 작성 내용을 복사하고 새로고침해 비교한다.

## 공개 API 계약

`/api/public/tapas`, `/api/public/wines`, `/api/public/glass-wines`, `/api/public/monthly-wines`에 `locale=en` 또는 `locale=ja`를 기존 쿼리와 함께 전달한다. 미지정, `ko`, 미지원 언어는 기존 응답을 유지한다.

- 타파스와 와인은 원본 필드를 유지하고 `translation`을 추가한다. 글라스·이달의 와인은 `wine.translation`에 포함한다.
- 번역이 없는 일본어 요청에는 승인된 영어를 사용할 수 있다. 실제 언어는 `translation.locale`로 판별한다. 대체할 번역도 없거나 번역 조회가 실패하면 `null`을 반환한다. 와인명은 원본 `engName`을 사용하고 원문이 없는 필드는 생략한다.
- 예시 응답 일부는 다음과 같다.

```json
{"name":"문어 스테이크","price":28000,"translation":{"locale":"ja","name":"タコのコンフィ","desc":"バターを絡めたじゃがいもとロメスコソースを添えました。"}}
```

공개 뷰는 게시된 현재 버전만 읽는다. 게시·취소 시 기존 메뉴판 전체 캐시 갱신 API를 호출한다. 갱신 실패 경고가 나오면 관리자 서버의 URL·비밀값과 메뉴 앱 응답을 확인한다. 고객용 외국어 경로와 추천 페이지의 캐시 갱신은 다음 단계에서 메뉴 앱의 갱신 경로 목록에 추가해야 한다.

## 로컬 검증

- 저장소 루트에서 `node_modules/.bin/tsx --test tests/translations.test.ts`, `node_modules/.bin/tsc --noEmit`, `npm run build`를 실행한다.
- [DB 테스트](../tests/translation-fixture.sql)는 **비어 있는 일회용 PostgreSQL 클러스터 전용**이다. 테스트용 Auth 스키마와 역할을 만들고 마이그레이션과 검증을 차례로 실행한다. PostgreSQL 17 기준 예시는 아래와 같다.

```sh
workdir=$(mktemp -d /tmp/geumnalee-test-XXXXXX)
initdb -D "$workdir/pg" -A trust -U postgres -E UTF8 --locale=C
pg_ctl -D "$workdir/pg" -l "$workdir/log" -o "-k $workdir -h '' -p 54794" start
psql -X -h "$workdir" -p 54794 -U postgres -d postgres -f tests/translation-fixture.sql
pg_ctl -D "$workdir/pg" stop
```

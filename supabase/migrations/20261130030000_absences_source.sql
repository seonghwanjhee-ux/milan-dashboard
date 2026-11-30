-- 부상·징계의 출처 표시. Transfermarkt가 자동 수집을 막아서(2026-11-30) 뉴스 기사에서 뽑은 결장 정보도 넣는다.
--   transfermarkt : 결장자 페이지 (이전 수집분)
--   news          : 뉴스 요약 단계에서 Gemini가 뽑은 것 (구단 공식·공신력 있는 매체만, 루머 제외)
alter table absences add column source text not null default 'transfermarkt' check (source in ('transfermarkt', 'news'));
alter table absences add column source_url text;

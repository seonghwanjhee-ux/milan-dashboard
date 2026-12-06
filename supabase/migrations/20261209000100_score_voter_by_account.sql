-- 로그인 상태로 했던 (아직 안 끝난 경기의) 승부 예측을 계정 기준 투표자로 옮긴다
-- (그대로 두면 같은 계정이 새로 예측할 때 줄이 하나 더 생긴다)
update fan_votes v set voter = encode(extensions.digest('milanhub:user:' || v.user_id::text, 'sha256'), 'hex')
where v.kind = 'score' and v.user_id is not null
  and v.target_id in (select id from matches where result is null)
  and not exists (select 1 from fan_votes w where w.kind = 'score' and w.target_id = v.target_id
                  and w.voter = encode(extensions.digest('milanhub:user:' || v.user_id::text, 'sha256'), 'hex'));

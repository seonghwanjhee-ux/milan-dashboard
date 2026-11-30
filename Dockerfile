# 수집기 이미지 (Cloud Run Jobs). 같은 이미지로 두 작업을 실행한다:
#   milan-frequent : python -m collectors.jobs.frequent
#   milan-nightly  : python -m collectors.jobs.nightly
# 비밀값은 이미지에 넣지 않고 Cloud Run 실행 시 Secret Manager에서 환경변수로 받는다.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONIOENCODING=utf-8 \
    TZ=Asia/Seoul

WORKDIR /app
COPY collectors/requirements.txt collectors/requirements.txt
RUN pip install --no-cache-dir -r collectors/requirements.txt

COPY collectors collectors
COPY config config

# 기본은 자주 도는 작업. 작업마다 --command/--args로 바꿔 쓴다
CMD ["python", "-m", "collectors.jobs.frequent"]

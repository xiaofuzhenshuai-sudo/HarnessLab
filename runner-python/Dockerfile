FROM python:3.13-slim@sha256:168d3a5d10f2152f8e8d77b6843ac82c22a846cfefeef7afdf9aa630404e82a7 AS base
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONUTF8=1
COPY requirements.lock .
RUN pip install --disable-pip-version-check --no-cache-dir -r requirements.lock
COPY scripts/ .
COPY validators/ ./validators/
FROM base AS test
COPY requirements-test.lock .
RUN pip install --disable-pip-version-check --no-cache-dir -r requirements-test.lock
COPY tests/ tests/
USER 65534:65534
ENTRYPOINT ["python","-m","pytest","-q","-p","no:cacheprovider","tests"]
FROM base AS runner
USER 65534:65534
ENTRYPOINT ["python","/app/main.py"]

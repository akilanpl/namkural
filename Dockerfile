FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim AS backend-base
WORKDIR /srv
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app

FROM backend-base AS test
COPY backend/requirements-dev.txt .
RUN pip install --no-cache-dir -r requirements-dev.txt
COPY backend/tests ./tests
COPY backend/pytest.ini .
ENV ALLOW_TIME_OVERRIDE=true
CMD ["pytest", "-q"]

FROM web AS web-test
RUN npm test

FROM backend-base AS runtime
COPY --from=web /web/dist ./static
RUN test -s ./static/index.html
ENV DATA_DIR=/data
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]

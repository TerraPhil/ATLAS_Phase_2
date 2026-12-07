FROM node:22-alpine AS frontend
WORKDIR /web
COPY package*.json ./
RUN npm install
COPY index.html main.tsx style.css tsconfig.json ./
RUN npm run build
FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir fastapi==0.115.12 uvicorn==0.34.2 "psycopg[binary]==3.2.9" pillow==11.3.0
COPY --from=frontend /web/dist ./dist
COPY server.py archive_metadata.py ./
CMD ["uvicorn","server:app","--host","0.0.0.0","--port","8000"]

FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server server
COPY shared shared
ENV HOST=0.0.0.0 DATA_DIR=/data
VOLUME /data
EXPOSE 4178
CMD ["node","server/main.ts"]

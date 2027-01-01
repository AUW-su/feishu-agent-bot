FROM node:22-slim

WORKDIR /app

# 先拷贝依赖清单，利用层缓存
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# 拷贝源码与脚本
COPY src ./src
COPY scripts ./scripts

ENV NODE_ENV=production
ENV LOG_LEVEL=info

# 容器内环境变量由 compose env_file / 平台注入，不读取 .env 文件
CMD ["node", "src/bot.js"]

FROM node:26.15.1-bookworm-slim
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . ./
ENV PORT=3000
EXPOSE 3000
CMD ["node", "index.mjs"]

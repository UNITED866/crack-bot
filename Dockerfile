FROM node:18-slim

# Cài đặt Java, wget và các gói cần thiết
RUN apt-get update && \
    apt-get install -y openjdk-17-jre-headless wget unzip && \
    apt-get clean;

WORKDIR /app

# Copy package.json và cài đặt thư viện Node.js
COPY package*.json ./
RUN npm install

# Copy toàn bộ source code
COPY . .

# Tải sẵn APKTool và Uber APK Signer vào server
RUN wget -q https://github.com/iBotPeaches/Apktool/releases/download/v2.9.3/apktool_2.9.3.jar -O apktool.jar && \
    wget -q https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar -O uber-apk-signer.jar

# Chạy bot
CMD ["node", "index.js"]

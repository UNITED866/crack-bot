const TelegramBot = require('node-telegram-bot-api');
const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');
const { exec } = require('child_process');
const express = require('express');

// ================= CẤU HÌNH =================
const TELEGRAM_TOKEN = '9197904692:AAHqb4vwZ1cHPGtVfO8oLA0hvPfFQnPHJgg';
const ADMIN_CHAT_ID = '7894760144';
const GEMINI_KEYS = [
    'AQ.Ab8RN6JOKzSz9PqXqN9sbdvdnKfx_VcPcz9IjxMzc3PYzV4c-g', // Agent 1
    'AQ.Ab8RN6L680PoOxqWDBUCqABjoti7-3h39x8ZqGN6BCG9shnWvA'  // Agent 2
];
const GEMINI_MODEL = 'gemini-3.5-flash';

// ================= KHỞI TẠO WEB SERVER (Giữ Render không ngủ) =================
const app = express();
app.get('/', (req, res) => res.send('Bot Auto-Crack dang chay!'));
app.listen(process.env.PORT || 3000, () => console.log('Web server ready'));

const bot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });

// Prompt ép AI phân tích Smali
const PROMPT_CRACK = `Bạn là chuyên gia bẻ khóa (Cracker) Android.
Bạn sẽ nhận được một đoạn code Smali của một hàm nào đó trong app.
Nhiệm vụ: Tìm và sửa đoạn code Smali này để bypass mọi điều kiện check VIP, Premium, hoặc mở khóa toàn bộ tính năng.
Hãy sửa các câu lệnh điều kiện (if-eq, if-ne, if-eqz...) thành 'goto' hoặc 'const/4 v0, 0x1' để ép nó luôn trả về true. CHỈ trả về đoạn code Smali đã sửa, không giải thích dài dòng.`;

async function callGemini(apiKey, prompt) {
    const payload = {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        safetySettings: [
            { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
            { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
            { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
            { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" }
        ]
    };
    try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;
        const res = await axios.post(url, payload);
        return res.data.candidates[0].content.parts[0].text;
    } catch (e) {
        console.error('Gemini Error:', e.message);
        return null;
    }
}

function runCmd(cmd) {
    return new Promise((resolve, reject) => {
        exec(cmd, { maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
            if (error) reject(stderr || error.message);
            else resolve(stdout);
        });
    });
}

bot.onText(/\/start/, (msg) => {
    if (msg.chat.id.toString() !== ADMIN_CHAT_ID) return;
    bot.sendMessage(msg.chat.id, `Bot Auto-Crack đã online.\nSếp cứ việc ném file APK vào đây, tao sẽ tự bóc tách và dùng AI để crack.`);
});

bot.on('document', async (msg) => {
    const chatId = msg.chat.id.toString();
    if (chatId !== ADMIN_CHAT_ID) return;

    const doc = msg.document;
    if (!doc.file_name.endsWith('.apk')) {
        return bot.sendMessage(chatId, 'Chỉ nhận file APK thôi Sếp.');
    }

    const fileName = doc.file_name;
    const workDir = path.join(__dirname, 'workspace');
    const apkPath = path.join(workDir, fileName);
    const outDir = path.join(workDir, 'decompiled');
    const newApkPath = path.join(workDir, `cracked_${fileName}`);

    try {
        bot.sendMessage(chatId, `[1/5] Đang tải file APK...`);
        await fs.ensureDir(workDir);
        const fileLink = await bot.getFileLink(doc.file_id);
        const writer = fs.createWriteStream(apkPath);
        const response = await axios({ url: fileLink, method: 'GET', responseType: 'stream' });
        response.data.pipe(writer);
        await new Promise((resolve, reject) => { writer.on('finish', resolve); writer.on('error', reject); });

        bot.sendMessage(chatId, `[2/5] Đang giải nén (Decompile) bằng APKTool...`);
        // Dùng đường dẫn tuyệt đối của apktool.jar đã cài trong Dockerfile
        await runCmd(`java -jar /app/apktool.jar d "${apkPath}" -o "${outDir}" -f`);

        bot.sendMessage(chatId, `[3/5] Đang tìm kiếm file Smali chứa logic VIP...`);
        // Tìm file Smali (dùng lệnh grep của Linux)
        const grepCmd = `grep -rl -E "isVip|isPremium|checkVip" "${outDir}" || true`;
        const grepRes = await runCmd(grepCmd);
        const targetFiles = grepRes.split('\n').filter(f => f.trim() !== '');
        
        if (targetFiles.length > 0) {
            // Lấy file đầu tiên tìm thấy
            const targetFile = targetFiles[0]; 
            bot.sendMessage(chatId, `Thấy file nghi vấn: ${path.basename(targetFile)}\n[4/5] Đang gửi AI phân tích và sửa code...`);
            
            const originalSmali = await fs.readFile(targetFile, 'utf8');
            // Gọi Agent 1 viết lại code
            let fixedSmali = await callGemini(GEMINI_KEYS[0], `${PROMPT_CRACK}\n\nĐây là code gốc:\n${originalSmali}`);
            
            // Nếu Agent 1 lỗi hoặc từ chối, gọi Agent 2 sửa lại
            if (!fixedSmali || !fixedSmali.includes('.method')) {
                bot.sendMessage(chatId, `Agent 1 thất bại, chuyển sang Agent 2...`);
                fixedSmali = await callGemini(GEMINI_KEYS[1], `${PROMPT_CRACK}\n\nĐây là code gốc:\n${originalSmali}`);
            }

            if (fixedSmali && fixedSmali.includes('.method')) {
                // Xóa các dấu markdown ```smali ``` nếu AI trả về
                const cleanSmali = fixedSmali.replace(/```(smali|java)?\n/g, '').replace(/```/g, '');
                await fs.writeFile(targetFile, cleanSmali, 'utf8');
                bot.sendMessage(chatId, `Đã patch code Smali xong.`);
            } else {
                bot.sendMessage(chatId, `AI không thể sửa code hoặc trả về sai định dạng, build lại bản gốc.`);
            }
        } else {
            bot.sendMessage(chatId, `Không tìm thấy logic VIP nào trong file Smali.`);
        }

        bot.sendMessage(chatId, `[5/5] Đang đóng gói và ký file APK...`);
        await runCmd(`java -jar /app/apktool.jar b "${outDir}" -o "${newApkPath}"`);
        await runCmd(`java -jar /app/uber-apk-signer.jar -a "${newApkPath}"`);

        // File sau khi ký sẽ có tên dạng cracked_xxx-aligned-signed.apk
        const signedApkPath = path.join(workDir, `cracked_${fileName.replace('.apk', '-aligned-signed.apk')}`);
        const finalPath = fs.existsSync(signedApkPath) ? signedApkPath : newApkPath;

        bot.sendMessage(chatId, `CRACK THÀNH CÔNG! Đang gửi file cho Sếp...`);
        await bot.sendDocument(chatId, finalPath, {}, { filename: `Cracked_${fileName}` });

        // Dọn dẹp ổ cứng sau khi xong
        await fs.remove(workDir);

    } catch (error) {
        console.error(error);
        bot.sendMessage(chatId, `Lỗi Auto-Crack: ${error}\n(Có thể file APK bị lỗi, hoặc server thiếu tài nguyên).`);
        await fs.remove(workDir);
    }
});

console.log('Bot Auto-Crack (Docker) đã khởi động...');

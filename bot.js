require("dotenv").config();
const { exec } = require("child_process");
const express = require("express");

// ===== Web Server صغير ليظل البوت awake على Render أو أي استضافة =====
const app = express();
app.get("/", (req, res) => res.send("Bot launcher is online ✅"));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Web server running on port ${PORT}`));

// ===== دالة لتشغيل البوت من index.js =====
const startBot = () => {
    const bot = exec("node index.js"); // تأكد أن ملف الأكواد الرئيسية اسمها index.js

    // طباعة أي شيء يكتبه البوت في الكونسول
    bot.stdout.on("data", data => console.log(data.toString()));
    bot.stderr.on("data", data => console.error(data.toString()));

    // إذا توقف البوت لأي سبب، يعيد تشغيل نفسه بعد 5 ثواني
    bot.on("exit", (code) => {
        console.log(`Bot exited with code ${code}. Restarting...`);
        setTimeout(startBot, 5000);
    });
};

// ===== بدء تشغيل البوت =====
startBot();

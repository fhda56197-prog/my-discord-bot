require("dotenv").config();
const {
    Client,
    GatewayIntentBits,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle
} = require("discord.js");

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.DirectMessages
    ],
    partials: ["CHANNEL"]
});

// تخزين المحادثات النشطة (DM Relay)
const activeDMChats = new Map();

// تخزين رسائل البوت في DM لحذفها لاحقًا
const dmMessages = [];

// رسائل تمت إضافة زر التحدي لها
const sentChallengeMessages = new Set();
// تحديات مقبولة مسبقًا
const acceptedChallenges = new Set();

client.on("clientReady", () => {
    console.log(`Bot is online as ${client.user.tag}`);
});

// الرد في القناة المحددة فقط
client.on("messageCreate", async (message) => {
    if (message.author.bot) return;

    const targetChannel = process.env.TARGET_CHANNEL_ID;
    if (message.channel.id !== targetChannel) return;

    // يسمح فقط بالحروف الإنجليزية والأرقام
    if (!/^[A-Za-z0-9\s]+$/.test(message.content)) return;

    if (sentChallengeMessages.has(message.id)) return;

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`challenge_${message.id}_${message.channel.id}`)
            .setLabel("تحدي اللاعب ⚔️")
            .setStyle(ButtonStyle.Danger)
    );

    await message.reply({
        content: "اضغط على زر **تحدي اللاعب ⚔️** إذا أردت التحدي! 🏹",
        components: [row]
    });

    sentChallengeMessages.add(message.id);
});

// الأزرار
client.on("interactionCreate", async (interaction) => {
    if (!interaction.isButton()) return;

    const customId = interaction.customId;

    // -------------------------
    //     زر التحدي
    // -------------------------
    if (customId.startsWith("challenge_")) {
        const [_, msgId, channelId] = customId.split("_");

        const guildChannel = await client.channels.fetch(channelId);
        const originalMessage = await guildChannel.messages.fetch(msgId);

        const challenger = interaction.user;
        const opponent = originalMessage.author;

        if (challenger.id === opponent.id)
            return interaction.reply({ content: "لا يمكنك تحدي نفسك 😅", ephemeral: true });

        if (acceptedChallenges.has(msgId))
            return interaction.reply({ content: "تم قبول التحدي بالفعل ❌", ephemeral: true });

        // إرسال رسالة DM واحدة للخصم مع زر قبول/رفض
        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`accept_${msgId}_${challenger.id}`)
                .setLabel("قبول التحدي ✅")
                .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
                .setCustomId(`decline_${msgId}_${challenger.id}`)
                .setLabel("رفض التحدي ❌")
                .setStyle(ButtonStyle.Danger)
        );

        try {
            const startDM = await opponent.send({
                content: `📩 لقد تلقيت تحديًا من **${challenger.username}** ⚔️.\nهل تريد قبوله؟`,
                components: [row]
            });

            dmMessages.push(startDM); // حفظ رسالة البوت لحذفها لاحقًا

            await interaction.reply({
                content: `تم إرسال التحدي إلى **${opponent.username}** على الخاص ✅`,
                ephemeral: true
            });

        } catch {
            return interaction.reply({
                content: "لا يمكن إرسال رسالة خاصة للخصم.",
                ephemeral: true
            });
        }
    }

    // -------------------------
    //   زر قبول / رفض التحدي
    // -------------------------
    if (customId.startsWith("accept_") || customId.startsWith("decline_")) {
        const [action, msgId, challengerId] = customId.split("_");

        const challenger = await client.users.fetch(challengerId);
        const opponent = interaction.user;

        if (action === "decline") {
            return interaction.reply({
                content: "❌ لقد رفضت التحدي.",
                ephemeral: true
            });
        }

        // قبول التحدي
        acceptedChallenges.add(msgId);

        // بدء شات DM Relay
        const challengerDM = await challenger.createDM();
        const opponentDM = await opponent.createDM();

        // رسالة بدء التحدي
        const startMsg1 = await challengerDM.send(`🎮 بدأ التحدي بينك وبين **${opponent.username}**!`);
        const startMsg2 = await opponentDM.send(`🎮 بدأ التحدي بينك وبين **${challenger.username}**!`);

        dmMessages.push(startMsg1, startMsg2);

        // تخزين الجلسة
        activeDMChats.set(challenger.id, opponent.id);
        activeDMChats.set(opponent.id, challenger.id);

        await interaction.reply({
            content: "تم قبول التحدي! تم فتح محادثة خاصة بينكما لمدة 5 دقائق ⏳",
            ephemeral: true
        });

        // مؤقت 5 دقائق لحذف جميع رسائل البوت
        setTimeout(async () => {
            for (const msg of dmMessages) {
                try { await msg.delete(); } catch {}
            }
            try {
                await challengerDM.send("⏳ انتهى وقت التحدي. كل الرسائل تم مسحها.");
                await opponentDM.send("⏳ انتهى وقت التحدي. كل الرسائل تم مسحها.");
            } catch {}
            dmMessages.length = 0;
            activeDMChats.delete(challenger.id);
            activeDMChats.delete(opponent.id);
        }, 5 * 60 * 1000);
    }
});

// -------------------------
//       DM Relay
// -------------------------
client.on("messageCreate", async (message) => {
    if (message.author.bot) return;

    if (message.channel.type === 1) { // DM
        const partnerId = activeDMChats.get(message.author.id);

        if (partnerId) {
            const partner = await client.users.fetch(partnerId);
            const partnerDM = await partner.createDM();

            const sent1 = await message.channel.send(`**${message.author.username}:** ${message.content}`);
            const sent2 = await partnerDM.send(`**${message.author.username}:** ${message.content}`);

            dmMessages.push(sent1, sent2);
        }
    }
});

client.login(process.env.DISCORD_TOKEN);

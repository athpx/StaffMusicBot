# StaffMusicBot

**Language / ภาษา:** [English](#english) | [ภาษาไทย](#thai)

<p align="left">
  <img src="https://img.shields.io/badge/Node.js-22.5%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 22.5+" />
  <img src="https://img.shields.io/badge/discord.js-v14-5865F2?style=for-the-badge&logo=discord&logoColor=white" alt="discord.js v14" />
  <img src="https://img.shields.io/badge/Database-SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/License-MIT-black?style=for-the-badge" alt="MIT License" />
</p>

---

<a id="english"></a>

An all-in-one, multi-server **Discord Staff Moderation, Auto-Moderation, Support Ticket, Community Management, Full Audit Log, and Standalone Music Bot** powered by **Node.js**, **`discord.js` v14**, **`@discordjs/voice`**, **`FFmpeg`**, **`yt-dlp`**, and built-in **`node:sqlite`**.

---

## Features

- **🛡️ Staff Moderation & Strike Thresholds:** Full moderation suite (`/warn`, `/kick`, `/ban`, `/tempban`, `/softban`, `/unban`, `/timeout`, `/untimeout`, `/purge`, `/lock`, `/unlock`, `/slowmode`, `/nick`, `/case`) with role-hierarchy safety checks, sequential case IDs, automatic temp-ban expiration scheduler, and configurable warning strike thresholds (auto-timeout, kick, temp-ban, or ban at *X* warnings).
- **🤖 Auto-Moderation (`/automod`):** Sliding-window Anti-Spam, external Discord Anti-Invite filter (allows your own server invites), Anti-Scam / Phishing link detection, custom Bad-Word filter, and channel/role/domain whitelisting.
- **🎫 Support Tickets & HTML Transcripts (`/ticket`):** Category dropdown panel → popup modal → private ticket channels with **Claim**, **Save Transcript**, and **Close** buttons, exporting dark-theme `.html` and `.txt` transcripts automatically on close.
- **👋 Welcome, Goodbye, Auto-Role & Self-Roles (`/welcome`, `/selfrole`):** Rich Welcome & Goodbye embed cards with template placeholders (`{user}`, `{username}`, `{server}`, `{memberCount}`), automatic role on join, and interactive button or dropdown Self-Role panels.
- **📋 Full 6-Category Audit Logs (`/logs`):** Route `messages`, `voice`, `members`, `roles`, `moderation`, and `server` logs to one unified channel (`/logs set-all`) or separate channels (`/logs set`).
- **🎵 Standalone Music Engine & Live Controls (`/play`, `/nowplaying`, ...):** Stream YouTube (search, videos, playlists), Spotify (tracks, albums, playlists — no API keys required), SoundCloud, and direct audio URLs with a rich Now-Playing card (`Pause/Resume`, `Skip`, `Stop`, `Loop`, `Shuffle`, `Vol -10%`/`+10%`, `Queue`).
- **🎛️ 7 Real-Time FFmpeg Audio Filters (`/filter`):** Switch filters mid-song without losing your playback timestamp: `Normal (Off)`, `Bassboost`, `Nightcore`, `Vaporwave`, `8D Audio`, `Karaoke`, and `Normalizer`.
- **💾 Zero-Setup Local SQLite Database:** Uses Node's built-in `node:sqlite` in WAL mode (`./data/bot.sqlite`) — no external database server or C++ native build tools required.

---

## Project Structure

```text
StaffMusicBot/
├── bin/                          # Auto-downloaded yt-dlp binary (gitignored)
├── data/                         # SQLite database & saved HTML transcripts (gitignored)
├── scripts/
│   └── setup-ytdlp.js            # Automatically downloads & verifies yt-dlp binary
├── src/
│   ├── index.js                  # Bot entrypoint, Client intents & graceful shutdown
│   ├── config.js                 # Environment variable loader & defaults
│   ├── deploy-commands.js        # Slash command loader & REST deployer
│   ├── database/
│   │   └── db.js                 # node:sqlite schema migrations & query helpers
│   ├── utils/
│   │   ├── duration.js           # Duration & seek timestamp parsers/formatters
│   │   ├── embeds.js             # Embed builders, color palette & progress bar
│   │   ├── permissions.js        # Staff/DJ role checks & role hierarchy guard
│   │   ├── modLogger.js          # Mod case creation & audit log dispatcher
│   │   ├── transcript.js         # Dark-mode HTML & plain-text transcript renderer
│   │   └── scheduler.js          # Background temp-ban expiration worker
│   ├── automod/
│   │   └── engine.js             # Anti-spam, anti-invite, anti-scam & bad-word engine
│   ├── music/
│   │   ├── filters.js            # 7 real-time FFmpeg audio filter presets
│   │   ├── ytdlp.js              # yt-dlp binary resolver & stream spawner
│   │   ├── spotify.js            # Zero-key Spotify track/album/playlist resolver
│   │   ├── resolver.js           # Unified YouTube / Spotify / SoundCloud / URL resolver
│   │   ├── GuildQueue.js         # Per-guild voice player, FFmpeg seek/filter & UI card
│   │   └── MusicManager.js       # Multi-guild queue registry & interaction handler
│   ├── commands/
│   │   ├── general/              # help.js, ping.js, config.js
│   │   ├── moderation/           # warn, kick, ban, tempban, softban, unban, timeout,
│   │   │                         # untimeout, purge, lock, unlock, slowmode, nick, case
│   │   ├── automod/              # automod.js
│   │   ├── community/            # ticket.js, welcome.js, selfrole.js
│   │   ├── logs/                 # logs.js
│   │   └── music/                # play, pause, resume, skip, stop, leave, nowplaying,
│   │                             # queue, volume, loop, shuffle, seek, remove, filter
│   └── events/                   # ready, interactionCreate, message*, voiceStateUpdate,
│                                 # guildMember*, guildBan*, roleEvents, channelEvents
├── tests/
│   └── verify.test.js            # Automated verification suite (node --test)
├── .env.example                  # Environment configuration template
├── .gitignore                    # Ignores .env, node_modules/, bin/, data/
├── LICENSE                       # MIT License
├── package.json
└── README.md                     # Documentation (English / ภาษาไทย)
```

---

## Slash Commands Reference (36 Commands)

| Category | Commands |
| :--- | :--- |
| **General & Config** | `/help`, `/ping`, `/config view\|staffrole\|djrole` |
| **Moderation** | `/warn`, `/kick`, `/ban`, `/tempban`, `/softban`, `/unban`, `/timeout`, `/untimeout`, `/purge`, `/lock`, `/unlock`, `/slowmode`, `/nick`, `/case` |
| **Auto-Mod** | `/automod status\|toggle\|antispam\|badword-*\|whitelist-*` |
| **Tickets & Community** | `/ticket`, `/welcome`, `/selfrole` |
| **Audit Logs** | `/logs set-all\|set\|disable\|status` |
| **Music & Filters** | `/play`, `/nowplaying`, `/pause`, `/resume`, `/skip`, `/stop`, `/leave`, `/queue`, `/volume`, `/loop`, `/shuffle`, `/seek`, `/remove`, `/filter` |

---

## Getting Started (Local Setup)

### 1. Prerequisites
- **Node.js 22.5+** (required for built-in `node:sqlite`)
- **FFmpeg** installed and available on your system `PATH`

### 2. Clone & Install
```bash
git clone https://github.com/athpx/StaffMusicBot.git
cd StaffMusicBot
npm install
npm run setup
```
`npm run setup` checks your `PATH` and automatically downloads the latest official `yt-dlp` binary into `./bin/`.

### 3. Discord Developer Portal Setup
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and create an Application → **Bot**.
2. Copy your **Bot Token** (`DISCORD_TOKEN`) and **Application ID** (`CLIENT_ID`).
3. Under **Bot → Privileged Gateway Intents**, enable:
   - **Server Members Intent**
   - **Message Content Intent**
4. Under **OAuth2 → URL Generator**, select scopes `bot` and `applications.commands`, grant **Administrator** (or required Moderation, Manage Channels/Roles/Messages, Connect, and Speak permissions), and invite the bot to your server.

### 4. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your credentials:
```bash
cp .env.example .env
```
```env
DISCORD_TOKEN=your_discord_bot_token_here
CLIENT_ID=your_discord_application_client_id_here
GUILD_ID=optional_test_server_id_for_instant_deploy
AUTO_DEPLOY_COMMANDS=true
DEFAULT_VOLUME=80
AUTO_LEAVE_SECONDS=180
```

### 5. Deploy Commands, Test & Start
```bash
npm test      # Run automated verification suite (12 checks)
npm run deploy
npm start
```

---

## Security Best Practices

- **Never commit `.env`** or paste your `DISCORD_TOKEN` into source files. `.env` is already listed in `.gitignore`.
- If a bot token is ever exposed in logs or Git history, **reset/regenerate the Bot Token immediately** in the Discord Developer Portal.
- Place the bot's highest role **above** any roles it needs to moderate, auto-assign, or manage via Self-Role panels.

---

## License & Attribution

StaffMusicBot is open-source software licensed under the [MIT License](LICENSE).

Anyone is welcome to freely use, copy, modify, merge, publish, distribute, and fork this project — please preserve credit and attribution to **Athip Pijarana ([@athpx](https://github.com/athpx))** in all copies, forks, or substantial portions of the software.

---

<a id="thai"></a>

## StaffMusicBot (ภาษาไทย)

บอท Discord แบบครบวงจร (All-in-One) ที่รวมทั้ง **ระบบ Staff Moderation, Auto-Mod, ระบบ Ticket พร้อม Transcript HTML, ระบบต้อนรับ/รับยศอัตโนมัติ, Audit Logs ครบ 6 หมวด และระบบเล่นเพลงพร้อม Audio Filter แบบเรียลไทม์** ไว้ในบอทตัวเดียว พัฒนาด้วย **Node.js**, **`discord.js` v14**, **`@discordjs/voice`**, **`FFmpeg`**, **`yt-dlp`** และ **`node:sqlite`**

---

### ฟีเจอร์หลัก

- **🛡️ ระบบจัดการและลงโทษสมาชิก (Staff Moderation):** ครบทั้ง `/warn` (ตั้ง Auto-Punishment เมื่อครบจำนวน Warn เช่น Timeout / Kick / Temp-Ban / Ban อัตโนมัติ), `/kick`, `/ban`, `/tempban` (ปลดแบนอัตโนมัติเมื่อครบเวลา), `/softban`, `/unban`, `/timeout`, `/untimeout`, `/purge` (ลบข้อความแบบกรองผู้ใช้ บอท หรือคำค้นหาได้), `/lock`, `/unlock`, `/slowmode`, `/nick` และ `/case` สำหรับดู/แก้ไขประวัติเคส
- **🤖 ระบบป้องกันอัตโนมัติ (Auto-Moderation `/automod`):** ป้องกันสแปมข้อความ (Anti-Spam), บล็อกลิงก์เชิญ Discord ภายนอก (อนุญาตลิงก์ของเซิร์ฟเวอร์ตัวเอง), ตรวจจับลิงก์สแกม/ฟิชชิ่ง, กรองคำหยาบ พร้อมระบบ Whitelist ยกเว้นช่อง ยศ หรือโดเมนได้
- **🎫 ระบบ Ticket & Transcript (`/ticket`):** สร้างป้ายเมนูเลือกหมวดหมู่ → เด้ง Modal กรอกรายละเอียด → สร้างห้อง Ticket ส่วนตัว พร้อมปุ่ม **Claim**, **Save Transcript** และ **Close** (บันทึกไฟล์ประวัติแชทเป็นทั้ง `.html` โทนมืดและ `.txt` อัตโนมัติเมื่อปิด Ticket)
- **👋 ระบบต้อนรับ, Auto-Role และปุ่มรับยศ (`/welcome`, `/selfrole`):** การ์ดต้อนรับ/อำลา รองรับตัวแปร `{user}`, `{username}`, `{server}`, `{memberCount}`, แจกยศอัตโนมัติเมื่อเข้าเซิร์ฟเวอร์ และสร้างป้ายกดรับยศได้ทั้งแบบปุ่ม (Buttons) และ Dropdown Menu
- **📋 ระบบบันทึก Log ครบทุกหมวด (`/logs`):** ตั้งค่าส่ง Log แยกหมวดหรือรวมห้องเดียวได้ครบทั้ง `messages` (ลบ/แก้ไขข้อความ), `voice` (เข้า-ออก/ย้าย/Mute/Deaf), `members` (เข้า-ออก/เปลี่ยนชื่อ/เปลี่ยนยศ/Timeout), `roles`, `moderation` และ `server`
- **🎵 ระบบเล่นเพลง Standalone (`/play`, `/nowplaying`, ...):** เล่นเพลงได้โดยไม่ต้องรันเซิร์ฟเวอร์ Lavalink แยก รองรับ **YouTube** (ค้นหา/วิดีโอ/เพลย์ลิสต์), **Spotify** (Track/Album/Playlist โดยไม่ต้องใช้ Spotify API Key), **SoundCloud** และลิงก์ไฟล์เสียงตรง พร้อมการ์ด Now Playing ที่มีปุ่ม `Pause/Resume`, `Skip`, `Stop`, `Loop`, `Shuffle`, `Vol -10%`/`+10%` และ `Queue`
- **🎛️ เอฟเฟกต์เสียง FFmpeg แบบเรียลไทม์ 7 แบบ (`/filter`):** สลับ Filter กลางเพลงได้ทันทีโดยไม่รีเซ็ตเวลาเพลง: `Normal (Off)`, `Bassboost`, `Nightcore`, `Vaporwave`, `8D Audio`, `Karaoke` และ `Normalizer`
- **💾 ฐานข้อมูล SQLite ในตัว:** ใช้ `node:sqlite` (WAL mode) เก็บข้อมูลลงไฟล์ `./data/bot.sqlite` ไม่ต้องติดตั้งฐานข้อมูลภายนอกหรือคอมไพล์ C++ เพิ่ม

---

### โครงสร้างโปรเจกต์

```text
StaffMusicBot/
├── bin/                          # ที่เก็บไฟล์ yt-dlp ที่ดาวน์โหลดอัตโนมัติ (ไม่รวมใน Git)
├── data/                         # ไฟล์ฐานข้อมูล SQLite และ Transcript HTML (ไม่รวมใน Git)
├── scripts/
│   └── setup-ytdlp.js            # สคริปต์ดาวน์โหลดและตรวจสอบ yt-dlp อัตโนมัติ
├── src/
│   ├── index.js                  # จุดเริ่มต้นของบอท, Gateway Intents และ Graceful Shutdown
│   ├── config.js                 # โหลดค่าตัวแปรจากไฟล์ .env
│   ├── deploy-commands.js        # สคริปต์ลงทะเบียน Slash Commands
│   ├── database/
│   │   └── db.js                 # โครงสร้างตาราง SQLite และฟังก์ชันจัดการข้อมูล
│   ├── utils/                    # ตัวช่วยแปลงเวลา, Embed, เช็กยศ, Log, Transcript, Scheduler
│   ├── automod/
│   │   └── engine.js             # ระบบประมวลผล Anti-Spam, Anti-Invite, Anti-Scam และ Bad Words
│   ├── music/                    # ตัวเล่นเพลง FFmpeg, yt-dlp, Spotify, Queue และ Audio Filters
│   ├── commands/                 # คำสั่ง Slash Commands ทั้ง 36 คำสั่ง แยกตามหมวดหมู่
│   └── events/                   # Event Listeners (ข้อความ, ห้องเสียง, สมาชิก, ยศ, แบน, ห้อง)
├── tests/
│   └── verify.test.js            # ชุดทดสอบอัตโนมัติ (node --test)
├── .env.example                  # ไฟล์ตัวอย่างสำหรับตั้งค่า Token และตัวแปรระบบ
├── .gitignore                    # รายการไฟล์ที่ยกเว้นไม่ให้อัปโหลดขึ้น Git
├── LICENSE                       # สัญญาอนุญาต MIT License
├── package.json
└── README.md                     # คู่มือการใช้งาน (English / ภาษาไทย)
```

---

### รวมคำสั่ง Slash Commands (36 คำสั่ง)

| หมวดหมู่ | คำสั่ง |
| :--- | :--- |
| **ทั่วไป & ตั้งค่า** | `/help`, `/ping`, `/config view\|staffrole\|djrole` |
| **Staff Moderation** | `/warn`, `/kick`, `/ban`, `/tempban`, `/softban`, `/unban`, `/timeout`, `/untimeout`, `/purge`, `/lock`, `/unlock`, `/slowmode`, `/nick`, `/case` |
| **Auto-Mod** | `/automod status\|toggle\|antispam\|badword-*\|whitelist-*` |
| **Ticket & ชุมชน** | `/ticket`, `/welcome`, `/selfrole` |
| **Audit Logs** | `/logs set-all\|set\|disable\|status` |
| **เพลง & Filters** | `/play`, `/nowplaying`, `/pause`, `/resume`, `/skip`, `/stop`, `/leave`, `/queue`, `/volume`, `/loop`, `/shuffle`, `/seek`, `/remove`, `/filter` |

---

### วิธีติดตั้งและใช้งานในเครื่อง (Local Setup)

1. **เตรียมความพร้อมของเครื่อง:**
   - ติดตั้ง **Node.js เวอร์ชัน 22.5 ขึ้นไป** (รองรับ `node:sqlite` ในตัว)
   - ติดตั้ง **FFmpeg** และเพิ่มลงใน `PATH` ของระบบ

2. **โคลนโปรเจกต์และติดตั้งไลบรารี:**
   ```bash
   git clone https://github.com/athpx/StaffMusicBot.git
   cd StaffMusicBot
   npm install
   npm run setup
   ```
   *(คำสั่ง `npm run setup` จะดาวน์โหลด `yt-dlp` เวอร์ชันล่าสุดมาเก็บไว้ในโฟลเดอร์ `bin/` ให้อัตโนมัติ)*

3. **ตั้งค่าใน Discord Developer Portal:**
   - เข้าไปที่ [Discord Developer Portal](https://discord.com/developers/applications) สร้าง Application → ไปที่เมนู **Bot**
   - คัดลอก **Bot Token** (`DISCORD_TOKEN`) และ **Application ID** (`CLIENT_ID`)
   - เปิด **Privileged Gateway Intents** ทั้ง 2 ตัวนี้:
     - **Server Members Intent**
     - **Message Content Intent**
   - ไปที่ **OAuth2 → URL Generator** ติ๊ก Scopes `bot` และ `applications.commands` แล้วเลือกสิทธิ์ **Administrator** (หรือสิทธิ์ Moderation, Manage Channels/Roles/Messages, Connect, Speak) เพื่อเชิญบอทเข้าเซิร์ฟเวอร์

4. **ตั้งค่าไฟล์ `.env`:**
   ```bash
   cp .env.example .env
   ```
   เปิดไฟล์ `.env` แล้วใส่ค่า `DISCORD_TOKEN` และ `CLIENT_ID` ของคุณ (แนะนำให้ใส่ `GUILD_ID` หากต้องการให้คำสั่งอัปเดตทันทีในเซิร์ฟเวอร์ทดสอบ)

5. **ทดสอบ ลงทะเบียนคำสั่ง และเปิดใช้งานบอท:**
   ```bash
   npm test
   npm run deploy
   npm start
   ```

---

### คำแนะนำด้านความปลอดภัย

- **ห้ามอัปโหลดไฟล์ `.env`** หรือใส่ `DISCORD_TOKEN` ลงในโค้ดโดยตรง (ไฟล์ `.env` ถูกเพิ่มใน `.gitignore` แล้ว)
- หากเคยทำ Bot Token หลุดขึ้น Git หรือหน้าจอสาธารณะ ให้รีบกด **Reset Token** ใน Discord Developer Portal ทันที
- อย่าลืมลากยศของบอทใน Discord Server Settings ให้อยู่ **สูงกว่า** ยศของสมาชิกที่ต้องการให้บอทจัดการ (Kick/Ban/Timeout/Self-Role/Auto-Role)

---

### สัญญาอนุญาตและเครดิต (License & Attribution)

StaffMusicBot เป็นโปรเจกต์ Open-Source ภายใต้สัญญาอนุญาต [MIT License](LICENSE)

เปิดกว้างให้ทุกคนนำไปใช้งาน คัดลอก ดัดแปลง แก้ไข หรือ Fork ต่อยอดได้ฟรี — กรุณาคงข้อความแสดงเครดิตและลิขสิทธิ์ของผู้พัฒนา **Athip Pijarana ([@athpx](https://github.com/athpx))** ไว้ในสำเนาหรือโปรเจกต์ที่นำไปพัฒนาต่อด้วยครับ

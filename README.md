![Ten helpers fan out from Opal’s glowing orb, including a one-eyed hand, a pixel cactus and a scowling lightning bolt](plan/images/readme/opal.jpg)

**Opal is a personal app that grows with you.** Tell Opal what you want to keep track of. It brings in helpers to build pages you can use and edit, from a reading list to a dashboard for your day.

## Install Opal on your Mac

1. Open the **Apple menu** and choose **About This Mac**. Look for **Chip** or **Processor**.
2. Open the [latest Mac release](https://github.com/heysami/egg/releases/latest) and expand **Assets**.
   - **Apple silicon** (M1 or later) — download `Opal-arm64.zip`.
   - **Intel** — download `Opal-x64.zip`.
3. Double-click the ZIP in Finder. Drag **Opal** into **Applications**, then double-click it there. If macOS blocks it, use one of the options below.
4. Stay online while **Setting up** downloads what Opal needs. If the download stops, reconnect and click **Try again**.

### If macOS blocks the first launch

Apple hasn’t notarized Opal yet. Use these steps only for a verification warning and only if you trust the copy from this repository. If macOS reports malware or says the app is damaged, stop and [check Apple’s guidance](https://support.apple.com/en-us/102445).

**In System Settings** — Dismiss the alert and open **Privacy & Security**. Scroll to **Security**, click **Open Anyway** next to Opal, then confirm **Open**.

**Or use Terminal** — Press **Command-Space**, type **Terminal**, and press **Return**. Paste these lines and press **Return** to remove the quarantine flag from Opal and its contents, then launch it.

```sh
xattr -dr com.apple.quarantine "/Applications/Opal.app"
open "/Applications/Opal.app"
```

<p align="center">
  <img src="plan/images/readme/install.jpg" width="320" alt="Opal downloading the components it needs on first launch">
</p>

## First launch

You can skip **Voice** and **Connections**. If you quit during setup, Opal remembers your step. Click a screenshot below to enlarge it.

### 1. Model

Choose **ChatGPT** (including Free) or **Claude** (Pro or Max). Click **Sign in** and follow the prompts. If you prefer to pay by use, choose **API**, paste an OpenAI or Anthropic key, and click **Check**. One key is enough.

Wait for a checkmark beside **Opal answers**. Click **Next**, review which model handles each job, then click **Next** again. You can keep the defaults.

<p align="center">
  <a href="plan/images/readme/model.jpg"><img width="49%" src="plan/images/readme/model.jpg" alt="Model options and the ChatGPT sign-in button"></a>
  <a href="plan/images/readme/roles.jpg"><img width="49%" src="plan/images/readme/roles.jpg" alt="Model review showing thinking, limits, cloud, images and voice"></a>
</p>

### 2. Voice

Choose **On this Mac** for local voice. Allow microphone access, click **Install**, then say hello when Opal starts listening. Wait for its reply and click **Next**.

For **GPT-Live**, use an eligible ChatGPT sign-in or enter a pay-as-you-go OpenAI key when asked. Allow the microphone and say hello, then click **Next**. To type instead, click **Skip**.

### 3. Connections

Sign in to **Opal** to use cloud helpers, websites or payments. This is separate from your model sign-in. You can also pair a chat app, connect apps like Gmail or Google Drive, or add a card after signing in.

Click **Skip** to leave the rest for later, or **Next** if you completed everything. To revisit these choices, click **More** (the arrow at the top right) and open **Settings**.

<p align="center">
  <a href="plan/images/readme/voice.jpg"><img width="49%" src="plan/images/readme/voice.jpg" alt="Voice setup with On this Mac selected and the Install button visible"></a>
  <a href="plan/images/readme/connections.jpg"><img width="49%" src="plan/images/readme/connections.jpg" alt="Connections with Opal sign-in, chat, apps, card and Skip"></a>
</p>

### 4. Your name

Enter what Opal should call you. Pick a colour and appearance if you like, then click **Begin**. Opal opens your first workspace, **Home**.

<p align="center">
  <a href="plan/images/readme/name.jpg"><img width="49%" src="plan/images/readme/name.jpg" alt="Your name and appearance options with Begin enabled"></a>
  <a href="plan/images/readme/home.jpg"><img width="49%" src="plan/images/readme/home.jpg" alt="Home with a first request typed below Opal’s orb"></a>
</p>

## Try your first request

Click the bar at the bottom, even if it says **Muted**. Type a request and press **Return**, or unmute the microphone and speak.

> Build a reading list with a star rating for each book.

Once the list appears, add a book. Then ask Opal to show the books you haven’t finished yet.

[Connect apps and set priorities with Heartbeat](plan/heartbeat-guide.md)

<details>
<summary>Run from source on a Mac</summary>

With Node.js 26 or later and pnpm 10, run these commands from the repository root.

```sh
pnpm install
pnpm staging
```

Open [127.0.0.1:4318](http://127.0.0.1:4318) in Chrome 157 or later. Staging keeps its own workspaces and settings in `.staging/`. Press **Control-C** in Terminal to stop it.

See [AGENTS.md](AGENTS.md) for development and release commands.

</details>

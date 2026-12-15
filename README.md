![Ten helpers fan out from Opal’s glowing orb, including a one-eyed hand, a pixel cactus and a scowling lightning bolt](docs/images/opal.jpg)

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
  <img src="docs/images/install.jpg" width="320" alt="Opal downloading the components it needs on first launch">
</p>

## First launch

You can skip **Voice** and **Connections**. If you quit during setup, Opal remembers your step. Click a screenshot below to enlarge it.

### 1. Model

Choose **ChatGPT** (including Free) or **Claude** (Pro or Max). Click **Sign in** and follow the prompts. If you prefer to pay by use, choose **API**, paste an OpenAI or Anthropic key, and click **Check**. One key is enough.

Wait for a checkmark beside **Opal answers**. Click **Next**, review which model handles each job, then click **Next** again. You can keep the defaults.

<p align="center">
  <a href="docs/images/model.jpg"><img width="49%" src="docs/images/model.jpg" alt="Model options and the ChatGPT sign-in button"></a>
  <a href="docs/images/roles.jpg"><img width="49%" src="docs/images/roles.jpg" alt="Model review showing thinking, limits, cloud, images and voice"></a>
</p>

### 2. Voice

Choose **On this Mac** for local voice. Allow microphone access, click **Install**, then say hello when Opal starts listening. Wait for its reply and click **Next**.

For **GPT-Live**, use an eligible ChatGPT sign-in or enter a pay-as-you-go OpenAI key when asked. Allow the microphone and say hello, then click **Next**. To type instead, click **Skip**.

### 3. Connections

Sign in to **Opal** to use cloud helpers, websites or payments. This is separate from your model sign-in. You can also pair a chat app, connect apps like Gmail or Google Drive, or add a card after signing in.

Click **Skip** to leave the rest for later, or **Next** if you completed everything. To revisit these choices, click **More** (the arrow at the top right) and open **Settings**.

<p align="center">
  <a href="docs/images/voice.jpg"><img width="49%" src="docs/images/voice.jpg" alt="Voice setup with On this Mac selected and the Install button visible"></a>
  <a href="docs/images/connections.jpg"><img width="49%" src="docs/images/connections.jpg" alt="Connections with Opal sign-in, chat, apps, card and Skip"></a>
</p>

If an app is missing, say **OK** to Opal’s setup question or open the guide in the bell. Finish connecting in **Apps**. A paused task continues after verification. **Not now** leaves it for later. A saved canvas card can remain after disconnection. Helpers may ask separately to use an account. Each purchase needs its own wallet approval.

If a cloud helper needs model access, open **Waiting for you** at the top right on your Mac. Choose **Sign in** for that helper’s computer or **Add API key** for the selected provider. The card stays until the computer confirms access. Work waiting to start then continues automatically. Choose **Retry setup** if the computer could not finish setup.

The shared cloud allows **20 cloud computers per Opal account**. Open **Settings → Cloud → Manage helpers** or choose **Manage helpers** in the bell. Choose a helper to **Let go** or **Merge** into another. Review the merge in the bell. Once a slot is free, choose **Retry setup**.

After a local reset, **Release computer** stops a saved computer with no local helper and keeps its files. This needs the original Opal connection and workspace name. Computers on other copies count toward the limit and are managed there.

The bell keeps questions across chats. It also opens stalled tasks in **Work**, failed builds in **Growth** and creature previews awaiting your decision. Opening a card leaves the decision to you.

### 4. Your name

Enter what Opal should call you. Pick a colour and appearance if you like, then click **Begin**. Opal opens your first workspace, **Home**.

<p align="center">
  <a href="docs/images/name.jpg"><img width="49%" src="docs/images/name.jpg" alt="Your name and appearance options with Begin enabled"></a>
  <a href="docs/images/home.jpg"><img width="49%" src="docs/images/home.jpg" alt="Home with a first request typed below Opal’s orb"></a>
</p>

## Try your first request

Click the bar at the bottom, even if it says **Muted**. Type a request and press **Return**, or unmute the microphone and speak.

> Build a reading list with a star rating for each book.

Once the list appears, add a book. Then ask Opal to show the books you haven’t finished yet.

## Guides

- [Connect apps and set priorities with Heartbeat](docs/heartbeat-guide.md)
- [Track spending and compare periods](docs/spending-charts.md)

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

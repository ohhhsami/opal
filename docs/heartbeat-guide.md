# Let Opal watch what matters

## Connect an app

Ask Opal a question such as “What’s the latest email about the Spring launch?” If Gmail needs setup, open the **Waiting for you** bell at the top right on your Mac. Expand **Setup guide** for the steps, then choose **Open Apps** or **Open Settings**.

Closing the card keeps it in the bell. It leaves when Opal confirms setup or you choose **Not now**. The guide stays in chat.

1. On the Apps page, search for the app. Select **Linear** to sign in, or **GitHub** to enter the requested access token. For GitHub notifications, the token needs notification access.
2. For **Gmail** or **Google Calendar**, check **Connected** first. A saved website sign-in is enough for a one-time lookup. If needed, choose the app under **Personal**, sign in, then return to Opal and select **Save my sign in**.
3. Return to your conversation and ask for the lookup. **Use saved sign-in** asks for permission to open the site with the session you already saved.

## Choose what Heartbeat checks

Heartbeat checks GitHub and Linear. Gmail and Google Calendar use your saved website sign-in when you ask for a lookup. There is no second sign-in or automatic check for either Google app.

In **Settings → Helpers → Work**, set **Heartbeat** to **15 min**. Under **Heartbeat apps**, select the connected apps you want it to check. Background checks require the updated cloud worker. If you run your own worker, use **Settings → General → Connections → Cloud → Update** when an update is available.

| App | What can bring a nudge |
|---|---|
| GitHub | A review request, assignment, mention, or priority match on an issue or pull request you participate in |
| Linear | An in-progress issue assigned to you that is urgent, due by tomorrow, or matches a priority |

Leave Opal running. When something qualifies, its card appears in the bell. Open the item in its app or choose **Not now**. Selecting the app again in **Heartbeat apps** turns its checks off.

## Tell Opal what matters

Open **Settings → General → Priorities → Edit** and add a project or topic in words that appear in its updates, such as **Spring launch**. Each workspace has its own priorities.

Opal can also pick up work you return to. For example, asking about meetings on two separate days can surface **Calendar** as a priority. The profile shows which priorities you added and how many days of requests support a learned topic. You can edit or remove a priority, or turn learning off and keep the ones you entered yourself.

## Try it

Ask “Can you keep an eye on my Linear issues for the Spring launch?” Once you enable Linear checks, a matching issue can bring an **Open Linear** card.

## Existing routines

Older app event triggers appear as **inactive**. They no longer start routines. You can run those routines manually or edit them to add a schedule. Other triggers on the same routine keep working.

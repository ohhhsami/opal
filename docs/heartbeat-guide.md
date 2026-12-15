# Let Opal watch what matters

## Connect an app

Ask Opal a question such as “What’s the latest email about the Spring launch?” If Gmail would help and needs setup, Opal offers a guide in that conversation. Expand **Setup guide** to see the steps, then use its button to open the right control. You can also go directly to **Settings → General → Connections → Apps**.

1. On the Apps page, search for the app. Select **Linear** to sign in, or **GitHub** to enter the requested access token. For GitHub notifications, the token needs notification access.
2. For **Gmail** or **Google Calendar**, select **Composio** first if it needs a key. **Get it** opens the provider. Enter the key on the Apps page, then search for the Google app, choose **Connect**, and finish signing in.
3. Check that the app appears under **Connected**, then return to your conversation. For a one-time lookup, ask your question again.

## Choose what Heartbeat checks

In **Settings → Helpers → Work**, set **Heartbeat** to **15 min**. Under **Heartbeat apps**, select the connected apps you want it to check. Background checks require the updated cloud worker. If you run your own worker, use **Settings → General → Connections → Cloud → Update** when an update is available.

| App | What can bring a nudge |
|---|---|
| Gmail | An unread inbox message that matches a priority or carries an importance signal |
| Google Calendar | A primary-calendar event starting in the next hour, or a matching event in the next day |
| GitHub | A review request, assignment, mention, or priority match on an issue or pull request you participate in |
| Linear | An in-progress issue assigned to you that is urgent, due by tomorrow, or matches a priority |

Leave Opal running. When something qualifies, its card appears in the bell. Open the item in its app or choose **Not now**. Selecting the app again in **Heartbeat apps** turns its checks off.

## Tell Opal what matters

Open **Settings → General → Priorities → Edit** and add a project or topic in words that appear in its updates, such as **Spring launch**. Each workspace has its own priorities.

Opal can also pick up work you return to. For example, asking about meetings on two separate days can surface **Calendar** as a priority. The profile shows which priorities you added and how many days of requests support a learned topic. You can edit or remove a priority, or turn learning off and keep the ones you entered yourself.

## Try it

Ask “Can you keep an eye on Spring launch emails?” With Gmail connected and background checks off, Opal can guide you to the Gmail switch. Once checks are on, a matching unread message can bring an **Open Gmail** card. Opening it takes you to Gmail to decide what to do.

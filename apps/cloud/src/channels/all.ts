// Every chat channel the worker has, by name. A new channel is an adapter here and a row in CHANNEL_INFO.
import type { ChannelName } from "@egg/schema";
import type { Adapter } from "./adapter.ts";
import { callAdapter, type CallDeps } from "./call.ts";
import { email, type Mailer } from "./email.ts";
import { googleChat } from "./google-chat.ts";
import { line } from "./line.ts";
import { slack } from "./slack.ts";
import { sms } from "./sms.ts";
import { teams } from "./teams.ts";
import { telegram } from "./telegram.ts";

export function adapters(env: { EMAIL?: Mailer }, fetcher: typeof fetch = fetch, now: () => number = Date.now, calls?: CallDeps): Record<ChannelName, Adapter> {
  return { telegram: telegram(fetcher), email: email(env.EMAIL), slack: slack(fetcher, now), teams: teams(fetcher, now), "google-chat": googleChat(fetcher, now), line: line(fetcher, now), sms: sms(fetcher), call: callAdapter(fetcher, now, calls) };
}

import { randomUUID } from 'node:crypto';
import { FakeEmailProvider } from './email';
import { FakePushProvider, type PushMessage, type PushTicket } from './push';
import { FakeSmsProvider } from './sms';

export type OutboxChannel = 'push' | 'sms' | 'email';

export interface OutboxMessage {
  id: string;
  at: string;
  channel: OutboxChannel;
  /** Push token, phone number or email address. Returned by the dev API only, never logged (rule 11). */
  to: string;
  /** Push title or email subject; null for SMS. */
  title: string | null;
  body: string;
}

export const OUTBOX_LIMIT = 200;

/** Local dev mode only: remembers the last messages that push, SMS and email would have sent. */
export class DevOutbox {
  private messages: OutboxMessage[] = [];
  constructor(private readonly limit = OUTBOX_LIMIT, private readonly now: () => Date = () => new Date()) {}

  add(m: Omit<OutboxMessage, 'id' | 'at'>): void {
    this.messages.push({ id: randomUUID(), at: this.now().toISOString(), ...m });
    if (this.messages.length > this.limit) this.messages.splice(0, this.messages.length - this.limit);
  }

  /** Newest first. */
  list(): OutboxMessage[] {
    return [...this.messages].reverse();
  }

  removeWhere(pred: (m: OutboxMessage) => boolean): void {
    this.messages = this.messages.filter((m) => !pred(m));
  }

  clear(): void {
    this.messages = [];
  }
}

/** Keeps the fakes' own `sent` arrays bounded as well. */
function trim<T>(arr: T[], limit: number) {
  if (arr.length > limit) arr.splice(0, arr.length - limit);
}

export class OutboxPushProvider extends FakePushProvider {
  constructor(private readonly outbox: DevOutbox) {
    super();
  }
  override async send(messages: PushMessage[]): Promise<PushTicket[]> {
    const tickets = await super.send(messages);
    for (const m of messages) this.outbox.add({ channel: 'push', to: m.to, title: m.title, body: m.body });
    trim(this.sent, OUTBOX_LIMIT);
    return tickets;
  }
}

export class OutboxSmsProvider extends FakeSmsProvider {
  constructor(private readonly outbox: DevOutbox) {
    super();
  }
  override async send(to: string, body: string, _opts?: { statusCallbackUrl?: string }): Promise<{ id: string }> {
    const res = await super.send(to, body);
    this.outbox.add({ channel: 'sms', to, title: null, body });
    trim(this.sent, OUTBOX_LIMIT);
    return res;
  }
}

export class OutboxEmailProvider extends FakeEmailProvider {
  constructor(private readonly outbox: DevOutbox) {
    super();
  }
  override async send(msg: { to: string; subject: string; text: string }): Promise<void> {
    await super.send(msg);
    this.outbox.add({ channel: 'email', to: msg.to, title: msg.subject, body: msg.text });
    trim(this.sent, OUTBOX_LIMIT);
  }
}

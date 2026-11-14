import { EngineError } from "./errors";

export class SessionStore<T extends { id: string }> {
  private readonly sessions = new Map<string, T>();
  private activeId?: string;

  add(session: T): void {
    this.sessions.set(session.id, session);
    this.activeId = session.id;
  }

  get(id: string): T {
    const session = this.sessions.get(id);
    if (!session) {
      throw new EngineError(
        "E_SESSION_EXPIRED",
        "面试会话不存在或已失效，请重新开始",
        false,
      );
    }
    return session;
  }

  getActive(): T {
    if (!this.activeId) {
      throw new EngineError(
        "E_SESSION_EXPIRED",
        "尚未开始面试会话",
        false,
      );
    }
    return this.get(this.activeId);
  }

  clear(): void {
    this.sessions.clear();
    this.activeId = undefined;
  }
}

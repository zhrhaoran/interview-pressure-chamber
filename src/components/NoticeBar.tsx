import type { Notice } from "../useChamber";
import { Button } from "./ui";

const ACTION_LABEL = {
  "open-key-settings": "去填密钥",
  retry: "重试一次",
  "fallback-text": "改用打字回答",
  restart: "回到取证台",
} as const;

export function NoticeBar({
  notice,
  onAction,
  onDismiss,
}: {
  notice: Notice;
  onAction: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="border-b border-danger-edge bg-danger-soft"
    >
      <div className="mx-auto flex max-w-[1220px] flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5 sm:px-6">
        <span className="chamber-label shrink-0 text-danger-ink">{notice.code}</span>
        <p className="min-w-0 flex-1 text-[13px] leading-6">
          <strong className="font-bold">{notice.headline}</strong>
          <span className="text-dim"> · {notice.message}</span>
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {/* 接口文档第 5 节：retryable=false 时重试不会改变结果，别给一个骗人的按钮 */}
          {notice.action !== "retry" || notice.retryable ? (
            <Button onClick={onAction}>{ACTION_LABEL[notice.action]}</Button>
          ) : null}
          <button
            type="button"
            onClick={onDismiss}
            className="chamber-label px-1 text-faint hover:text-ink"
            aria-label="关闭提示"
          >
            知道
          </button>
        </div>
      </div>
    </div>
  );
}

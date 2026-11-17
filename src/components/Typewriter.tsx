import { useEffect, useState } from "react";

const reduceMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** 问题像被念出来一样落字；点击可立刻读完。 */
export function Typewriter({
  text,
  speed = 15,
}: {
  text: string;
  speed?: number;
}) {
  const [shown, setShown] = useState(reduceMotion() ? text.length : 0);

  useEffect(() => {
    if (reduceMotion()) {
      setShown(text.length);
      return;
    }
    setShown(0);
    const timer = setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          clearInterval(timer);
          return n;
        }
        return n + 2;
      });
    }, speed);
    return () => clearInterval(timer);
  }, [text, speed]);

  const typing = shown < text.length;

  return (
    <p
      className={`m-0 text-[19px] leading-[1.62] tracking-tight ${typing ? "caret cursor-pointer" : ""}`}
      onClick={() => setShown(text.length)}
      title={typing ? "点击立刻读完" : undefined}
    >
      {text.slice(0, shown)}
    </p>
  );
}

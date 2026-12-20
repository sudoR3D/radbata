"use client";

import { useState } from "react";

export default function CommandInput({
  onCommand,
}: {
  onCommand: (command: string) => void | Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  async function submit() {
    const command = value.trim();
    if (!command) return;
    setHistory((h) => [...h, command]);
    setHistoryIndex(-1);
    setValue("");
    await onCommand(command);
  }

  return (
    <form
      className="command-input"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <span className="prompt" aria-hidden>
        ›
      </span>
      <input
        value={value}
        autoComplete="off"
        spellCheck={false}
        placeholder="type a command · help"
        aria-label="Demo command"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") {
            event.preventDefault();
            if (!history.length) return;
            const next = Math.min(historyIndex + 1, history.length - 1);
            setHistoryIndex(next);
            setValue(history[history.length - 1 - next]);
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            const next = historyIndex - 1;
            if (next < 0) {
              setHistoryIndex(-1);
              setValue("");
            } else {
              setHistoryIndex(next);
              setValue(history[history.length - 1 - next]);
            }
          }
        }}
      />
    </form>
  );
}
